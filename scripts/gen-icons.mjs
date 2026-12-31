#!/usr/bin/env node
/**
 * 星匣工具箱 · 品牌图标生成器（零依赖）
 * 生成电脑端 icon.png / icon.ico、网页端 PWA 图标、安卓端 mipmap 启动图标。
 * 图形：深色渐变圆角底 + 星匣轮廓（方盒 + 五角星 + 光点）。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------- PNG 编码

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

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------------------------------------------------------------- 矢量近似绘制

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function starPolygon(cx, cy, outer, inner, points = 5, rotation = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const SS = 2; // 2x2 超采样抗锯齿
  const S = 48; // 与侧栏 SVG viewBox 对应的设计坐标系
  const star = starPolygon(24, 26.3, 8.6, 3.7);
  const boxCx = 24, boxCy = 26.5, boxHw = 17.4, boxHh = 14.0, boxR = 8.0;
  const strokeHalf = 1.55;
  const dot = { x: 38, y: 11, r: 2.4 };
  // 盒子底部留出空间：调整设计坐标映射到 0..48
  const scale = S / 48;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const px = ((x + (sx + 0.5) / SS) / size) * S * scale / scale;
          const py = ((y + (sy + 0.5) / SS) / size) * S;
          const pxN = (x + (sx + 0.5) / SS) / size;
          const pyN = (y + (sy + 0.5) / SS) / size;

          // 背景：圆角矩形 + 斜向渐变
          const bgSdf = sdRoundedRect(px, py, 24, 24, 23.2, 23.2, 10.2);
          const bgAlpha = clamp01(0.5 - bgSdf * (S / 48));
          if (bgAlpha <= 0) continue;
          const t = clamp01((pxN * 0.55 + pyN * 0.65));
          let cr = lerp(38, 12, t);
          let cg = lerp(32, 24, t);
          let cb = lerp(92, 48, t);
          // 左上光晕
          const glow = Math.max(0, 1 - Math.hypot(px - 12, py - 9) / 30) * 0.35;
          cr = lerp(cr, 124, glow);
          cg = lerp(cg, 108, glow);
          cb = lerp(cb, 255, glow);

          // 渐变主色
          const gradT = clamp01((px + py) / (S * 1.35));
          const accentR = lerp(139, 34, gradT);
          const accentG = lerp(123, 211, gradT);
          const accentB = lerp(255, 238, gradT);

          // 盒子描边（发光）
          const boxSdf = sdRoundedRect(px, py, boxCx, boxCy, boxHw, boxHh, boxR);
          const ring = clamp01(1 - (Math.abs(boxSdf) - strokeHalf) * 1.6);
          if (ring > 0) {
            cr = lerp(cr, accentR, ring);
            cg = lerp(cg, accentG, ring);
            cb = lerp(cb, accentB, ring);
          }
          // 星形填充
          if (pointInPolygon(px, py, star)) {
            cr = lerp(cr, 196, 0.92);
            cg = lerp(cg, 184, 0.92);
            cb = lerp(cb, 255, 0.92);
          }
          // 光点
          if (Math.hypot(px - dot.x, py - dot.y) <= dot.r) {
            cr = 34; cg = 211; cb = 238;
          }
          r += cr; g += cg; b += cb; a += bgAlpha * 255;
        }
      }
      const n = SS * SS;
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(r / n);
      rgba[idx + 1] = Math.round(g / n);
      rgba[idx + 2] = Math.round(b / n);
      rgba[idx + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, size, rgba);
}

function makeIco(pngBuf, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0; entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

function write(rel, data) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`  ${rel} (${data.length} bytes)`);
}

console.log('生成品牌图标...');
const cache = new Map();
function icon(size) {
  if (!cache.has(size)) cache.set(size, renderIcon(size));
  return cache.get(size);
}

// 电脑端
write('apps/desktop/assets/icon.png', icon(512));
write('apps/desktop/assets/icon.ico', makeIco(icon(256), 256));

// 网页端
write('apps/web/icons/icon-192.png', icon(192));
write('apps/web/icons/icon-512.png', icon(512));
write('apps/web/icons/maskable-512.png', icon(512));
write('apps/web/icons/favicon.png', icon(64));

// 安卓端
const mipmaps = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]];
for (const [density, size] of mipmaps) {
  write(`apps/android/app/src/main/res/mipmap-${density}/ic_launcher.png`, icon(size));
}
console.log('图标生成完成。');
