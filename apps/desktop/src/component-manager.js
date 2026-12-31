'use strict';

/**
 * 星匣工具箱 · 组件管理器
 *
 * 组件目录 components/catalog.json 随软件打包；组件包不再随安装包分发：
 *  - 优先使用本地缓存（<resources>/components/packages），不存在时从 GitHub Release（components-v1）资产按需下载并校验 sha256
 *  - 把组件安装到插件通用的 userData/tools 目录，并维护 registry.json（与插件 kit 约定一致）
 *  - 启动一个只监听 127.0.0.1 的本地组件市场服务，兼容插件 kit 的 tools.install()/list()/status()
 *
 * 目录约定（插件 kit/main/tools.js 读取）：
 *   <userData>/tools/registry.json
 *   <userData>/tools/<id>/<version>/win32-x64/<executable>
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const { readJson, writeJson } = require('./store');

const PLATFORM = 'win32-x64';
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;
const KEEP_VERSIONS = 2;
const COMPONENTS_REPO = process.env.STARBOX_COMPONENTS_REPO || 'zhixiaotx/StarBox';
const COMPONENTS_TAG = process.env.STARBOX_COMPONENTS_TAG || 'components-v1';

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

function looksExecutable(name) {
  return /\.(exe|bat|cmd|com)$/i.test(name);
}

function resolveAssetComponentsDir() {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'components'));
  candidates.push(path.resolve(__dirname, '..', '..', '..', 'components'));
  candidates.push(path.resolve(__dirname, '..', '..', 'components'));
  candidates.push(path.resolve(process.cwd(), 'components'));
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'catalog.json'))) return dir;
  }
  return candidates[0];
}

class ComponentManager extends EventEmitter {
  constructor({ userData, componentsDir }) {
    super();
    this.userData = userData;
    this.componentsDir = componentsDir || resolveAssetComponentsDir();
    this.toolsRoot = path.join(userData, 'tools');
    this.registryFile = path.join(this.toolsRoot, 'registry.json');
    this.catalogFile = path.join(this.componentsDir, 'catalog.json');
    this.catalog = readJson(this.catalogFile, { schema: 1, platform: PLATFORM, total: 0, components: [] });
    if (!Array.isArray(this.catalog.components)) this.catalog.components = [];
    this.inflight = new Map();
    this.server = null;
    this.marketUrl = '';
    this.iconDir = '';
  }

  // ---------------------------------------------------------------- 本地组件市场服务

  async startMarketServer() {
    if (this.server) return this.marketUrl;
    const server = http.createServer((req, res) => this._handleHttp(req, res));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    this.server = server;
    const addr = server.address();
    this.marketUrl = `http://127.0.0.1:${addr.port}`;
    return this.marketUrl;
  }

  stopMarketServer() {
    if (!this.server) return;
    try { this.server.close(); } catch (e) { /* ignore */ }
    this.server = null;
    this.marketUrl = '';
  }

  _sendJson(res, status, data) {
    const body = Buffer.from(JSON.stringify(data), 'utf8');
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(body);
  }

  _handleHttp(req, res) {
    try {
      const url = new URL(req.url || '/', this.marketUrl || 'http://127.0.0.1');
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        this._sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
        return;
      }
      if (url.pathname === '/api/v1/tools.php') {
        this._sendJson(res, 200, this._marketCatalogPayload());
        return;
      }
      if (url.pathname === '/api/v1/tool_download.php') {
        const id = String(url.searchParams.get('id') || '');
        const version = String(url.searchParams.get('version') || '');
        const entry = this._findVersion(id, version);
        if (!entry) {
          this._sendJson(res, 404, { success: false, error: '组件不存在' });
          return;
        }
        const file = this._packagePath(entry);
        if (!file || !fs.existsSync(file)) {
          const releaseUrl = this._releaseAssetUrl(id, entry);
          if (releaseUrl) {
            res.writeHead(302, { Location: releaseUrl, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
            res.end();
            return;
          }
          this._sendJson(res, 404, { success: false, error: '本地组件包不存在' });
          return;
        }
        const stat = fs.statSync(file);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename="${path.basename(entry.executable)}"`,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*'
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(file).pipe(res);
        return;
      }
      if (url.pathname === '/api/v1/info.json') {
        this._sendJson(res, 200, { name: '星匣本地组件市场', components: this.catalog.components.length });
        return;
      }
      this._sendJson(res, 404, { success: false, error: 'Not Found' });
    } catch (err) {
      try { this._sendJson(res, 500, { success: false, error: err.message }); } catch (e) { /* ignore */ }
    }
  }

  _marketCatalogPayload() {
    const base = this.marketUrl || '';
    const tools = this.catalog.components.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      category: c.category || 'runtime',
      homepage: c.homepage || '',
      status: 'active',
      forceUpdate: c.forceUpdate === true,
      minVersion: c.minVersion || '',
      versions: (c.versions || []).map((v) => ({
        version: v.version,
        platform: v.platform || PLATFORM,
        channel: v.channel || 'stable',
        executable: v.executable,
        sha256: v.sha256,
        size: v.size,
        notes: v.notes || '',
        publishedAt: v.publishedAt || 0,
        storage: 'server',
        downloadUrl: `${base}/api/v1/tool_download.php?id=${encodeURIComponent(c.id)}&version=${encodeURIComponent(v.version)}&platform=${PLATFORM}`
      }))
    }));
    return {
      success: true,
      generatedAt: Math.floor(Date.now() / 1000),
      platform: PLATFORM,
      count: tools.length,
      tools
    };
  }

  // ---------------------------------------------------------------- 本地目录与注册表

  _component(id) {
    return this.catalog.components.find((c) => c.id === id) || null;
  }

  _findVersion(id, version) {
    const component = this._component(String(id || ''));
    if (!component) return null;
    const list = component.versions || [];
    const ver = String(version || '').trim();
    if (ver) return list.find((v) => v.version === ver) || null;
    if (component.latest) return list.find((v) => v.version === component.latest.version) || component.latest;
    return list.slice().sort((a, b) => compareVersion(b.version, a.version))[0] || null;
  }

  _packagePath(entry) {
    if (!entry || !entry.package) return '';
    if (/^https?:\/\//i.test(String(entry.package))) return '';
    const root = path.resolve(this.componentsDir);
    const file = path.resolve(root, entry.package);
    if (!file.startsWith(root + path.sep)) return '';
    return file;
  }

  _releaseAssetUrl(id, entry) {
    if (!entry || !entry.version || !entry.executable) return '';
    const asset = `${id}-${entry.version}-${entry.executable}`;
    return `https://github.com/${COMPONENTS_REPO}/releases/download/${encodeURIComponent(COMPONENTS_TAG)}/${encodeURIComponent(asset)}`;
  }

  readRegistry() {
    const reg = readJson(this.registryFile, { version: 1, tools: {}, policies: {} });
    if (!reg.tools || typeof reg.tools !== 'object') reg.tools = {};
    if (!reg.policies || typeof reg.policies !== 'object') reg.policies = {};
    return reg;
  }

  writeRegistry(reg) {
    writeJson(this.registryFile, reg);
  }

  _validInstalledRecord(rec, id) {
    if (!rec || !rec.version || !rec.executable) return null;
    if (!VERSION_RE.test(String(rec.version))) return null;
    const expected = path.join(this.toolsRoot, id, String(rec.version), PLATFORM, String(rec.executable));
    const file = rec.path && fs.existsSync(rec.path) ? rec.path : (fs.existsSync(expected) ? expected : '');
    if (!file) return null;
    const resolved = path.resolve(file);
    if (!resolved.startsWith(path.resolve(this.toolsRoot) + path.sep)) return null;
    return {
      version: String(rec.version),
      executable: path.basename(resolved),
      path: resolved,
      sha256: rec.sha256 || '',
      size: Number(rec.size) || fs.statSync(resolved).size,
      source: rec.source || 'market',
      installedAt: Number(rec.installedAt) || 0
    };
  }

  findInstalled(id) {
    const name = String(id || '');
    const reg = this.readRegistry();
    const byRegistry = this._validInstalledRecord(reg.tools[name], name);
    if (byRegistry) return byRegistry;
    // 兜底扫描：手动放进 tools 目录或注册表丢失时也能识别
    const base = path.join(this.toolsRoot, name);
    if (!fs.existsSync(base)) return null;
    const versions = [];
    for (const ver of fs.readdirSync(base)) {
      if (!VERSION_RE.test(ver)) continue;
      const platDir = path.join(base, ver, PLATFORM);
      if (!fs.existsSync(platDir)) continue;
      const files = fs.readdirSync(platDir).filter((f) => !f.endsWith('.download'));
      files.sort((a, b) => Number(!looksExecutable(a)) - Number(!looksExecutable(b)));
      if (files.length) versions.push({ version: ver, executable: files[0], path: path.join(platDir, files[0]) });
    }
    if (!versions.length) return null;
    versions.sort((a, b) => compareVersion(b.version, a.version));
    const best = versions[0];
    return {
      version: best.version,
      executable: best.executable,
      path: best.path,
      sha256: '',
      size: fs.statSync(best.path).size,
      source: 'local',
      installedAt: fs.statSync(best.path).mtimeMs
    };
  }

  // ---------------------------------------------------------------- 对外查询

  listForRenderer() {
    const out = [];
    const seen = new Set();
    for (const c of this.catalog.components) {
      seen.add(c.id);
      const latest = this._findVersion(c.id, '');
      const installed = this.findInstalled(c.id);
      const pkgExists = !!(latest && this._packagePath(latest) && fs.existsSync(this._packagePath(latest)));
      const releaseUrl = latest ? this._releaseAssetUrl(c.id, latest) : '';
      let status = 'available';
      if (installed) status = latest && compareVersion(latest.version, installed.version) > 0 ? 'outdated' : 'installed';
      out.push({
        id: c.id,
        name: c.name || c.id,
        description: c.description || '',
        category: c.category || 'runtime',
        homepage: c.homepage || '',
        usedBy: c.usedBy || '',
        forceUpdate: c.forceUpdate === true,
        minVersion: c.minVersion || '',
        latestVersion: latest ? latest.version : '',
        executable: latest ? latest.executable : `${c.id}.exe`,
        size: latest ? (Number(latest.size) || 0) : 0,
        sha256: latest ? latest.sha256 : '',
        package: latest ? latest.package : '',
        localAvailable: pkgExists,
        downloadable: pkgExists || !!releaseUrl,
        releaseUrl,
        installed: !!installed,
        installedVersion: installed ? installed.version : '',
        installedPath: installed ? installed.path : '',
        installedAt: installed ? installed.installedAt : 0,
        status
      });
    }
    // 已安装但不在本地目录里的组件也列出来
    const reg = this.readRegistry();
    for (const name of Object.keys(reg.tools)) {
      if (seen.has(name)) continue;
      const installed = this.findInstalled(name);
      if (!installed) continue;
      out.push({
        id: name,
        name,
        description: '本地已安装的组件',
        category: 'local',
        homepage: '',
        usedBy: '',
        forceUpdate: false,
        minVersion: '',
        latestVersion: installed.version,
        executable: installed.executable,
        size: installed.size,
        sha256: installed.sha256 || '',
        package: '',
        localAvailable: false,
        downloadable: false,
        releaseUrl: '',
        installed: true,
        installedVersion: installed.version,
        installedPath: installed.path,
        installedAt: installed.installedAt,
        status: 'installed',
        localOnly: true
      });
    }
    out.sort((a, b) => {
      const order = { ffmpeg: 0, 'yt-dlp': 1, quickjs: 2, librempeg: 3, 'sandboxie-plus': 4 };
      const ao = order[a.id] == null ? 99 : order[a.id];
      const bo = order[b.id] == null ? 99 : order[b.id];
      return ao - bo || a.id.localeCompare(b.id);
    });
    return out;
  }

  status(id) {
    const name = String(id || '');
    if (!NAME_RE.test(name)) {
      return { name, state: 'missing', installedVersion: '', latestVersion: '', path: '', executable: '', canInstall: false, error: '组件名不合法' };
    }
    const installed = this.findInstalled(name);
    const latest = this._findVersion(name, '');
    const pkgExists = !!(latest && this._packagePath(latest) && fs.existsSync(this._packagePath(latest)));
    const releaseUrl = latest ? this._releaseAssetUrl(name, latest) : '';
    const canInstall = pkgExists || !!releaseUrl;
    let state = installed ? 'ready' : 'missing';
    if (installed && latest && compareVersion(latest.version, installed.version) > 0) state = 'outdated';
    return {
      name,
      state,
      installedVersion: installed ? installed.version : '',
      latestVersion: latest ? latest.version : '',
      path: installed ? installed.path : '',
      executable: installed ? installed.executable : (latest ? latest.executable : `${name}.exe`),
      canInstall,
      source: pkgExists ? 'local' : (releaseUrl ? 'release' : ''),
      error: latest ? (canInstall ? '' : '组件下载地址不可用') : '组件目录中没有这个组件'
    };
  }

  resolve(id, customPath) {
    const name = String(id || '');
    if (customPath) {
      const p = String(customPath).trim();
      if (p && fs.existsSync(p)) return p;
    }
    if (!NAME_RE.test(name)) return '';
    const installed = this.findInstalled(name);
    if (installed) return installed.path;
    // 回退到系统 PATH（与插件 kit 的解析顺序保持一致）
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      const exe = process.platform === 'win32' ? `${name}.exe` : name;
      const r = spawnSync(cmd, [exe], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      if (r.status === 0) {
        const first = String(r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
        if (first && fs.existsSync(first)) return first;
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  // ---------------------------------------------------------------- 安装 / 卸载

  _emitProgress(payload) {
    try { this.emit('progress', payload); } catch (e) { /* ignore */ }
  }

  install(id, opts = {}) {
    const name = String(id || '');
    if (!NAME_RE.test(name)) return Promise.reject(new Error('组件名不合法'));
    const key = `${name}:${opts.version || ''}`;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const promise = this._installOnce(name, opts).finally(() => {
      if (this.inflight.get(key) === promise) this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }

  async _installOnce(id, opts) {
    const component = this._component(id);
    if (!component) throw new Error('组件目录中没有这个组件');
    const requested = opts.version ? String(opts.version) : '';
    const entry = this._findVersion(id, requested);
    if (!entry) throw new Error('没有找到对应的组件版本');
    if (!VERSION_RE.test(String(entry.version))) throw new Error('组件版本号非法');
    const executable = String(entry.executable || '');
    if (!executable || executable.includes('..') || /[\\/]/.test(executable)) throw new Error('组件文件名非法');

    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const report = (received, total, percent, message) => {
      const payload = {
        id,
        name: component.name || id,
        received,
        total,
        percent: Math.max(0, Math.min(100, percent)),
        message: message || ''
      };
      if (onProgress) {
        try { onProgress(payload); } catch (e) { /* 插件进度回调异常不影响安装 */ }
      }
      this._emitProgress(payload);
    };

    const existing = this.findInstalled(id);
    const existingValid = existing && existing.version === entry.version && existing.sha256 === String(entry.sha256).toLowerCase();
    if (existing && existing.version === entry.version && !opts.force) {
      report(existing.size || Number(entry.size) || 0, existing.size || Number(entry.size) || 0, 100, `${component.name || id} 已安装`);
      return {
        version: existing.version,
        platform: PLATFORM,
        executable: existing.executable,
        path: existing.path,
        sha256: entry.sha256,
        size: existing.size,
        source: 'market',
        installedAt: existing.installedAt || Date.now()
      };
    }
    void existingValid;

    const packageFile = this._packagePath(entry);
    const localPackage = !!(packageFile && fs.existsSync(packageFile));
    const releaseUrl = this._releaseAssetUrl(id, entry);
    if (!localPackage && !releaseUrl) {
      throw new Error('组件包不存在且无法从 Release 资产下载');
    }
    const totalSize = localPackage ? fs.statSync(packageFile).size : (Number(entry.size) || 0);
    const versionDir = path.join(this.toolsRoot, id, String(entry.version));
    const platDir = path.join(versionDir, PLATFORM);
    const finalPath = path.join(platDir, executable);
    fs.mkdirSync(platDir, { recursive: true });
    const tmpPath = path.join(platDir, `.${executable}.${process.pid}.${Date.now()}.download`);

    report(0, totalSize, 0, localPackage ? `正在安装 ${component.name || id} v${entry.version}…` : `正在从 Release 资产下载 ${component.name || id} v${entry.version}…`);
    const expectedSha = String(entry.sha256 || '').toLowerCase();
    const hash = crypto.createHash('sha256');
    try {
      if (localPackage) {
        await new Promise((resolve, reject) => {
          const input = fs.createReadStream(packageFile);
          const output = fs.createWriteStream(tmpPath);
          let received = 0;
          let lastReport = 0;
          input.on('data', (chunk) => {
            hash.update(chunk);
            received += chunk.length;
            const now = Date.now();
            if (now - lastReport > 150) {
              lastReport = now;
              report(received, totalSize, totalSize ? (received / totalSize) * 100 : 0, `正在解压安装 ${component.name || id}…`);
            }
          });
          input.on('error', reject);
          output.on('error', reject);
          output.on('finish', resolve);
          input.pipe(output);
        });
      } else {
        await this._downloadRemotePackage(releaseUrl, tmpPath, totalSize, hash, report, component, entry, id);
      }
    } catch (err) {
      try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* ignore */ }
      throw err;
    }

    const actualSha = hash.digest('hex');
    if (expectedSha && actualSha !== expectedSha) {
      try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* ignore */ }
      throw new Error(`${id} 校验失败（sha256 不匹配），已拒绝安装`);
    }
    try {
      if (fs.existsSync(finalPath)) fs.rmSync(finalPath, { force: true });
      fs.renameSync(tmpPath, finalPath);
    } catch (err) {
      try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* ignore */ }
      throw err;
    }
    if (process.platform !== 'win32') {
      try { fs.chmodSync(finalPath, 0o755); } catch (e) { /* ignore */ }
    }

    const record = {
      version: String(entry.version),
      platform: PLATFORM,
      executable,
      path: finalPath,
      sha256: actualSha,
      size: fs.statSync(finalPath).size,
      source: 'market',
      installedAt: Date.now()
    };
    const reg = this.readRegistry();
    reg.version = 1;
    reg.tools[id] = record;
    this.writeRegistry(reg);
    this._cleanupVersions(id, String(entry.version));

    report(record.size, record.size, 100, `${component.name || id} 安装完成`);
    this.emit('change');
    return record;
  }

  async _downloadRemotePackage(url, tmpPath, fallbackTotal, hash, report, component, entry, id) {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'starbox-desktop/1.0' } });
    if (!res.ok || !res.body) throw new Error(`下载组件包失败：HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length') || 0) || fallbackTotal || 0;
    const output = fs.createWriteStream(tmpPath);
    const reader = res.body.getReader();
    let received = 0;
    let lastReport = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        hash.update(buf);
        received += buf.length;
        if (!output.write(buf)) await new Promise((resolve) => output.once('drain', resolve));
        const now = Date.now();
        if (now - lastReport > 150) {
          lastReport = now;
          report(received, total, total ? (received / total) * 100 : 0, `正在下载 ${component.name || id} v${entry.version}…`);
        }
      }
      await new Promise((resolve, reject) => output.end((err) => (err ? reject(err) : resolve())));
    } catch (err) {
      try { output.destroy(); } catch (e) { /* ignore */ }
      throw err;
    }
    if (!received) throw new Error('组件包下载为空');
    return received;
  }

  _cleanupVersions(id, keepVersion) {
    const base = path.join(this.toolsRoot, id);
    try {
      const dirs = fs.readdirSync(base)
        .filter((v) => VERSION_RE.test(v) && fs.statSync(path.join(base, v)).isDirectory())
        .sort((a, b) => compareVersion(b, a));
      const keep = new Set([keepVersion, ...dirs].slice(0, KEEP_VERSIONS));
      for (const ver of dirs) {
        if (!keep.has(ver)) {
          try { fs.rmSync(path.join(base, ver), { recursive: true, force: true }); } catch (e) { /* ignore */ }
        }
      }
    } catch (e) { /* ignore */ }
  }

  uninstall(id) {
    const name = String(id || '');
    if (!NAME_RE.test(name)) throw new Error('组件名不合法');
    const dir = path.join(this.toolsRoot, name);
    if (path.resolve(dir).startsWith(path.resolve(this.toolsRoot) + path.sep) && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const reg = this.readRegistry();
    if (reg.tools[name]) {
      delete reg.tools[name];
      this.writeRegistry(reg);
    }
    this.emit('change');
    return true;
  }
}

module.exports = { ComponentManager, resolveAssetComponentsDir, PLATFORM };
