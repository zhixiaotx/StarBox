#!/usr/bin/env node
/**
 * 把 shared/starbox-core.js 同步到三端：
 *   apps/desktop/renderer/core.js
 *   apps/web/core.js
 *   apps/android/assets/web/core.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'shared', 'starbox-core.js');
const TARGETS = [
  path.join(ROOT, 'apps', 'desktop', 'src', 'starbox-core.js'),
  path.join(ROOT, 'apps', 'desktop', 'renderer', 'core.js'),
  path.join(ROOT, 'apps', 'web', 'core.js'),
  path.join(ROOT, 'apps', 'android', 'assets', 'web', 'core.js')
];

for (const target of TARGETS) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(SRC, target);
  console.log('已同步:', path.relative(ROOT, target));
}
