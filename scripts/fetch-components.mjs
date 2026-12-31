#!/usr/bin/env node
/**
 * 星匣工具箱 · 组件包下载脚本
 *
 * 从组件源站拉取组件目录，把所有组件的最新版下载到本地 components/ 目录，
 * 校验 sha256 后生成 components/catalog.json 供电脑端「组件中心」离线使用。
 *
 * 用法：
 *   node scripts/fetch-components.mjs --source https://example.com
 *   STARBOX_COMPONENT_SOURCE=https://example.com node scripts/fetch-components.mjs
 *
 * 产出：
 *   components/packages/<id>/<version>/<executable>
 *   components/catalog.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'components');
const PLATFORM = 'win32-x64';

const USED_BY = {
  ffmpeg: '音视频处理、直播录制、转码与合并（约 50 个插件依赖）',
  'yt-dlp': 'YouTube、Instagram 等站点的解析与下载（约 10 个插件依赖）',
  quickjs: 'yt-dlp 解析 YouTube 时执行播放器脚本',
  librempeg: '红果短剧 ByteVC2 片源转码（红果短剧插件）',
  'sandboxie-plus': '程序多开与独立沙盒环境（程序多开器插件）'
};

function argValue(name) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 ? process.argv[idx + 1] || '' : '';
}

function cleanText(value) {
  return String(value == null ? '' : value)
    .replace(/https?:\/\/[^\s"']*111330[^\s"']*/gi, '')
    .replace(/111330\.com/gi, '')
    .replace(/111330/gi, '星匣')
    .trim();
}

function compareVersion(a, b) {
  const pa = String(a || '0').split(/[.-]/).map((n) => Number(n) || 0);
  const pb = String(b || '0').split(/[.-]/).map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function fmtBytes(n) {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

async function download(url, target, expectedSha, label) {
  const tmp = `${target}.download`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'starbox-component-fetcher/1.0' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('content-length') || 0);
      const out = fs.createWriteStream(tmp);
      let received = 0;
      let lastPrint = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.length;
        if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
        const now = Date.now();
        if (now - lastPrint > 1200) {
          lastPrint = now;
          const pct = total ? ((received / total) * 100).toFixed(1) : '?';
          process.stdout.write(`\r  下载 ${label}: ${fmtBytes(received)}${total ? ` / ${fmtBytes(total)} (${pct}%)` : ''}   `);
        }
      }
      await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
      process.stdout.write('\n');
      const actual = sha256File(tmp);
      if (expectedSha && actual !== expectedSha.toLowerCase()) {
        fs.rmSync(tmp, { force: true });
        throw new Error(`sha256 校验失败：期望 ${expectedSha}，实际 ${actual}`);
      }
      fs.rmSync(target, { force: true });
      fs.renameSync(tmp, target);
      return { sha256: actual, size: fs.statSync(target).size };
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch (e) { /* ignore */ }
      if (attempt >= 3) throw err;
      console.log(`\n  第 ${attempt} 次下载失败（${err.message}），重试…`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw new Error('unreachable');
}

async function main() {
  const source = String(argValue('--source') || process.env.STARBOX_COMPONENT_SOURCE || '').trim().replace(/\/+$/, '');
  if (!source) {
    console.error('请通过 --source <组件源站地址> 或环境变量 STARBOX_COMPONENT_SOURCE 指定组件源站');
    process.exit(1);
  }
  console.log(`组件源站：${source}`);
  const catalogUrl = `${source}/api/v1/tools.php?platform=${encodeURIComponent(PLATFORM)}&packages=1`;
  const res = await fetch(catalogUrl, { headers: { 'User-Agent': 'starbox-component-fetcher/1.0' } });
  if (!res.ok) throw new Error(`组件目录请求失败：HTTP ${res.status}`);
  const remote = await res.json();
  if (!remote || !Array.isArray(remote.tools)) throw new Error('组件目录格式不正确');

  fs.mkdirSync(path.join(OUT_DIR, 'packages'), { recursive: true });
  const components = [];

  for (const tool of remote.tools) {
    const versions = (tool.versions || []).filter((v) => v && v.platform === PLATFORM && v.executable && v.sha256);
    if (!versions.length) {
      console.log(`跳过 ${tool.id}：没有 ${PLATFORM} 版本`);
      continue;
    }
    versions.sort((a, b) => compareVersion(b.version, a.version));
    const latest = versions[0];
    const id = String(tool.id);
    const executable = String(latest.executable);
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id) || /[\\/]/.test(executable) || executable.includes('..')) {
      throw new Error(`组件字段不合法：${id} / ${executable}`);
    }
    const target = path.join(OUT_DIR, 'packages', id, latest.version, executable);
    console.log(`\n== ${tool.name || id} (${id}) v${latest.version} · ${fmtBytes(latest.size || 0)}`);
    let fileInfo = null;
    if (fs.existsSync(target) && (!latest.sha256 || sha256File(target) === String(latest.sha256).toLowerCase())) {
      console.log('  本地已存在且校验通过，跳过下载');
      fileInfo = { sha256: String(latest.sha256).toLowerCase(), size: fs.statSync(target).size };
    } else {
      if (!latest.downloadUrl) throw new Error(`${id} 缺少下载地址`);
      fileInfo = await download(latest.downloadUrl, target, latest.sha256, executable);
    }

    components.push({
      id,
      name: cleanText(tool.name || id),
      description: cleanText(tool.description || ''),
      category: cleanText(tool.category || 'runtime'),
      homepage: /111330/i.test(String(tool.homepage || '')) ? '' : String(tool.homepage || ''),
      usedBy: USED_BY[id] || '',
      forceUpdate: tool.forceUpdate === true,
      minVersion: String(tool.minVersion || ''),
      versions: versions.map((v) => ({
        version: String(v.version),
        platform: PLATFORM,
        channel: String(v.channel || 'stable'),
        executable: String(v.executable),
        sha256: String(v.sha256).toLowerCase(),
        size: Number(v.size) || 0,
        notes: cleanText(v.notes || ''),
        publishedAt: Number(v.publishedAt) || 0,
        package: `packages/${id}/${v.version}/${v.executable}`
      })),
      latest: {
        version: String(latest.version),
        platform: PLATFORM,
        executable,
        sha256: fileInfo.sha256,
        size: fileInfo.size,
        package: `packages/${id}/${latest.version}/${executable}`
      }
    });
  }

  const catalog = {
    schema: 1,
    brand: '星匣工具箱',
    platform: PLATFORM,
    generatedAt: new Date().toISOString(),
    total: components.length,
    components
  };
  const catalogPath = path.join(OUT_DIR, 'catalog.json');
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');

  const residual = [];
  if (/111330/i.test(fs.readFileSync(catalogPath, 'utf8'))) residual.push('components/catalog.json');
  console.log(`\n完成：${components.length} 个组件已下载到 ${OUT_DIR}`);
  for (const c of components) console.log(`  - ${c.id} v${c.latest.version} ${fmtBytes(c.latest.size)} -> ${c.latest.package}`);
  if (residual.length) {
    console.error('发现旧品牌残留：' + residual.join(', '));
    process.exitCode = 2;
  } else {
    console.log('校验通过：组件目录不含旧品牌信息。');
  }
}

main().catch((err) => {
  console.error('下载失败：', err && err.message ? err.message : err);
  process.exit(1);
});
