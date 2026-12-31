'use strict';

/**
 * 星匣工具箱 · 电脑端主进程
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, net
} = require('electron');
const { readJson, writeJson } = require('./store');
const { DownloadManager } = require('./download-manager');
const { PluginRuntime } = require('./plugin-runtime');
const { ComponentManager } = require('./component-manager');

const APP_NAME = '星匣工具箱';

app.setName(APP_NAME);

protocol.registerSchemesAsPrivileged([
  { scheme: 'starbox-icon', privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true, stream: true } }
]);

let mainWindow = null;
let runtime = null;
let downloadManager = null;
let componentManager = null;
let assetPluginsDir = '';
let iconsDir = '';
let catalogCache = null;
let settings = { downloadDir: '' };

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
  settings = { downloadDir: typeof saved.downloadDir === 'string' ? saved.downloadDir : '' };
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

function installState() {
  const installed = new Map(runtime.listInstalled().map((item) => [item.id, item]));
  return installed;
}

function pluginListForRenderer() {
  const installed = installState();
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
      id: inst.id,
      name: inst.name,
      version: inst.version,
      description: inst.description,
      author: inst.author,
      category: 'local',
      categoryName: '本地安装',
      tags: [],
      featured: false,
      sortWeight: 0,
      standalone: true,
      permissions: [],
      iconUrl: '',
      package: '',
      size: 0,
      sha256: '',
      downloads: 0,
      installed: true,
      installedVersion: inst.version,
      running: inst.running,
      installedAt: inst.installedAt,
      localOnly: true
    });
  }
  return { plugins: list, categories: catalog.categories || [], total: list.length };
}

function broadcastPlugins() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('starbox:plugins', pluginListForRenderer());
  } catch (e) { /* 窗口正在关闭 */ }
}

function broadcastDownloads() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('starbox:downloads', downloadManager.list());
  } catch (e) { /* ignore */ }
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

function registerIpc() {
  ipcMain.handle('app:info', wrap(async () => ({
    name: APP_NAME,
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    userData: app.getPath('userData'),
    downloadDir: getDownloadRoot(),
    pluginsDir: path.join(app.getPath('userData'), 'plugins'),
    assetPluginsDir,
    componentsDir: componentManager ? componentManager.componentsDir : '',
    toolsDir: componentManager ? componentManager.toolsRoot : '',
    componentMarketUrl: componentManager ? componentManager.marketUrl : ''
  })));

  ipcMain.handle('components:list', wrap(async () => componentManager.listForRenderer()));
  ipcMain.handle('components:install', wrap(async (_e, id) => componentManager.install(String(id || ''))));
  ipcMain.handle('components:uninstall', wrap(async (_e, id) => componentManager.uninstall(String(id || ''))));
  ipcMain.handle('components:reveal', wrap(async (_e, id) => {
    const installed = componentManager.findInstalled(String(id || ''));
    if (installed && fs.existsSync(installed.path)) {
      shell.showItemInFolder(installed.path);
      return true;
    }
    const entry = componentManager._findVersion(String(id || ''), '');
    const pkg = entry ? componentManager._packagePath(entry) : '';
    if (pkg && fs.existsSync(pkg)) {
      shell.showItemInFolder(pkg);
      return true;
    }
    throw new Error('未找到该组件的本地文件');
  }));
  ipcMain.handle('components:openDir', wrap(async () => {
    const dir = componentManager.toolsRoot;
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
    return true;
  }));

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
    return runtime.installFromCatalog(entry, assetPluginsDir);
  }));

  ipcMain.handle('plugins:installFile', wrap(async () => {
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择星匣插件包',
      properties: ['openFile'],
      filters: [{ name: '星匣插件包 (*.zpk)', extensions: ['zpk', 'shaobox'] }]
    });
    if (picked.canceled || !picked.filePaths.length) return null;
    return runtime.installFromFile(picked.filePaths[0], { source: 'file' });
  }));

  ipcMain.handle('plugins:open', wrap(async (_e, id) => runtime.open(String(id))));
  ipcMain.handle('plugins:close', wrap(async (_e, id) => runtime.close(String(id))));

  ipcMain.handle('plugins:uninstall', wrap(async (_e, id) => {
    runtime.uninstall(String(id));
    return true;
  }));

  ipcMain.handle('plugins:reveal', wrap(async (_e, id) => {
    const rec = runtime.registry.plugins[String(id)];
    if (!rec) throw new Error('未安装该插件');
    shell.showItemInFolder(path.join(rec.dir, rec.manifest.main || 'main.js'));
    return true;
  }));

  ipcMain.handle('plugins:logs', wrap(async (_e, id) => runtime.getLogs(String(id))));

  ipcMain.handle('downloads:list', wrap(async () => downloadManager.list()));
  ipcMain.handle('downloads:cancel', wrap(async (_e, id) => downloadManager.cancel(String(id))));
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
  ipcMain.handle('downloads:clear', wrap(async () => downloadManager.clearFinished()));
  ipcMain.handle('downloads:openDir', wrap(async () => {
    const dir = getDownloadRoot();
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
    return true;
  }));

  ipcMain.handle('settings:get', wrap(async () => Object.assign({}, settings, { effectiveDownloadDir: getDownloadRoot() })));
  ipcMain.handle('settings:set', wrap(async (_e, patch) => {
    if (patch && typeof patch.downloadDir === 'string') settings.downloadDir = patch.downloadDir.trim();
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
}

function createMainWindow() {
  const iconPath = path.resolve(__dirname, '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    title: APP_NAME,
    backgroundColor: '#0b0d14',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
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

    componentManager = new ComponentManager({ userData: app.getPath('userData') });
    try {
      await componentManager.startMarketServer();
    } catch (e) {
      console.warn('[Components] 本地组件市场服务启动失败:', e && e.message);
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
      getDownloadRoot,
      onChange: broadcastPlugins
    });
    runtime.assetPluginsDir = assetPluginsDir;

    registerIpc();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (runtime) runtime.deactivateAll();
    if (componentManager) componentManager.stopMarketServer();
    app.quit();
  });

  app.on('before-quit', () => {
    if (runtime) runtime.deactivateAll();
    if (componentManager) componentManager.stopMarketServer();
  });
}
