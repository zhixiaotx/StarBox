'use strict';

/**
 * 星匣工具箱 · 零依赖 ZIP 读取/解压（仅用 Node 内置 zlib）。
 * 支持 store(0) / deflate(8)，拒绝绝对路径、`..`、符号链接与超限体积。
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const MAX_ENTRIES = 4000;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;

function readEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  const minPos = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minPos; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的插件包（未找到 ZIP 目录结尾）');
  const count = buf.readUInt16LE(eocd + 10);
  const cenSize = buf.readUInt32LE(eocd + 12);
  const cenOffset = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw new Error('插件包条目过多');
  if (cenOffset + cenSize > buf.length) throw new Error('插件包目录越界');

  const entries = [];
  let pos = cenOffset;
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CEN_SIG) throw new Error('插件包目录损坏');
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const extAttrs = buf.readUInt32LE(pos + 38);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    pos += 46 + nameLen + extraLen + commentLen;

    if (!name || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').some((p) => p === '..' || p === '')) {
      throw new Error('插件包包含非法路径: ' + name);
    }
    if (((extAttrs >>> 16) & 0xf000) === 0xa000) throw new Error('插件包不允许包含符号链接');
    if (uncompSize > MAX_ENTRY_BYTES) throw new Error('插件包单个文件过大: ' + name);
    total += uncompSize;
    if (total > MAX_TOTAL_BYTES) throw new Error('插件包解压后体积超过上限');
    if (name.endsWith('/')) continue;

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('插件包文件头损坏: ' + name);
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > buf.length) throw new Error('插件包数据越界: ' + name);
    const raw = buf.slice(dataStart, dataStart + compSize);

    let data;
    if (method === 0 || compSize === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, Math.min(uncompSize || MAX_ENTRY_BYTES, MAX_ENTRY_BYTES)) });
    else throw new Error('不支持的压缩方式: ' + method);
    entries.push({ name, data });
  }
  return entries;
}

function extractZip(zipPath, targetDir) {
  const entries = readEntries(zipPath);
  const root = path.resolve(targetDir);
  fs.mkdirSync(root, { recursive: true });
  for (const entry of entries) {
    const dest = path.resolve(root, entry.name);
    if (dest !== root && !dest.startsWith(root + path.sep)) throw new Error('插件包路径越界: ' + entry.name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.data);
  }
  return entries.length;
}

module.exports = { readEntries, extractZip };
