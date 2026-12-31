'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (res && res.ok === false) throw new Error(res.error || '操作失败');
  return res ? res.data : null;
}

function subscribe(channel, cb) {
  const handler = (_event, payload) => {
    try { cb(payload); } catch (e) { console.error(e); }
  };
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('starbox', {
  info: () => call('app:info'),
  catalog: () => call('catalog:list'),
  installed: () => call('plugins:installed'),
  install: (id) => call('plugins:install', id),
  installFile: () => call('plugins:installFile'),
  open: (id) => call('plugins:open', id),
  close: (id) => call('plugins:close', id),
  uninstall: (id) => call('plugins:uninstall', id),
  reveal: (id) => call('plugins:reveal', id),
  logs: (id) => call('plugins:logs', id),

  components: () => call('components:list'),
  installComponent: (id) => call('components:install', id),
  uninstallComponent: (id) => call('components:uninstall', id),
  revealComponent: (id) => call('components:reveal', id),
  openComponentsDir: () => call('components:openDir'),

  downloads: () => call('downloads:list'),
  cancelDownload: (id) => call('downloads:cancel', id),
  openDownload: (id) => call('downloads:open', id),
  revealDownload: (id) => call('downloads:reveal', id),
  clearDownloads: () => call('downloads:clear'),
  openDownloadDir: () => call('downloads:openDir'),

  getSettings: () => call('settings:get'),
  setSettings: (patch) => call('settings:set', patch),
  pickDir: () => call('settings:pickDir'),
  openConfigDir: () => call('app:openConfigDir'),
  openExternal: (url) => call('shell:openExternal', url),

  onPlugins: (cb) => subscribe('starbox:plugins', cb),
  onDownloads: (cb) => subscribe('starbox:downloads', cb),
  onComponents: (cb) => subscribe('starbox:components', cb),
  onComponentProgress: (cb) => subscribe('starbox:component-progress', cb)
});
