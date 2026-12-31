'use strict';

const CACHE = 'starbox-web-v2';
const SHELL = [
  './',
  './index.html',
  './style.css',
  './web-extra.css',
  './core.js',
  './store.js',
  './ui.js',
  './download-manager.js',
  './web-accounts.js',
  './web-plugins.js',
  './web-tools.js',
  './web-system.js',
  './web-app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.png',
  './market/catalog.json',
  './components/catalog.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// 页面与本地代码：网络优先并回退缓存；图标等小资源：缓存优先并更新；插件包/组件包：网络优先，不写入缓存
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  const isLarge = url.pathname.includes('/market/zpk/') || url.pathname.includes('/components/packages/');
  if (isLarge) {
    event.respondWith(fetch(req));
    return;
  }

  const isCode = /\.(html|js|css|webmanifest)$/.test(url.pathname) || url.pathname === '/' || url.pathname.endsWith('/catalog.json');
  if (isCode) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
