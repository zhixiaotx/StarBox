'use strict';

/**
 * 星匣工具箱 · 电脑端主进程
 *
 * 包含：窗口与协议、账号工作台 IPC、内嵌浏览器会话 / Cookie 管理、
 * 本地账户与会员、插件运行时、组件中心、下载中心、应用中心、诊断与快捷方式。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');
const {
  app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, net, session
} = require('electron');
const { readJson, writeJson } = require('./store');
const { DownloadManager } = require('./download-manager');
const { PluginRuntime } = require('./plugin-runtime');
const { ComponentManager } = require('./component-manager');
const { AccountStore } = require('./account-store');
const { LocalService } = require('./local-service');
const core = require('./starbox-core.js');

const APP_NAME = core.APP_NAME;

app.setName(APP_NAME);

protocol.registerSchemesAsPrivileged([
  { scheme: 'starbox-icon', privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true, stream: true } }
]);

let mainWindow = null;
let petWindow = null;
let runtime = null;
let downloadManager = null;
let componentManager = null;
let accountStore = null;
let localService = null;
let assetPluginsDir = '';
let iconsDir = '';
let catalogCache = null;
let settings = { downloadDir: '', mode: 'keeper' };
const accountWindows = new Map();
const hookedSessions = new Set();

// ---------------------------------------------------------------- 路径与设置

function resolveAssetPluginsDir() {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'plugins'));
  candidates.push(path.resolve(__dirname, '..', '..', '..', 'plugins'));
  candidates.push(path.resolve(__dirname, '..', '..', 'plugins'));
  candidates.push(path.resolve(process.cwd(), 'plugins'));
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'catalog.json'))) return dir;
  }
  return candidates[0];
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  const saved = readJson(settingsFile(), {});
  settings = {
    downloadDir: typeof saved.downloadDir === 'string' ? saved.downloadDir : '',
    mode: saved.mode === 'plugins' ? 'plugins' : 'keeper'
  };
}

function saveSettings() {
  writeJson(settingsFile(), settings);
}

function getDownloadRoot() {
  if (settings.downloadDir) return settings.downloadDir;
  return path.join(app.getPath('downloads'), APP_NAME);
}

function getCatalog() {
  if (!catalogCache) {
    const file = path.join(assetPluginsDir, 'catalog.json');
    catalogCache = readJson(file, { total: 0, categories: [], plugins: [] });
  }
  return catalogCache;
}

function iconUrlFor(rel) {
  if (!rel) return '';
  return `starbox-icon://local/${encodeURIComponent(path.basename(rel))}`;
}

function pluginListForRenderer() {
  const installed = new Map(runtime.listInstalled().map((item) => [item.id, item]));
  const catalog = getCatalog();
  const list = (catalog.plugins || []).map((item) => {
    const inst = installed.get(item.id);
    return Object.assign({}, item, {
      iconUrl: iconUrlFor(item.icon),
      installed: !!inst,
      installedVersion: inst ? inst.version : '',
      running: inst ? inst.running : false,
      installedAt: inst ? inst.installedAt : 0
    });
  });
  const catalogIds = new Set(list.map((p) => p.id));
  for (const inst of installed.values()) {
    if (catalogIds.has(inst.id)) continue;
    list.unshift({
      id: inst.id, name: inst.name, version: inst.version, description: inst.description,
      author: inst.author, category: 'local', categoryName: '本地安装', tags: [], featured: false,
      sortWeight: 0, standalone: true, permissions: [], iconUrl: '', package: '', size: 0, sha256: '',
      downloads: 0, installed: true, installedVersion: inst.version, running: inst.running,
      installedAt: inst.installedAt, localOnly: true
    });
  }
  return { plugins: list, categories: catalog.categories || [], total: list.length };
}

function broadcastPlugins() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { mainWindow.webContents.send('starbox:plugins', pluginListForRenderer()); } catch (e) { /* ignore */ }
}

function broadcastDownloads() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { mainWindow.webContents.send('starbox:downloads', downloadManager.list()); } catch (e) { /* ignore */ }
}

function broadcastAccounts() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { mainWindow.webContents.send('starbox:accounts-changed'); } catch (e) { /* ignore */ }
}

function wrap(handler) {
  return async (event, ...args) => {
    try {
      const data = await handler(event, ...args);
      return { ok: true, data: data === undefined ? null : data };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  };
}

// ---------------------------------------------------------------- 账号会话与 Cookie

function partitionFor(id) {
  return `persist:starbox_acct_${String(id || '').replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

function accountSession(id) {
  const partition = partitionFor(id);
  const ses = session.fromPartition(partition);
  if (!hookedSessions.has(partition)) {
    hookedSessions.add(partition);
    try {
      ses.on('will-download', (_event, item) => {
        try {
          const dir = getDownloadRoot();
          fs.mkdirSync(dir, { recursive: true });
          let filename = String(item.getFilename() || 'download').replace(/[\\/:*?"<>|\r\n\t]+/g, '_') || 'download';
          const ext = path.extname(filename);
          const base = filename.slice(0, filename.length - ext.length) || 'download';
          let target = path.join(dir, filename);
          let i = 1;
          while (fs.existsSync(target)) { target = path.join(dir, `${base} (${i})${ext}`); i += 1; }
          item.setSavePath(target);
        } catch (e) { /* 交由 Electron 默认处理 */ }
      });
    } catch (e) { /* ignore */ }
  }
  return ses;
}

function cookieToPlain(c) {
  const out = {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    session: !!c.session
  };
  if (c.sameSite) out.sameSite = c.sameSite;
  if (Number(c.expirationDate) > 0) out.expirationDate = Number(c.expirationDate);
  return out;
}

async function readSessionCookies(id) {
  const ses = accountSession(id);
  const cookies = await ses.cookies.get({});
  return core.sanitizeCookies(cookies.map(cookieToPlain));
}

async function applyCookiesToSession(id) {
  const acc = accountStore.getRaw(id);
  if (!acc) return 0;
  const cookies = core.getAccountCookies(acc);
  if (!cookies.length) return 0;
  let host = '';
  try { host = new URL(acc.targetUrl || acc.loginUrl || 'https://example.com').hostname; } catch (e) { host = 'example.com'; }
  const ses = accountSession(id);
  let applied = 0;
  for (const c of cookies) {
    try {
      const domain = c.domain || host;
      const hostForUrl = String(domain).replace(/^\./, '');
      const cookiePath = c.path || '/';
      const url = `${c.secure ? 'https' : 'http'}://${hostForUrl}${cookiePath.startsWith('/') ? cookiePath : '/' + cookiePath}`;
      const details = {
        url,
        name: c.name,
        value: String(c.value == null ? '' : c.value),
        path: cookiePath,
        secure: !!c.secure,
        httpOnly: !!c.httpOnly
      };
      if (c.domain) details.domain = c.domain;
      const sameSite = core.normalizeSameSite(c.sameSite);
      if (sameSite) details.sameSite = sameSite;
      if (Number(c.expirationDate) > 0) details.expirationDate = Number(c.expirationDate);
      await ses.cookies.set(details);
      applied += 1;
    } catch (e) { /* 单条 Cookie 无效不影响其余 */ }
  }
  return applied;
}

async function captureCookiesFor(id, opts) {
  const acc = accountStore.getRaw(id);
  if (!acc) return null;
  let cookies = await readSessionCookies(id);
  if (!cookies.length && core.getAccountCookies(acc).length) {
    cookies = core.getAccountCookies(acc);
  }
  const meta = accountStore.setCookies(id, cookies);
  if (!opts || !opts.silent) broadcastAccounts();
  return { meta, cookies, cookieHeader: core.cookieHeaderFrom(cookies), count: cookies.length };
}

async function clearAccountCache(id) {
  try {
    const ses = accountSession(id);
    await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'cachestorage', 'serviceworkers', 'websql', 'filesystem', 'shadercache'] });
    await ses.clearCache();
  } catch (e) { /* ignore */ }
  return true;
}

async function cacheSizeFor(id) {
  const ses = accountSession(id);
  let cacheSize = 0;
  let cookieCount = 0;
  try { cacheSize = await ses.getCacheSize(); } catch (e) { cacheSize = 0; }
  try { cookieCount = (await ses.cookies.get({})).length; } catch (e) { cookieCount = 0; }
  return { cacheSize, cookieCount };
}

function closeAccountWindow(id) {
  const win = accountWindows.get(id);
  if (win && !win.isDestroyed()) {
    try { win.destroy(); } catch (e) { /* ignore */ }
  }
  accountWindows.delete(id);
}

function openAccountWindow(id) {
  const acc = accountStore.getRaw(id);
  if (!acc) throw new Error('账号不存在');
  const existing = accountWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return true;
  }
  const iconPath = path.resolve(__dirname, '..', 'assets', 'icon.png');
  const win = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    title: `${acc.name} · ${APP_NAME}`,
    backgroundColor: '#0b0d14',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      partition: partitionFor(id),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  accountWindows.set(id, win);
  win.on('closed', () => {
    if (accountWindows.get(id) === win) accountWindows.delete(id);
  });
  win.webContents.on('did-finish-load', () => {
    captureCookiesFor(id, { silent: false }).catch(() => {});
  });
  Promise.resolve(applyCookiesToSession(id)).then(() => {
    if (!win.isDestroyed()) win.loadURL(acc.loginUrl || acc.targetUrl).catch(() => {});
  }).catch(() => {
    if (!win.isDestroyed()) win.loadURL(acc.loginUrl || acc.targetUrl).catch(() => {});
  });
  return true;
}

// ---------------------------------------------------------------- 桌面宠物

function petHtmlPath() {
  return path.join(__dirname, '..', 'renderer', 'pet.html');
}

function destroyPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) {
    try { petWindow.destroy(); } catch (e) { /* ignore */ }
  }
  petWindow = null;
}

function syncPetWindow() {
  const pet = (localService && localService.profile.pet) || { enabled: false, style: 'star', name: '小星' };
  if (!pet.enabled) { destroyPetWindow(); return; }
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('starbox:pet', pet);
    petWindow.show();
    return;
  }
  const { screen } = require('electron');
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = 220;
  const height = 240;
  petWindow = new BrowserWindow({
    width,
    height,
    x: Math.max(0, area.width - width - 24),
    y: Math.max(0, area.height - height - 24),
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'pet-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  petWindow.setAlwaysOnTop(true, 'floating');
  petWindow.loadFile(petHtmlPath(), { query: { style: pet.style, name: pet.name } });
  petWindow.once('ready-to-show', () => { if (petWindow && !petWindow.isDestroyed()) petWindow.showInactive(); });
  petWindow.on('closed', () => { petWindow = null; });
}

// ---------------------------------------------------------------- IPC

function registerIpc() {
  ipcMain.handle('app:info', wrap(async () => ({
    name: APP_NAME,
    version: core.VERSION,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    userData: app.getPath('userData'),
    downloadDir: getDownloadRoot(),
    pluginsDir: path.join(app.getPath('userData'), 'plugins'),
    assetPluginsDir,
    componentsDir: componentManager ? componentManager.componentsDir : '',
    toolsDir: componentManager ? componentManager.toolsRoot : '',
    componentMarketUrl: componentManager ? componentManager.marketUrl : '',
    logsDir: localService ? localService.logsDir : '',
    crashesDir: localService ? localService.crashesDir : '',
    desktopDir: app.getPath('desktop')
  })));

  // ---- 组件中心 ----
  ipcMain.handle('components:list', wrap(async () => componentManager.listForRenderer()));
  ipcMain.handle('components:install', wrap(async (_e, id) => componentManager.install(String(id || ''))));
  ipcMain.handle('components:uninstall', wrap(async (_e, id) => componentManager.uninstall(String(id || ''))));
  ipcMain.handle('components:reveal', wrap(async (_e, id) => {
    const installed = componentManager.findInstalled(String(id || ''));
    if (installed && fs.existsSync(installed.path)) { shell.showItemInFolder(installed.path); return true; }
    const entry = componentManager._findVersion(String(id || ''), '');
    const pkg = entry ? componentManager._packagePath(entry) : '';
    if (pkg && fs.existsSync(pkg)) { shell.showItemInFolder(pkg); return true; }
    throw new Error('未找到该组件的本地文件');
  }));
  ipcMain.handle('components:openDir', wrap(async () => {
    const dir = componentManager.toolsRoot;
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
    return true;
  }));

  // ---- 插件中心 ----
  ipcMain.handle('catalog:list', wrap(async () => pluginListForRenderer()));
  ipcMain.handle('plugins:installed', wrap(async () => {
    const catalog = getCatalog();
    const byId = new Map((catalog.plugins || []).map((p) => [p.id, p]));
    return runtime.listInstalled().map((inst) => Object.assign({}, inst, {
      iconUrl: byId.get(inst.id) ? iconUrlFor(byId.get(inst.id).icon) : '',
      categoryName: byId.get(inst.id) ? byId.get(inst.id).categoryName : '本地安装'
    }));
  }));
  ipcMain.handle('plugins:install', wrap(async (_e, id) => {
    const entry = (getCatalog().plugins || []).find((p) => p.id === id);
    if (!entry) throw new Error('插件市场中不存在该插件');
    const rec = await runtime.installFromCatalog(entry, assetPluginsDir);
    if (localService) localService.log(`安装插件：${entry.name} v${entry.version}`);
    return rec;
  }));
  ipcMain.handle('plugins:installFile', wrap(async () => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择星匣插件包',
      properties: ['openFile'],
      filters: [{ name: '星匣插件包 (*.zpk)', extensions: ['zpk'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    return runtime.installFromFile(picked.filePaths[0], { source: 'file' });
  }));
  ipcMain.handle('plugins:open', wrap(async (_e, id) => {
    const res = await runtime.open(String(id));
    if (localService) localService.log(`打开插件：${id}`);
    return res;
  }));
  ipcMain.handle('plugins:close', wrap(async (_e, id) => runtime.close(String(id))));
  ipcMain.handle('plugins:uninstall', wrap(async (_e, id) => {
    runtime.uninstall(String(id));
    if (localService) localService.log(`卸载插件：${id}`);
    return true;
  }));
  ipcMain.handle('plugins:reveal', wrap(async (_e, id) => {
    const rec = runtime.registry.plugins[String(id)];
    if (!rec) throw new Error('未安装该插件');
    shell.showItemInFolder(path.join(rec.dir, rec.manifest.main || 'main.js'));
    return true;
  }));
  ipcMain.handle('plugins:logs', wrap(async (_e, id) => runtime.getLogs(String(id))));

  // ---- 下载中心 ----
  ipcMain.handle('downloads:list', wrap(async () => downloadManager.list()));
  ipcMain.handle('downloads:pause', wrap(async (_e, id) => downloadManager.pause(String(id))));
  ipcMain.handle('downloads:resume', wrap(async (_e, id) => downloadManager.resume(String(id))));
  ipcMain.handle('downloads:retry', wrap(async (_e, id) => downloadManager.retry(String(id))));
  ipcMain.handle('downloads:cancel', wrap(async (_e, id) => downloadManager.cancel(String(id))));
  ipcMain.handle('downloads:remove', wrap(async (_e, id) => downloadManager.remove(String(id))));
  ipcMain.handle('downloads:clear', wrap(async () => downloadManager.clearFinished()));
  ipcMain.handle('downloads:clearAll', wrap(async () => downloadManager.clearAll()));
  ipcMain.handle('downloads:open', wrap(async (_e, id) => {
    const task = downloadManager.get(String(id));
    if (!task || task.status !== 'completed') throw new Error('文件尚未下载完成');
    const err = await shell.openPath(task.savePath);
    if (err) throw new Error(err);
    return true;
  }));
  ipcMain.handle('downloads:reveal', wrap(async (_e, id) => {
    const task = downloadManager.get(String(id));
    if (!task || !task.savePath) throw new Error('文件尚未下载完成');
    shell.showItemInFolder(task.savePath);
    return true;
  }));
  ipcMain.handle('downloads:openDir', wrap(async () => {
    const dir = getDownloadRoot();
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
    return true;
  }));
  ipcMain.handle('downloads:chooseDir', wrap(async () => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择默认下载目录',
      properties: ['openDirectory', 'createDirectory']
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    settings.downloadDir = picked.filePaths[0];
    saveSettings();
    return { downloadDir: settings.downloadDir, effectiveDownloadDir: getDownloadRoot() };
  }));

  // ---- 设置 ----
  ipcMain.handle('settings:get', wrap(async () => Object.assign({}, settings, { effectiveDownloadDir: getDownloadRoot() })));
  ipcMain.handle('settings:set', wrap(async (_e, patch) => {
    const p = patch || {};
    if (typeof p.downloadDir === 'string') settings.downloadDir = p.downloadDir.trim();
    if (p.mode === 'keeper' || p.mode === 'plugins') settings.mode = p.mode;
    saveSettings();
    return Object.assign({}, settings, { effectiveDownloadDir: getDownloadRoot() });
  }));
  ipcMain.handle('settings:pickDir', wrap(async () => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择默认下载目录',
      properties: ['openDirectory', 'createDirectory']
    });
    if (picked.canceled || !picked.filePaths.length) return '';
    return picked.filePaths[0];
  }));
  ipcMain.handle('app:openConfigDir', wrap(async () => {
    const err = await shell.openPath(app.getPath('userData'));
    if (err) throw new Error(err);
    return true;
  }));
  ipcMain.handle('shell:openExternal', wrap(async (_e, url) => {
    const text = String(url || '');
    if (!/^https?:\/\//i.test(text)) throw new Error('只允许打开 http/https 链接');
    await shell.openExternal(text);
    return true;
  }));

  // ---- 通用文件读写（导出/导入用） ----
  ipcMain.handle('files:saveText', wrap(async (_e, payload) => {
    const p = payload || {};
    const defaultName = String(p.defaultName || 'starbox-export.txt').replace(/[\\/:*?"<>|]/g, '_');
    const picked = await dialog.showSaveDialog(mainWindow, {
      title: p.title || '保存文件',
      defaultPath: path.join(getDownloadRoot(), defaultName),
      filters: Array.isArray(p.filters) && p.filters.length ? p.filters : [{ name: '所有文件', extensions: ['*'] }]
    });
    if (picked.canceled || !picked.filePath) return '';
    fs.mkdirSync(path.dirname(picked.filePath), { recursive: true });
    fs.writeFileSync(picked.filePath, String(p.content == null ? '' : p.content), 'utf8');
    return picked.filePath;
  }));
  ipcMain.handle('files:openText', wrap(async (_e, opts) => {
    const o = opts || {};
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: o.title || '选择文件',
      properties: ['openFile'],
      filters: Array.isArray(o.filters) && o.filters.length ? o.filters : [{ name: '文本 / JSON / CSV', extensions: ['json', 'csv', 'txt', 'bak'] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    const file = picked.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > 30 * 1024 * 1024) throw new Error('文件超过 30MB，无法作为文本导入');
    return { name: path.basename(file), path: file, content: fs.readFileSync(file, 'utf8') };
  }));

  // ---- 账号工作台 ----
  ipcMain.handle('accounts:state', wrap(async () => ({
    accounts: accountStore.listMeta(),
    groups: accountStore.listGroups(),
    platforms: accountStore.listPlatforms(),
    fieldTemplates: accountStore.getFieldTemplates(),
    suggestedFields: core.SUGGESTED_FIELDS
  })));
  ipcMain.handle('accounts:add', wrap(async (_e, input) => {
    const meta = accountStore.addAccount(input || {});
    if (localService) localService.log(`添加账号：${meta.name}`);
    return meta;
  }));
  ipcMain.handle('accounts:update', wrap(async (_e, id, patch) => accountStore.updateAccount(String(id || ''), patch || {})));
  ipcMain.handle('accounts:delete', wrap(async (_e, id) => {
    const key = String(id || '');
    closeAccountWindow(key);
    const ok = accountStore.deleteAccount(key);
    clearAccountCache(key).catch(() => {});
    return ok;
  }));
  ipcMain.handle('accounts:deleteBatch', wrap(async (_e, ids) => {
    const list = Array.isArray(ids) ? ids.map(String) : [];
    for (const id of list) { closeAccountWindow(id); clearAccountCache(id).catch(() => {}); }
    return accountStore.deleteBatch(list);
  }));
  ipcMain.handle('accounts:moveToGroup', wrap(async (_e, ids, groupId) => accountStore.moveToGroup(Array.isArray(ids) ? ids : [ids], String(groupId || ''))));
  ipcMain.handle('accounts:getCookies', wrap(async (_e, ids) => accountStore.getCookiesBatch(ids)));
  ipcMain.handle('accounts:setCookiesInput', wrap(async (_e, id, text) => {
    const meta = accountStore.setCookiesInput(String(id || ''), text);
    await applyCookiesToSession(String(id || ''));
    return meta;
  }));
  ipcMain.handle('accounts:clearCookies', wrap(async (_e, id) => {
    const key = String(id || '');
    const meta = accountStore.clearCookies(key);
    try {
      const ses = accountSession(key);
      const cookies = await ses.cookies.get({});
      for (const c of cookies) {
        try {
          const host = String(c.domain || '').replace(/^\./, '');
          await ses.cookies.remove(`${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`, c.name);
        } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
    return meta;
  }));
  ipcMain.handle('accounts:batchAdd', wrap(async (_e, entries) => {
    const res = accountStore.batchAdd(entries || []);
    if (localService) localService.log(`批量导入账号：成功 ${res.imported} 个`);
    return res;
  }));
  ipcMain.handle('accounts:cacheSize', wrap(async (_e, id) => cacheSizeFor(String(id || ''))));
  ipcMain.handle('accounts:clearCache', wrap(async (_e, ids) => {
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) await clearAccountCache(String(id || ''));
    return list.length;
  }));
  ipcMain.handle('cache:clearAll', wrap(async () => {
    const ids = accountStore.listMeta().map((a) => a.id);
    for (const id of ids) await clearAccountCache(id);
    try { await session.defaultSession.clearCache(); } catch (e) { /* ignore */ }
    return ids.length;
  }));

  // ---- 内嵌浏览器 ----
  ipcMain.handle('browser:applyCookies', wrap(async (_e, id) => applyCookiesToSession(String(id || ''))));
  ipcMain.handle('browser:capture', wrap(async (_e, id) => {
    const res = await captureCookiesFor(String(id || ''), { silent: false });
    if (!res) throw new Error('账号不存在');
    return res;
  }));
  ipcMain.handle('browser:clear', wrap(async (_e, id) => clearAccountCache(String(id || ''))));
  ipcMain.handle('browser:openWindow', wrap(async (_e, id) => openAccountWindow(String(id || ''))));

  // ---- 分组 / 平台 / 字段模板 ----
  ipcMain.handle('groups:add', wrap(async (_e, data) => accountStore.addGroup(data || {})));
  ipcMain.handle('groups:update', wrap(async (_e, id, patch) => accountStore.updateGroup(String(id || ''), patch || {})));
  ipcMain.handle('groups:delete', wrap(async (_e, id) => accountStore.deleteGroup(String(id || ''))));
  ipcMain.handle('platforms:add', wrap(async (_e, data) => accountStore.addPlatform(data || {})));
  ipcMain.handle('platforms:delete', wrap(async (_e, id) => accountStore.deletePlatform(String(id || ''))));
  ipcMain.handle('fields:save', wrap(async (_e, list) => accountStore.saveFieldTemplates(list)));

  // ---- 备份 ----
  ipcMain.handle('backup:export', wrap(async () => accountStore.exportBackup()));
  ipcMain.handle('backup:import', wrap(async (_e, text) => {
    const res = accountStore.importBackup(text);
    if (localService) localService.log(`导入备份：账号 ${res.accounts} 个`);
    return res;
  }));

  // ---- 本地账户 / 会员 / 公告 / 社区等 ----
  ipcMain.handle('profile:get', wrap(async () => localService.profilePublic()));
  ipcMain.handle('auth:register', wrap(async (_e, data) => { const p = localService.register(data || {}); broadcastAccounts(); return p; }));
  ipcMain.handle('auth:login', wrap(async (_e, data) => { const p = localService.login(data || {}); broadcastAccounts(); return p; }));
  ipcMain.handle('auth:logout', wrap(async () => { const p = localService.logout(); broadcastAccounts(); return p; }));
  ipcMain.handle('auth:changePassword', wrap(async (_e, data) => localService.changePassword(data || {})));
  ipcMain.handle('member:purchase', wrap(async (_e, planId) => localService.purchasePlan(String(planId || ''))));
  ipcMain.handle('member:redeem', wrap(async (_e, code) => localService.redeemCard(String(code || ''))));
  ipcMain.handle('member:generateCard', wrap(async (_e, planId) => localService.generateLocalCard(String(planId || ''))));
  ipcMain.handle('invite:apply', wrap(async (_e, code) => localService.applyInvite(String(code || ''))));
  ipcMain.handle('pet:set', wrap(async (_e, patch) => {
    const pet = localService.setPet(patch || {});
    syncPetWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      try { mainWindow.webContents.send('starbox:profile-changed'); } catch (e) { /* ignore */ }
    }
    return pet;
  }));
  ipcMain.handle('announcements:list', wrap(async () => localService.announcements()));
  ipcMain.handle('announcements:read', wrap(async (_e, id) => localService.markAnnouncementRead(String(id || ''))));
  ipcMain.handle('requests:list', wrap(async () => localService.listRequests()));
  ipcMain.handle('requests:add', wrap(async (_e, data) => localService.addRequest(data || {})));
  ipcMain.handle('requests:delete', wrap(async (_e, id) => localService.deleteRequest(String(id || ''))));
  ipcMain.handle('feedback:list', wrap(async () => localService.listFeedback()));
  ipcMain.handle('feedback:add', wrap(async (_e, data) => localService.addFeedback(data || {})));
  ipcMain.handle('feedback:delete', wrap(async (_e, id) => localService.deleteFeedback(String(id || ''))));
  ipcMain.handle('chat:list', wrap(async () => localService.listChat()));
  ipcMain.handle('chat:send', wrap(async (_e, content) => localService.sendChat(content)));
  ipcMain.handle('chat:clear', wrap(async () => localService.clearChat()));

  // ---- 应用中心 ----
  ipcMain.handle('apps:list', wrap(async () => localService.listApps()));
  ipcMain.handle('apps:addFile', wrap(async (_e, name) => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择要添加的独立程序',
      properties: ['openFile'],
      filters: [{ name: '可执行程序 / 快捷方式', extensions: ['exe', 'bat', 'cmd', 'lnk', 'msi'] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    const file = picked.filePaths[0];
    return localService.addApp({ name: String(name || path.basename(file, path.extname(file))), type: 'file', path: file });
  }));
  ipcMain.handle('apps:addUrl', wrap(async (_e, data) => localService.addApp(Object.assign({}, data || {}, { type: 'url' }))));
  ipcMain.handle('apps:remove', wrap(async (_e, id) => localService.removeApp(String(id || ''))));
  ipcMain.handle('apps:open', wrap(async (_e, id) => {
    const appEntry = localService.listApps().find((a) => a.id === id);
    if (!appEntry) throw new Error('应用不存在');
    if (appEntry.type === 'url') {
      await shell.openExternal(appEntry.url);
    } else {
      if (!fs.existsSync(appEntry.path)) throw new Error('程序文件已不存在');
      const err = await shell.openPath(appEntry.path);
      if (err) throw new Error(err);
    }
    return true;
  }));

  // ---- 诊断与更新 ----
  ipcMain.handle('diag:info', wrap(async () => localService.diagnosticsInfo()));
  ipcMain.handle('diag:logs', wrap(async (_e, limit) => {
    const logs = localService.getRecentLogs(Number(limit) || 200);
    const crashFiles = [];
    try {
      for (const f of fs.readdirSync(localService.crashesDir)) {
        if (/^crash-.*\.log$/.test(f)) {
          crashFiles.push({ name: f, content: fs.readFileSync(path.join(localService.crashesDir, f), 'utf8').slice(0, 4000) });
        }
      }
    } catch (e) { /* ignore */ }
    return { logs, crashes: crashFiles.slice(-20) };
  }));
  ipcMain.handle('diag:openLogs', wrap(async () => {
    const err = await shell.openPath(localService.logsDir);
    if (err) throw new Error(err);
    return true;
  }));
  ipcMain.handle('diag:export', wrap(async () => localService.exportDiagnostics()));
  ipcMain.handle('diag:clearCrashes', wrap(async () => localService.clearCrashes()));
  ipcMain.handle('diag:reportError', wrap(async (_e, payload) => {
    const msg = payload && payload.message ? payload.message : String(payload || '未知错误');
    localService.recordCrash(new Error(msg));
    return true;
  }));
  ipcMain.handle('shortcut:create', wrap(async () => {
    if (process.platform !== 'win32') throw new Error('当前系统不支持创建 .lnk 快捷方式');
    const lnk = path.join(app.getPath('desktop'), `${APP_NAME}.lnk`);
    const opts = {
      target: process.execPath,
      cwd: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(),
      description: APP_NAME,
      icon: process.execPath,
      iconIndex: 0
    };
    if (!app.isPackaged) opts.args = `"${app.getAppPath()}"`;
    const ok = shell.writeShortcutLink(lnk, 'create', opts);
    if (!ok) throw new Error('创建桌面快捷方式失败');
    return lnk;
  }));
  ipcMain.handle('update:check', wrap(async () => {
    const installed = new Map(runtime.listInstalled().map((i) => [i.id, i]));
    const pluginUpdates = [];
    for (const p of getCatalog().plugins || []) {
      const inst = installed.get(p.id);
      if (inst && compareVersion(p.version, inst.version) > 0) {
        pluginUpdates.push({ id: p.id, name: p.name, currentVersion: inst.version, latestVersion: p.version });
      }
    }
    const components = componentManager.listForRenderer().filter((c) => c.installed && c.status === 'outdated');
    return {
      currentVersion: core.VERSION,
      latestVersion: core.VERSION,
      hasUpdate: false,
      pluginUpdates,
      componentUpdates: components.map((c) => ({ id: c.id, name: c.name, installedVersion: c.installedVersion, latestVersion: c.latestVersion })),
      checkedAt: Date.now(),
      note: '当前为本地离线完整版，已检查本地插件与组件版本'
    };
  }));
}

function compareVersion(a, b) {
  const pa = String(a || '0').split(/[.\-+]/).map((n) => Number(n) || 0);
  const pb = String(b || '0').split(/[.\-+]/).map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// ---------------------------------------------------------------- 窗口

function createMainWindow() {
  const iconPath = path.resolve(__dirname, '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: APP_NAME,
    backgroundColor: '#0b0d14',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: false
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    loadSettings();
    assetPluginsDir = resolveAssetPluginsDir();
    iconsDir = path.join(assetPluginsDir, 'icons');

    accountStore = new AccountStore({ userData: app.getPath('userData') });
    localService = new LocalService({
      userData: app.getPath('userData'),
      infoProvider: () => {
        const installed = runtime ? runtime.listInstalled() : [];
        const running = installed.filter((p) => p.running);
        const pluginProcesses = running.map((p) => ({
          plugin: p.name,
          pluginId: p.id,
          account: '独立运行',
          pid: process.pid,
          cpu: '—',
          memoryMB: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
          uptimeSeconds: Math.round(process.uptime()),
          restarts: 0
        }));
        return {
          accountCount: accountStore ? accountStore.listMeta().length : 0,
          installedPluginCount: installed.length,
          runningPluginCount: running.length,
          componentCount: componentManager ? componentManager.listForRenderer().length : 0,
          componentsInstalled: componentManager ? componentManager.listForRenderer().filter((c) => c.installed).length : 0,
          pluginProcesses
        };
      }
    });

    componentManager = new ComponentManager({ userData: app.getPath('userData') });
    try {
      await componentManager.startMarketServer();
    } catch (e) {
      localService.log(`本地组件市场服务启动失败: ${e && e.message}`, 'WARN');
    }
    componentManager.on('progress', (payload) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try { mainWindow.webContents.send('starbox:component-progress', payload); } catch (e) { /* ignore */ }
    });
    componentManager.on('change', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try { mainWindow.webContents.send('starbox:components', componentManager.listForRenderer()); } catch (e) { /* ignore */ }
    });

    protocol.handle('starbox-icon', (request) => {
      try {
        const u = new URL(request.url);
        const name = path.basename(decodeURIComponent(u.pathname));
        const full = path.join(iconsDir, name);
        if (!full.startsWith(path.resolve(iconsDir)) || !fs.existsSync(full)) return new Response('Not Found', { status: 404 });
        return net.fetch(pathToFileURL(full).toString());
      } catch (e) {
        return new Response('Bad Request', { status: 400 });
      }
    });

    downloadManager = new DownloadManager({ getRootDir: getDownloadRoot });
    downloadManager.on('update', broadcastDownloads);

    runtime = new PluginRuntime({
      app,
      pluginsRoot: path.join(app.getPath('userData'), 'plugins'),
      userData: app.getPath('userData'),
      downloadManager,
      componentManager,
      accountStore,
      localService,
      getDownloadRoot,
      onChange: broadcastPlugins
    });
    runtime.assetPluginsDir = assetPluginsDir;

    app.on('web-contents-created', (_event, contents) => {
      try {
        if (contents.getType() === 'webview') {
          contents.setWindowOpenHandler(({ url }) => {
            if (/^https?:\/\//i.test(url)) return { action: 'allow' };
            return { action: 'deny' };
          });
        }
      } catch (e) { /* ignore */ }
    });

    process.on('uncaughtException', (err) => {
      try { localService.recordCrash(err); } catch (e) { /* ignore */ }
    });
    process.on('unhandledRejection', (reason) => {
      try { localService.log(`未处理的 Promise 拒绝: ${reason && (reason.stack || reason.message || reason)}`, 'WARN'); } catch (e) { /* ignore */ }
    });

    registerIpc();
    createMainWindow();
    syncPetWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (runtime) runtime.deactivateAll();
    if (componentManager) componentManager.stopMarketServer();
    destroyPetWindow();
    app.quit();
  });

  app.on('before-quit', () => {
    if (runtime) runtime.deactivateAll();
    if (componentManager) componentManager.stopMarketServer();
    destroyPetWindow();
  });
}
