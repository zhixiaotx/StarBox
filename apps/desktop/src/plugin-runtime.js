'use strict';

/**
 * 星匣工具箱 · 插件运行时（兼容旧插件契约）
 *
 * 插件包（.zpk）根目录包含 manifest.json + main.js + kit/ + lib/ + ui/ + icon.png，
 * main.js 通过 `module.exports = createApp({...})` 导出 { activate(ctx), deactivate() }。
 *
 * 宿主在主进程内加载插件：require('electron') 仍拿到真实的 Electron（插件直接创建自己的窗口），
 * 只额外注入 `--zc-plugin-id` / `--kit-plugin-id` 启动参数，让插件底座 preload 知道自己的身份。
 */

const fs = require('fs');
const path = require('path');
const Module = require('module');
const crypto = require('crypto');
const { BrowserWindow } = require('electron');
const { extractZip } = require('./zip');
const { readJson, writeJson } = require('./store');

const MAX_PACKAGE_BYTES = 128 * 1024 * 1024;
const ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;
const LOG_LIMIT = 400;
const LOCKED_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRY_DELAYS = [0, 60, 150, 300, 600, 1000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Windows 上杀毒软件 / 搜索索引会短暂占用刚写入的目录，重命名失败时稍等重试
async function renameWithRetry(from, to) {
  let lastErr = null;
  for (const delay of RETRY_DELAYS) {
    if (delay) await sleep(delay);
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      lastErr = err;
      if (!LOCKED_CODES.has(err && err.code)) throw err;
    }
  }
  throw lastErr;
}

function safeDirName(name) {
  return String(name || '插件').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').trim().slice(0, 40) || '插件';
}

function clearRequireCache(dir) {
  const root = path.resolve(dir) + path.sep;
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(root)) delete require.cache[key];
  }
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') throw new Error('manifest.json 不是对象');
  if (!ID_RE.test(String(manifest.id || ''))) throw new Error('manifest.id 非法');
  if (!manifest.name) throw new Error('manifest.name 缺失');
  if (!VERSION_RE.test(String(manifest.version || ''))) throw new Error('manifest.version 非法（需 x.y.z）');
  if (!manifest.main && !manifest.content) throw new Error('manifest 需要 main 或 content');
  for (const key of ['main', 'icon', 'content', 'styles']) {
    const v = manifest[key];
    if (v && (typeof v !== 'string' || v.includes('..') || v.startsWith('/'))) throw new Error(`manifest.${key} 路径非法`);
  }
  return manifest;
}

class PluginRuntime {
  constructor(options) {
    this.app = options.app;
    this.pluginsRoot = options.pluginsRoot;
    this.userData = options.userData;
    this.catalog = new Map();
    this.downloadManager = options.downloadManager;
    this.componentManager = options.componentManager || null;
    this.accountStore = options.accountStore || null;
    this.localService = options.localService || null;
    this.getDownloadRoot = options.getDownloadRoot;
    this.onChange = options.onChange || (() => {});
    this.registryFile = path.join(this.pluginsRoot, 'registry.json');
    this.registry = { version: 1, plugins: {} };
    this.instances = new Map(); // id -> { record, module, handlers, disposers, windows, logs, ctx }
    this.dirToId = new Map(); // 插件版本目录 -> 插件 id（用于 require('electron') 识别来源）
    this.shims = new Map();
    this._loadHookInstalled = false;
    this.loadRegistry();
  }

  // ---------------------------------------------------------------- 注册表

  loadRegistry() {
    const data = readJson(this.registryFile, { version: 1, plugins: {} });
    this.registry = { version: 1, plugins: (data && data.plugins) || {} };
    for (const id of Object.keys(this.registry.plugins)) {
      const rec = this.registry.plugins[id];
      if (!rec || !rec.dir || !fs.existsSync(path.join(rec.dir, 'manifest.json'))) {
        delete this.registry.plugins[id];
        continue;
      }
      try {
        rec.manifest = JSON.parse(fs.readFileSync(path.join(rec.dir, 'manifest.json'), 'utf8'));
        this.dirToId.set(path.resolve(rec.dir), id);
      } catch (e) {
        delete this.registry.plugins[id];
      }
    }
  }

  saveRegistry() {
    writeJson(this.registryFile, this.registry);
  }

  // ---------------------------------------------------------------- 目录与安装

  async installFromCatalog(entry, pluginsAssetDir) {
    if (!entry || !entry.id) throw new Error('插件条目无效');
    const zpkPath = path.resolve(pluginsAssetDir, entry.package || '');
    if (!zpkPath.startsWith(path.resolve(pluginsAssetDir))) throw new Error('插件包路径非法');
    return this.installFromFile(zpkPath, { source: 'catalog', expectedId: entry.id, expectedSha256: entry.sha256 });
  }

  async installFromFile(zipPath, opts = {}) {
    const src = path.resolve(String(zipPath || ''));
    if (!fs.existsSync(src)) throw new Error('插件包不存在');
    const stat = fs.statSync(src);
    if (stat.size > MAX_PACKAGE_BYTES) throw new Error('插件包超过 128MB 上限');
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
    if (opts.expectedSha256 && opts.expectedSha256 !== sha256) throw new Error('插件包校验失败（sha256 不一致）');

    const tmpDir = path.join(this.pluginsRoot, '.tmp', `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      extractZip(src, tmpDir);
      const manifestPath = path.join(tmpDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) throw new Error('插件包缺少 manifest.json');
      const manifest = validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
      if (opts.expectedId && opts.expectedId !== manifest.id) throw new Error('插件包与市场条目不一致');
      if (manifest.main && !fs.existsSync(path.join(tmpDir, manifest.main))) throw new Error('插件入口文件不存在: ' + manifest.main);

      if (this.instances.has(manifest.id)) this.deactivate(manifest.id);

      const idRoot = path.join(this.pluginsRoot, manifest.id);
      const versionDir = path.join(idRoot, manifest.version);
      fs.mkdirSync(idRoot, { recursive: true });
      if (fs.existsSync(versionDir)) fs.rmSync(versionDir, { recursive: true, force: true });
      try {
        await renameWithRetry(tmpDir, versionDir);
      } catch (err) {
        // 目标已存在（例如旧版本目录占位）时清掉后重试一次
        if (fs.existsSync(versionDir)) {
          fs.rmSync(versionDir, { recursive: true, force: true });
          await renameWithRetry(tmpDir, versionDir);
        } else {
          throw err;
        }
      }
      // 同一插件只保留当前版本
      for (const other of fs.readdirSync(idRoot)) {
        if (other !== manifest.version) {
          try { fs.rmSync(path.join(idRoot, other), { recursive: true, force: true }); } catch (e) { /* ignore */ }
        }
      }
      for (const [dir, id] of [...this.dirToId.entries()]) {
        if (id === manifest.id) this.dirToId.delete(dir);
      }
      this.dirToId.set(path.resolve(versionDir), manifest.id);
      this.registry.plugins[manifest.id] = {
        id: manifest.id,
        version: manifest.version,
        dir: versionDir,
        manifest,
        sha256,
        source: opts.source || 'file',
        installedAt: Date.now()
      };
      this.saveRegistry();
      this.onChange();
      return this.registry.plugins[manifest.id];
    } catch (err) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
      throw err;
    }
  }

  uninstall(id) {
    const rec = this.registry.plugins[id];
    if (!rec) throw new Error('未安装该插件');
    if (this.instances.has(id)) this.deactivate(id);
    const idRoot = path.join(this.pluginsRoot, id);
    if (path.resolve(idRoot).startsWith(path.resolve(this.pluginsRoot) + path.sep) && fs.existsSync(idRoot)) {
      fs.rmSync(idRoot, { recursive: true, force: true });
    }
    for (const [dir, pid] of [...this.dirToId.entries()]) if (pid === id) this.dirToId.delete(dir);
    delete this.registry.plugins[id];
    this.saveRegistry();
    this.onChange();
    return true;
  }

  listInstalled() {
    return Object.values(this.registry.plugins).map((rec) => ({
      id: rec.id,
      name: rec.manifest.name,
      version: rec.version,
      description: rec.manifest.description || '',
      author: rec.manifest.author || '',
      dir: rec.dir,
      installedAt: rec.installedAt,
      source: rec.source || 'file',
      running: this.instances.has(rec.id),
      icon: fs.existsSync(path.join(rec.dir, rec.manifest.icon || 'icon.png')) ? path.join(rec.dir, rec.manifest.icon || 'icon.png') : ''
    }));
  }

  isRunning(id) {
    return this.instances.has(id);
  }

  getLogs(id) {
    const inst = this.instances.get(id);
    return inst ? inst.logs.slice() : [];
  }

  // ---------------------------------------------------------------- electron 兼容层

  _installLoadHook() {
    if (this._loadHookInstalled) return;
    this._loadHookInstalled = true;
    const runtime = this;
    const originalLoad = Module._load;
    Module._load = function starBoxLoad(request, parent, isMain) {
      if (request === 'electron' && parent && parent.filename) {
        const pluginId = runtime._pluginIdForFile(parent.filename);
        if (pluginId) return runtime._shimFor(pluginId);
      }
      return originalLoad.apply(this, arguments);
    };
  }

  _pluginIdForFile(filename) {
    const resolved = path.resolve(filename);
    for (const [dir, id] of this.dirToId) {
      if (resolved === dir || resolved.startsWith(dir + path.sep)) return id;
    }
    return '';
  }

  _shimFor(pluginId) {
    if (this.shims.has(pluginId)) return this.shims.get(pluginId);
    const runtime = this;
    const electron = require('electron');
    const RealBrowserWindow = electron.BrowserWindow;
    const WrappedBrowserWindow = new Proxy(RealBrowserWindow, {
      construct(target, args) {
        const options = Object.assign({}, args[0] || {});
        const wp = Object.assign({}, options.webPreferences || {});
        const extra = Array.isArray(wp.additionalArguments) ? wp.additionalArguments.slice() : [];
        const hasZc = extra.some((a) => typeof a === 'string' && a.startsWith('--zc-plugin-id='));
        const hasKit = extra.some((a) => typeof a === 'string' && a.startsWith('--kit-plugin-id='));
        if (!hasZc) extra.push(`--zc-plugin-id=${pluginId}`);
        if (!hasKit) extra.push(`--kit-plugin-id=${pluginId}`);
        wp.additionalArguments = extra;
        options.webPreferences = wp;
        const win = Reflect.construct(target, [options], target);
        const inst = runtime.instances.get(pluginId);
        if (inst) {
          inst.windows.add(win);
          win.once('closed', () => inst.windows.delete(win));
        }
        return win;
      }
    });
    const shim = new Proxy(electron, {
      get(target, prop, receiver) {
        if (prop === 'BrowserWindow') return WrappedBrowserWindow;
        return Reflect.get(target, prop, receiver);
      }
    });
    this.shims.set(pluginId, shim);
    return shim;
  }

  // ---------------------------------------------------------------- ctx 构造

  _buildHost(pluginId, permissions) {
    const runtime = this;
    const licenseSession = () => {
      if (runtime.localService) return runtime.localService.licenseSession();
      return {
        loggedIn: false,
        user: null,
        membership: { active: false, planId: null, planName: '', expiresAt: 0, deviceLimit: 1, features: [] },
        device: { id: '', name: '' },
        offline: true,
        serverTime: Date.now(),
        graceDays: 7
      };
    };
    const notSupported = async () => { throw new Error('星匣电脑端未启用该在线服务'); };
    const accountStore = runtime.accountStore;
    return {
      apiVersion: 1,
      permissions: permissions.slice(),
      supports(perm) { return typeof perm === 'string' && permissions.includes(perm); },
      accounts: accountStore ? {
        list: () => accountStore.listMeta(),
        get: (id) => accountStore.getMeta(String(id || '')),
        current: () => null,
        cookieHeader: (id) => accountStore.getCookies(String(id || '')).cookieHeader,
        add: (data) => accountStore.addAccount(data),
        update: (id, patch) => accountStore.updateAccount(String(id || ''), patch || {}),
        delete: (id) => accountStore.deleteAccount(String(id || '')),
        moveToGroup: (ids, groupId) => accountStore.moveToGroup(Array.isArray(ids) ? ids : [ids], String(groupId || ''))
      } : {
        list: () => [],
        get: () => null,
        current: () => null,
        cookieHeader: () => '',
        add: notSupported,
        update: notSupported,
        delete: notSupported,
        moveToGroup: notSupported
      },
      groups: accountStore ? {
        list: () => accountStore.listGroups(),
        add: (data) => accountStore.addGroup(data),
        update: (id, patch) => accountStore.updateGroup(String(id || ''), patch || {}),
        delete: (id) => accountStore.deleteGroup(String(id || ''))
      } : { list: () => [], add: notSupported, update: notSupported, delete: notSupported },
      downloads: {
        list: () => ({ baseDir: runtime.getDownloadRoot(), tasks: runtime.downloadManager ? runtime.downloadManager.list() : [] })
      },
      license: {
        session: licenseSession,
        entitlements: () => (runtime.localService
          ? runtime.localService.licenseEntitlements()
          : { apps: [], plugins: [], signedToken: '', tokenExpiresAt: 0, serverTime: Date.now(), graceDays: 7 }),
        access: () => {
          const session = licenseSession();
          const active = !!(session && session.membership && session.membership.active);
          return { id: pluginId, access: active ? 'full' : 'none', expiresAt: active ? session.membership.expiresAt : 0 };
        }
      },
      vars: {
        all: async () => ({ vars: {} }),
        get: async (_key, defaultValue) => defaultValue
      },
      tools: runtime.componentManager ? {
        list: async () => runtime.componentManager.listForRenderer(),
        status: async (name) => runtime.componentManager.status(name),
        resolve: (name, customPath) => runtime.componentManager.resolve(name, customPath),
        path: (name) => runtime.componentManager.resolve(name),
        install: (name, opts) => runtime.componentManager.install(String(name || ''), opts || {})
      } : {
        list: () => [],
        get: () => null,
        resolve: () => '',
        status: () => ({ state: 'missing', canInstall: false, error: '组件管理器不可用' }),
        install: notSupported
      },
      on: () => () => {}
    };
  }

  _buildCtx(record, inst) {
    const runtime = this;
    const manifest = record.manifest || {};
    const pluginId = record.id;
    const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    const pluginDir = record.dir;
    const partition = `persist:starbox_${pluginId.replace(/[^a-z0-9]/gi, '_')}`;
    const log = (...args) => {
      const line = args.map((v) => {
        if (typeof v === 'string') return v;
        if (v instanceof Error) return v.stack || v.message;
        try { return JSON.stringify(v); } catch (e) { return String(v); }
      }).join(' ');
      const stamped = `[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${line}`;
      inst.logs.push(stamped);
      if (inst.logs.length > LOG_LIMIT) inst.logs.splice(0, inst.logs.length - LOG_LIMIT);
      try { console.log(`[插件:${pluginId}] ${line}`); } catch (e) { /* ignore */ }
    };
    return {
      plugin: { id: pluginId, version: record.version, dir: pluginDir, name: manifest.name || pluginId },
      accountId: null,
      partition,
      standalone: true,
      permissions,
      userData: this.userData,
      host: this._buildHost(pluginId, permissions),
      bus: {
        plugins: async () => [],
        emit: async () => 0,
        on: () => () => {},
        call: async () => { throw new Error('星匣电脑端未启用插件总线'); }
      },
      ui: {
        send(type, data) {
          const main = runtime.onPluginUi && runtime.onPluginUi({ pluginId, type, data });
          void main;
        },
        setTitle() {},
        close() {}
      },
      log,
      handle(name, fn) {
        if (typeof name !== 'string' || typeof fn !== 'function') throw new Error('handle(name, fn) 参数非法');
        inst.handlers.set(name, fn);
      },
      download(options, hooks) {
        const opts = Object.assign({}, options || {});
        if (!opts.dir) opts.dir = runtime.getDownloadRoot();
        if (!opts.pluginName) opts.pluginName = manifest.name || pluginId;
        return runtime.downloadManager.start(opts, hooks || {});
      },
      cancelDownload(taskId) {
        return Promise.resolve(runtime.downloadManager.cancel(taskId));
      },
      getDownloadDir() {
        const dir = path.join(runtime.getDownloadRoot(), safeDirName(manifest.name || pluginId));
        try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* ignore */ }
        return dir;
      },
      marketUrl: this.componentManager && this.componentManager.marketUrl ? this.componentManager.marketUrl : '',
      downloadSource: 'local',
      onDispose(fn) {
        if (typeof fn === 'function') inst.disposers.push(fn);
      }
    };
  }

  // ---------------------------------------------------------------- 生命周期

  async open(id) {
    const record = this.registry.plugins[id];
    if (!record) throw new Error('未安装该插件');
    let inst = this.instances.get(id);
    if (inst) {
      const openHandler = inst.handlers.get('app:open');
      if (openHandler) {
        await openHandler({});
      } else {
        const alive = [...inst.windows].find((w) => w && !w.isDestroyed());
        if (alive) {
          if (alive.isMinimized()) alive.restore();
          alive.show();
          alive.focus();
        }
      }
      return { ok: true, running: true };
    }
    return this.activate(record);
  }

  async activate(record) {
    const id = record.id;
    if (this.instances.has(id)) return this.open(id);
    this._installLoadHook();
    const inst = {
      record,
      module: null,
      handlers: new Map(),
      disposers: [],
      windows: new Set(),
      logs: [],
      ctx: null
    };
    this.instances.set(id, inst);
    const ctx = this._buildCtx(record, inst);
    inst.ctx = ctx;
    try {
      clearRequireCache(record.dir);
      const mainPath = path.join(record.dir, record.manifest.main || 'main.js');
      if (!fs.existsSync(mainPath)) throw new Error('插件入口不存在: ' + (record.manifest.main || 'main.js'));
      const mod = require(mainPath);
      inst.module = mod;
      let ret;
      if (mod && typeof mod.activate === 'function') ret = mod.activate(ctx);
      else if (typeof mod === 'function') ret = mod(ctx);
      else throw new Error('插件入口未导出 activate(ctx)');
      await Promise.resolve(ret);
      this.onChange();
      return { ok: true, running: true };
    } catch (err) {
      inst.logs.push(`[错误] 加载失败: ${(err && err.stack) || err}`);
      this.instances.delete(id);
      clearRequireCache(record.dir);
      this.onChange();
      throw err;
    }
  }

  async close(id) {
    if (!this.instances.has(id)) return { ok: true, running: false };
    this.deactivate(id);
    return { ok: true, running: false };
  }

  deactivate(id) {
    const inst = this.instances.get(id);
    if (!inst) return;
    this.instances.delete(id);
    try {
      if (inst.module && typeof inst.module.deactivate === 'function') inst.module.deactivate();
    } catch (e) { /* 插件清理异常不影响宿主 */ }
    for (const fn of inst.disposers.splice(0).reverse()) {
      try { fn(); } catch (e) { /* ignore */ }
    }
    for (const win of inst.windows) {
      try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) { /* ignore */ }
    }
    inst.windows.clear();
    clearRequireCache(inst.record.dir);
    this.onChange();
  }

  deactivateAll() {
    for (const id of [...this.instances.keys()]) this.deactivate(id);
  }

  async invoke(id, name, payload) {
    const inst = this.instances.get(id);
    if (!inst) throw new Error('插件未运行');
    const fn = inst.handlers.get(name);
    if (typeof fn !== 'function') throw new Error(`插件未注册处理函数: ${name}`);
    return fn(payload === undefined ? {} : payload);
  }
}

module.exports = { PluginRuntime };
