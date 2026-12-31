#!/usr/bin/env node
/**
 * 星匣工具箱 · 从 GitHub Release 资产下载运行组件包
 *
 * 组件包不再纳入 Git / Git LFS 仓库，而是作为独立 Release（默认标签 components-v1）
 * 的资产发布；网页端构建、电脑端打包与本地开发都通过本脚本按 components/catalog.json
 * 下载并校验 sha256。
 *
 * 用法：
 *   node scripts/fetch-components-from-release.mjs
 *   STARBOX_COMPONENTS_TAG=components-v1 node scripts/fetch-components-from-release.mjs
 *   STARBOX_COMPONENTS_REPO=owner/repo node scripts/fetch-components-from-release.mjs
 *
 * 资产命名规则：<id>-<version>-<executable>
 * 例：ffmpeg-8.1.2-ffmpeg.exe
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const COMPONENTS_DIR = path.join(ROOT, 'components');
const CATALOG_FILE = path.join(COMPONENTS_DIR, 'catalog.json');
const REPO = (process.env.STARBOX_COMPONENTS_REPO || process.env.GITHUB_REPOSITORY || 'zhixiaotx/StarBox').trim();
const TAG = (process.env.STARBOX_COMPONENTS_TAG || 'components-v1').trim();

function assetName(id, ver) {
  return `${id}-${ver.version}-${ver.executable}`;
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
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

async function download(url, target, expectedSha, label) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.download`;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'starbox-component-release-fetcher/1.0' }
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const total = Number(res.headers.get('content-length') || 0);
      let received = 0;
      let lastPrint = 0;
      const counter = new TransformStream({
        transform(chunk, controller) {
          received += chunk.byteLength;
          const now = Date.now();
          if (now - lastPrint > 1500 && total > 0) {
            lastPrint = now;
            console.log(`  ${label}: ${fmtBytes(received)} / ${fmtBytes(total)} (${((received / total) * 100).toFixed(1)}%)`);
          }
          controller.enqueue(chunk);
        }
      });
      const out = fs.createWriteStream(tmp);
      await pipeline(Readable.fromWeb(res.body.pipeThrough(counter)), out);
      const stat = fs.statSync(tmp);
      const actual = sha256File(tmp);
      if (expectedSha && actual !== expectedSha.toLowerCase()) {
        fs.rmSync(tmp, { force: true });
        throw new Error(`sha256 校验失败：期望 ${expectedSha}，实际 ${actual}`);
      }
      fs.rmSync(target, { force: true });
      fs.renameSync(tmp, target);
      return stat.size;
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch (e) { /* ignore */ }
      if (attempt >= 3) throw err;
      console.log(`  第 ${attempt} 次下载失败（${err.message}），重试…`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  return 0;
}

async function main() {
  if (!fs.existsSync(CATALOG_FILE)) {
    throw new Error('未找到 components/catalog.json，无法确定组件资产清单');
  }
  const catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
  const components = Array.isArray(catalog.components) ? catalog.components : [];
  if (!components.length) throw new Error('components/catalog.json 中没有组件');
  console.log(`组件 Release：${REPO} @ ${TAG}`);
  let downloaded = 0;
  let verified = 0;
  for (const component of components) {
    const id = String(component.id || '');
    const versions = Array.isArray(component.versions) ? component.versions : [];
    const latestVersion = component.latest && typeof component.latest === 'object'
      ? String(component.latest.version || '')
      : String(component.latest || (versions[versions.length - 1] && versions[versions.length - 1].version) || '');
    const ver = versions.find((v) => v.version === latestVersion) || versions[versions.length - 1];
    if (!id || !ver || !ver.version || !ver.executable) {
      console.warn(`跳过无效组件条目：${id || '(unknown)'}`);
      continue;
    }
    const target = path.join(COMPONENTS_DIR, 'packages', id, String(ver.version), String(ver.executable));
    const expectedSha = String(ver.sha256 || '').toLowerCase();
    if (fs.existsSync(target)) {
      const stat = fs.statSync(target);
      if ((!expectedSha || sha256File(target) === expectedSha) && (!ver.size || stat.size === Number(ver.size))) {
        console.log(`已存在且校验通过：${id} ${ver.version}（${fmtBytes(stat.size)}）`);
        verified += 1;
        continue;
      }
      console.log(`本地文件校验不一致，重新下载：${id} ${ver.version}`);
    }
    const name = assetName(id, ver);
    const url = `https://github.com/${REPO}/releases/download/${encodeURIComponent(TAG)}/${encodeURIComponent(name)}`;
    console.log(`下载 ${component.name || id} ${ver.version}：${url}`);
    const size = await download(url, target, expectedSha, `${id}-${ver.version}`);
    console.log(`完成：${id} ${ver.version}（${fmtBytes(size)}）`);
    downloaded += 1;
  }
  console.log(`组件准备完成：新下载 ${downloaded} 个，本地已校验 ${verified} 个。`);
}

main().catch((err) => {
  console.error(`\n组件下载失败：${err.message}`);
  console.error('请确认 Release ' + TAG + ' 已存在且包含命名规则为 <id>-<version>-<executable> 的组件资产。');
  process.exit(1);
});
