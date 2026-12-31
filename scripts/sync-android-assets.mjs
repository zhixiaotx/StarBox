#!/usr/bin/env node
/**
 * 把插件目录（catalog.json + icons）与品牌图标同步到安卓端 assets。
 * 用法：node scripts/sync-android-assets.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const srcPlugins = path.join(ROOT, 'plugins');
const srcBrand = path.join(ROOT, 'apps', 'desktop', 'assets', 'icon.png');
const destAssets = path.join(ROOT, 'apps', 'android', 'assets');
const destIcons = path.join(destAssets, 'icons');

fs.mkdirSync(destIcons, { recursive: true });
fs.copyFileSync(path.join(srcPlugins, 'catalog.json'), path.join(destAssets, 'catalog.json'));
fs.copyFileSync(srcBrand, path.join(destAssets, 'brand.png'));

let copied = 0;
for (const name of fs.readdirSync(path.join(srcPlugins, 'icons'))) {
  fs.copyFileSync(path.join(srcPlugins, 'icons', name), path.join(destIcons, name));
  copied += 1;
}
console.log(`已同步安卓端资源：catalog.json、brand.png、${copied} 个插件图标`);
