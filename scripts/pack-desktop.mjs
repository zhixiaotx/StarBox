#!/usr/bin/env node
/**
 * 星匣工具箱 · 电脑端便携版打包脚本（Windows）
 *
 * 使用本地已有的 Electron 运行时目录，生成可直接运行的
 * `dist/星匣工具箱-win32-x64/星匣工具箱.exe`。
 *
 * 用法：
 *   node scripts/pack-desktop.mjs --electron "D:/path/to/electron-runtime"
 *   或设置环境变量 STARBOX_ELECTRON_DIR
 *
 * 想用官方 electron-builder 打安装包，可在 apps/desktop 下执行：
 *   npm install
 *   npm run pack
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DESKTOP = path.join(ROOT, 'apps', 'desktop');
const PLUGINS = path.join(ROOT, 'plugins');
const OUT = path.join(ROOT, 'dist', '星匣工具箱-win32-x64');

function argValue(name) {
  const args = process.argv.slice(2);
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : '';
}

function findRuntime() {
  const candidates = [
    argValue('--electron'),
    process.env.STARBOX_ELECTRON_DIR || '',
    path.join(DESKTOP, 'node_modules', 'electron', 'dist')
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.existsSync(path.join(dir, 'resources'))) return path.resolve(dir);
  }
  throw new Error('未找到 Electron 运行时目录，请通过 --electron 指定包含 resources 目录的运行时');
}

function copyDir(from, to, filter) {
  const walk = (src, dest) => {
    if (filter && !filter(src)) return;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      for (const name of fs.readdirSync(src)) walk(path.join(src, name), path.join(dest, name));
    } else if (stat.isFile()) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  };
  walk(from, to);
}

function normalizeVersion4(raw) {
  const parts = String(raw || '').replace(/^v/i, '').split(/[.+-]/).filter(Boolean);
  while (parts.length < 4) parts.push('0');
  return parts.slice(0, 4).join('.');
}

function main() {
  const version = argValue('--version') || process.env.STARBOX_VERSION || '';
  const versionNumber = version.replace(/^v/i, '');
  const runtime = findRuntime();
  console.log(`Electron 运行时：${runtime}`);
  console.log(`输出目录：${OUT}`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  // 复制运行时，但跳过旧的 resources/app 等旧应用文件
  copyDir(runtime, OUT, (src) => {
    const rel = path.relative(runtime, src);
    if (!rel) return true;
    const parts = rel.split(path.sep);
    if (parts[0] === 'resources' && parts.length >= 2 && ['app', 'app.asar', 'app.asar.unpacked', 'default_app.asar'].includes(parts[1])) return false;
    return true;
  });

  // 清理运行时里无关的旧说明文件
  try { fs.rmSync(path.join(OUT, '便携版说明.txt'), { force: true }); } catch (e) { /* ignore */ }

  const resDir = path.join(OUT, 'resources');
  fs.mkdirSync(resDir, { recursive: true });
  const appDir = path.join(resDir, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  for (const item of ['package.json', 'src', 'renderer', 'assets']) {
    copyDir(path.join(DESKTOP, item), path.join(appDir, item));
  }
  if (versionNumber) {
    // 将构建版本号写入产物内的 package.json（app.getVersion() 与界面「关于」同步显示）
    const pkgPath = path.join(appDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.version = versionNumber;
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    console.log(`已写入应用版本：${versionNumber}`);
  }
  copyDir(PLUGINS, path.join(resDir, 'plugins'));

  // 只打包组件目录 catalog.json；组件包不随安装包分发，由组件中心按需从 Release 资产下载并校验
  const componentsDir = path.join(ROOT, 'components');
  const componentsDest = path.join(resDir, 'components');
  if (fs.existsSync(path.join(componentsDir, 'catalog.json'))) {
    fs.mkdirSync(componentsDest, { recursive: true });
    fs.copyFileSync(path.join(componentsDir, 'catalog.json'), path.join(componentsDest, 'catalog.json'));
    console.log('已打包 components/catalog.json（组件包不随安装包分发，安装时从 Release 资产按需下载）');
  } else {
    console.warn('未找到 components/catalog.json，已跳过组件目录打包');
  }

  // 可执行文件改名
  const rootExes = fs.readdirSync(OUT).filter((f) => f.toLowerCase().endsWith('.exe') && !/ffmpeg|elevate|squirrel|crash/i.test(f));
  if (rootExes.length) {
    const oldName = rootExes[0];
    const target = path.join(OUT, '星匣工具箱.exe');
    if (path.join(OUT, oldName) !== target) {
      if (fs.existsSync(target)) fs.rmSync(target);
      fs.renameSync(path.join(OUT, oldName), target);
    }
    console.log(`已生成可执行文件：${path.relative(ROOT, target)}（由 ${oldName} 改名）`);

    // 可选：用 rcedit 写入品牌图标与版本信息（npm i rcedit 后指定 --rcedit 或环境变量 STARBOX_RCEDIT）
    const rcedit = argValue('--rcedit') || process.env.STARBOX_RCEDIT || '';
    const icon = path.join(DESKTOP, 'assets', 'icon.ico');
    const fileVersion = normalizeVersion4(versionNumber);
    if (rcedit && fs.existsSync(rcedit) && fs.existsSync(icon)) {
      const args = [
        target,
        '--set-icon', icon,
        '--set-version-string', 'ProductName', '星匣工具箱',
        '--set-version-string', 'FileDescription', '星匣工具箱',
        '--set-version-string', 'CompanyName', '星匣工作室',
        '--set-version-string', 'LegalCopyright', '星匣工作室',
        '--set-version-string', 'OriginalFilename', '星匣工具箱.exe',
        '--set-version-string', 'InternalName', 'starbox-desktop',
        '--set-file-version', fileVersion,
        '--set-product-version', fileVersion
      ];
      const ret = spawnSync(rcedit, args, { stdio: 'inherit' });
      if (ret.status === 0) console.log('已写入品牌图标与版本信息。');
      else console.warn('rcedit 执行失败，已跳过（不影响运行）。');
    }
  }
  console.log('打包完成。');
}

main();
