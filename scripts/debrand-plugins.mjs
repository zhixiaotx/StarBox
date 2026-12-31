#!/usr/bin/env node
/**
 * 星匣工具箱 · 插件去品牌与打包脚本
 *
 * 读取反编译得到的旧插件目录（281 个）与自研「视频号下载」插件，把其中所有旧品牌
 * 标识（旧站点域名、旧包名前缀、旧下载目录名等）统一替换为星匣自有标识，再重新打包为
 * 星匣插件包（.shaobox，本质仍是 ZIP：根目录 manifest.json + main.js + 资源）。
 *
 * 同时生成 plugins/catalog.json 供电脑端、网页端、安卓端共用。
 *
 * 用法：node scripts/debrand-plugins.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WORKSPACE = path.resolve(ROOT, '..');

const SRC_PLUGINS = path.join(WORKSPACE, '111330工具箱-插件市场-281插件', 'plugins');
const SRC_INDEX = path.join(WORKSPACE, '111330工具箱-插件市场-281插件', '插件市场索引.json');
const SRC_SELF = path.join(WORKSPACE, '我的插件-视频号下载', 'com.mysph.sphdl');

const OUT_DIR = path.join(ROOT, 'plugins');
const OUT_ZPK = path.join(OUT_DIR, 'zpk');
const OUT_ICONS = path.join(OUT_DIR, 'icons');

const SELF_ID = 'com.mysph.sphdl';

// ---------------------------------------------------------------- 文本替换规则

const REPLACEMENTS = [
  ['111330工具箱', '星匣工具箱'],
  ['gongjuxiang.111330.com', 'market.starbox.example'],
  ['111330.com', 'starbox.example'],
  ['111330-downloads', 'starbox-downloads'],
  ['com.111330.', 'com.starbox.'],
  ['111330', 'starbox']
];

function debrandText(text) {
  let out = text;
  for (const [from, to] of REPLACEMENTS) out = out.split(from).join(to);
  return out;
}

function mapId(oldId) {
  if (oldId.startsWith('com.111330.')) return 'com.starbox.' + oldId.slice('com.111330.'.length);
  return oldId;
}

// 已知二进制扩展名；其余文件用空字节探测
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.icns',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.dat', '.wasm', '.node',
  '.zip', '.gz', '.7z', '.rar', '.pdf', '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.mp4', '.wav', '.ogg', '.webm', '.psd'
]);

function isBinary(file, buf) {
  const ext = path.extname(file).toLowerCase();
  if (BINARY_EXT.has(ext)) return true;
  const limit = Math.min(buf.length, 8192);
  for (let i = 0; i < limit; i += 1) if (buf[i] === 0) return true;
  return false;
}

// ---------------------------------------------------------------- ZIP 写入（deflate/store）

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const VERSION = 20;

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[n] = c;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const d = date instanceof Date ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  const dosTime = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function createZip(entries) {
  const list = entries.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const { dosTime, dosDate } = dosDateTime(new Date());
  const chunks = [];
  const centrals = [];
  let offset = 0;

  for (const entry of list) {
    const name = String(entry.name).replace(/\\/g, '/');
    if (!name || name.startsWith('/') || name.split('/').includes('..')) throw new Error('非法 zip 条目名: ' + name);
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data || ''), 'utf8');
    const crc = crc32(raw);
    let method = 0;
    let data = raw;
    if (raw.length > 64) {
      const packed = zlib.deflateRawSync(raw, { level: 6 });
      if (packed.length < raw.length) { method = 8; data = packed; }
    }

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(VERSION, 4);
    central.writeUInt16LE(VERSION, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(list.length, 8);
  eocd.writeUInt16LE(list.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

// ---------------------------------------------------------------- 插件处理

function walk(dir, rel = '', out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    const relName = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) walk(abs, relName, out);
    else if (ent.isFile()) out.push({ abs, rel: relName });
  }
  return out;
}

const BRAND_RE = /111330/i;

function processPlugin(srcDir, fallbackMeta) {
  const files = walk(srcDir);
  const entries = [];
  let manifest = null;
  let iconBuf = null;
  let iconName = 'icon.png';
  const residual = [];

  for (const f of files) {
    const rel = f.rel;
    if (rel === 'manifest.json') continue;
    let buf = fs.readFileSync(f.abs);
    if (!isBinary(f.abs, buf)) {
      const text = buf.toString('utf8');
      const cleaned = debrandText(text);
      if (BRAND_RE.test(cleaned)) residual.push(rel);
      buf = Buffer.from(cleaned, 'utf8');
    } else if (buf.includes(Buffer.from('111330'))) {
      residual.push(rel + ' (binary)');
    }
    entries.push({ name: rel, data: buf });
    if (rel === 'icon.png' || rel === 'icon.jpg' || rel === 'icon.jpeg' || rel === 'icon.svg' || rel === 'icon.ico') {
      iconName = rel;
      iconBuf = buf;
    }
  }

  const manifestPath = path.join(srcDir, 'manifest.json');
  const rawManifest = JSON.parse(debrandText(fs.readFileSync(manifestPath, 'utf8')));
  manifest = rawManifest;
  manifest.id = mapId(String(rawManifest.id || ''));
  manifest.author = '星匣工作室';
  manifest.homepage = '';
  delete manifest.homepage;
  if (manifest.name) manifest.name = debrandText(String(manifest.name));
  if (manifest.description) manifest.description = debrandText(String(manifest.description));
  entries.push({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8') });

  const zpkName = `${manifest.id}-${manifest.version}.zpk`;
  const zipBuf = createZip(entries);
  fs.writeFileSync(path.join(OUT_ZPK, zpkName), zipBuf);

  let iconRel = '';
  if (iconBuf) {
    const ext = path.extname(iconName) || '.png';
    const iconFile = `${manifest.id}${ext}`;
    fs.writeFileSync(path.join(OUT_ICONS, iconFile), iconBuf);
    iconRel = `icons/${iconFile}`;
  }

  const entry = {
    id: manifest.id,
    name: debrandText(String(manifest.name || manifest.id)),
    version: String(manifest.version || '1.0.0'),
    description: debrandText(String(manifest.description || '')),
    author: '星匣工作室',
    category: String(fallbackMeta.category || 'other'),
    categoryName: String(fallbackMeta.categoryName || '其他工具'),
    tags: Array.isArray(fallbackMeta.tags) ? fallbackMeta.tags.map((t) => debrandText(String(t))) : [],
    featured: !!fallbackMeta.featured,
    sortWeight: Number(fallbackMeta.sortWeight) || 0,
    standalone: manifest.standalone === true,
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions : [],
    minAppVersion: String(manifest.minAppVersion || ''),
    platforms: Array.isArray(manifest.platforms) ? manifest.platforms : ['windows'],
    icon: iconRel,
    package: `zpk/${zpkName}`,
    size: zipBuf.length,
    sha256: crypto.createHash('sha256').update(zipBuf).digest('hex'),
    downloads: Number(fallbackMeta.totalDownloads) || 0
  };
  return { entry, residual };
}

// ---------------------------------------------------------------- 主流程

function main() {
  if (!fs.existsSync(SRC_PLUGINS)) throw new Error('未找到旧插件目录: ' + SRC_PLUGINS);
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_ZPK, { recursive: true });
  fs.mkdirSync(OUT_ICONS, { recursive: true });

  const indexMap = new Map();
  if (fs.existsSync(SRC_INDEX)) {
    const index = JSON.parse(fs.readFileSync(SRC_INDEX, 'utf8'));
    for (const item of index) indexMap.set(String(item.id), item);
  }

  const catalog = [];
  const allResidual = [];
  let total = 0;

  const dirs = fs.readdirSync(SRC_PLUGINS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const name of dirs) {
    const meta = indexMap.get(name) || {};
    const { entry, residual } = processPlugin(path.join(SRC_PLUGINS, name), meta);
    catalog.push(entry);
    if (residual.length) allResidual.push({ id: entry.id, files: residual });
    total += 1;
    if (total % 50 === 0) console.log(`  已处理 ${total}/${dirs.length} ...`);
  }

  // 自研视频号下载插件
  if (fs.existsSync(SRC_SELF)) {
    const { entry, residual } = processPlugin(SRC_SELF, {
      category: 'download',
      categoryName: '视频下载工具',
      featured: true,
      sortWeight: 9999,
      totalDownloads: 0
    });
    entry.name = '视频号下载';
    entry.author = '星匣自研';
    entry.description = '微信视频号下载：单链接解析、批量下载、下载任务管理与设置；作者作品查询受视频号官方限制时给出替代方案。';
    catalog.push(entry);
    if (residual.length) allResidual.push({ id: entry.id, files: residual });
  }

  catalog.sort((a, b) => (b.sortWeight - a.sortWeight) || a.name.localeCompare(b.name, 'zh-CN'));

  const categories = new Map();
  for (const item of catalog) {
    const cur = categories.get(item.category) || { id: item.category, name: item.categoryName, count: 0 };
    cur.count += 1;
    categories.set(item.category, cur);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify({
    schema: 1,
    brand: '星匣工具箱',
    generatedAt: new Date().toISOString(),
    total: catalog.length,
    categories: [...categories.values()].sort((a, b) => b.count - a.count),
    plugins: catalog
  }, null, 2) + '\n', 'utf8');

  console.log(`完成：${catalog.length} 个插件 -> ${OUT_ZPK}`);
  if (allResidual.length) {
    console.log('仍含旧品牌字样的文件（请检查）：');
    for (const item of allResidual) console.log('  ' + item.id + ': ' + item.files.join(', '));
    process.exitCode = 2;
  } else {
    console.log('校验通过：所有文本类文件与 manifest 均不含旧品牌字样。');
  }
}

main();
