#!/usr/bin/env node
/**
 * 星匣工具箱 · 网页版本地服务器（零依赖）
 *
 * 用法：
 *   node apps/web/server.mjs            # 默认 http://127.0.0.1:8787
 *   PORT=9000 node apps/web/server.mjs
 *
 * 路由：
 *   /                  -> apps/web 下的静态资源
 *   /market/*          -> ../../plugins 下的 catalog.json / icons / zpk
 *   /components/*      -> ../../components 下的 catalog.json / packages
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = __dirname;
const PLUGINS_ROOT = path.resolve(__dirname, '..', '..', 'plugins');
const COMPONENTS_ROOT = path.resolve(__dirname, '..', '..', 'components');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.zpk': 'application/zip',
  '.exe': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8'
};

function safeJoin(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split('?')[0]); } catch (e) { return ''; }
  const target = path.resolve(root, '.' + decoded);
  if (target !== root && !target.startsWith(root + path.sep)) return '';
  return target;
}

function sendFile(res, file, method) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const isCode = ['.html', '.css', '.js', '.mjs', '.json', '.webmanifest'].includes(ext);
    const headers = {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': isCode ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff'
    };
    res.writeHead(200, headers);
    if (method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('405 Method Not Allowed');
    return;
  }
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/market/catalog.json') {
    sendFile(res, path.join(PLUGINS_ROOT, 'catalog.json'), method);
    return;
  }
  if (url.pathname.startsWith('/market/icons/')) {
    const file = safeJoin(path.join(PLUGINS_ROOT, 'icons'), url.pathname.slice('/market/icons'.length));
    if (!file) { res.writeHead(400); res.end('Bad Request'); return; }
    sendFile(res, file, method);
    return;
  }
  if (url.pathname.startsWith('/market/zpk/')) {
    const file = safeJoin(path.join(PLUGINS_ROOT, 'zpk'), url.pathname.slice('/market/zpk'.length));
    if (!file) { res.writeHead(400); res.end('Bad Request'); return; }
    sendFile(res, file, method);
    return;
  }
  if (url.pathname === '/components/catalog.json') {
    sendFile(res, path.join(COMPONENTS_ROOT, 'catalog.json'), method);
    return;
  }
  if (url.pathname.startsWith('/components/packages/')) {
    const file = safeJoin(path.join(COMPONENTS_ROOT, 'packages'), url.pathname.slice('/components/packages'.length));
    if (!file) { res.writeHead(400); res.end('Bad Request'); return; }
    if (!fs.existsSync(file)) {
      // 本地未缓存组件包时，重定向到 components-v1 Release 资产
      const parts = url.pathname.slice('/components/packages/'.length).split('/').map((s) => {
        try { return decodeURIComponent(s); } catch (e) { return s; }
      });
      if (parts.length === 3 && parts.every(Boolean)) {
        const repo = process.env.STARBOX_COMPONENTS_REPO || 'zhixiaotx/StarBox';
        const tag = process.env.STARBOX_COMPONENTS_TAG || 'components-v1';
        const asset = `${parts[0]}-${parts[1]}-${parts[2]}`;
        res.writeHead(302, {
          Location: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(asset)}`,
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }
    }
    sendFile(res, file, method);
    return;
  }
  if (url.pathname === '/api/info') {
    const body = JSON.stringify({ name: '星匣工具箱网页版', version: '1.0.0', mode: 'web' });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(body);
    return;
  }

  let pathname = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = safeJoin(WEB_ROOT, pathname);
  if (!file) { res.writeHead(400); res.end('Bad Request'); return; }
  sendFile(res, file, method);
});

server.listen(PORT, HOST, () => {
  console.log(`星匣工具箱网页版已启动：http://${HOST}:${PORT}`);
  console.log(`插件目录：${PLUGINS_ROOT}`);
  console.log(`组件目录：${COMPONENTS_ROOT}`);
});
