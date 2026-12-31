'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { net, session } = require('electron');

function sanitizeFilename(name, fallback = 'download') {
  let out = String(name || '').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').replace(/^\.+|\.+$/g, '').trim();
  if (!out) out = fallback;
  return out.slice(0, 160);
}

function uniquePath(dir, filename) {
  const ext = path.extname(filename);
  const base = filename.slice(0, filename.length - ext.length) || 'download';
  let candidate = path.join(dir, filename);
  let i = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    i += 1;
  }
  return candidate;
}

/**
 * 下载中心：统一管理插件通过 ctx.download 发起的任务。
 * 支持查看进度 / 暂停 / 继续 / 取消 / 重试 / 移除 / 清空已完成 / 清空全部。
 */
class DownloadManager extends EventEmitter {
  constructor({ getRootDir, getDownloadDir }) {
    super();
    this.getRootDir = getRootDir;
    this.getDownloadDir = getDownloadDir; // 兼容保留
    this.tasks = new Map();
    this.seq = 0;
  }

  list() {
    return [...this.tasks.values()].map((t) => this._public(t));
  }

  _public(t) {
    return {
      id: t.id,
      name: t.filename,
      url: t.url,
      savePath: t.savePath,
      dir: t.dir,
      received: t.received,
      total: t.total,
      speed: t.speed,
      percent: t.total > 0 ? Math.min(100, Math.round((t.received / t.total) * 1000) / 10) : (t.status === 'completed' ? 100 : 0),
      status: t.status,
      error: t.error || '',
      pluginName: t.pluginName || '',
      createdAt: t.createdAt,
      finishedAt: t.finishedAt || 0
    };
  }

  _emitUpdate() {
    this.emit('update', this.list());
  }

  _notifyHooks(task, event) {
    const hooks = task.hooks || {};
    const fn = event === 'progress' ? hooks.onProgress : event === 'complete' ? hooks.onComplete : hooks.onError;
    if (typeof fn !== 'function') return;
    try { fn(this._public(task)); } catch (e) { /* 插件回调异常不影响宿主 */ }
  }

  start(options, hooks) {
    const opts = options || {};
    const url = String(opts.url || '');
    if (!/^https?:\/\//i.test(url) && !/^file:\/\//i.test(url)) {
      return Promise.reject(new Error('只支持 http/https/file 下载地址'));
    }
    let dir = opts.dir ? String(opts.dir) : '';
    if (!dir) dir = this.getRootDir();
    fs.mkdirSync(dir, { recursive: true });
    let filename = sanitizeFilename(opts.filename || '', '');
    if (!filename) {
      try { filename = sanitizeFilename(decodeURIComponent(path.posix.basename(new URL(url).pathname)), 'download'); } catch (e) { filename = 'download'; }
    }
    const id = `dl_${Date.now().toString(36)}_${++this.seq}`;
    const task = {
      id, url, dir, filename,
      opts, hooks: hooks || {},
      savePath: '', received: 0, total: 0, speed: 0,
      status: 'pending', error: '',
      pluginName: opts.pluginName || '',
      createdAt: Date.now(), finishedAt: 0,
      controller: new AbortController(),
      canceled: false, paused: false,
      lastEmit: 0, lastBytes: 0, lastTime: Date.now()
    };
    this.tasks.set(id, task);
    this._emitUpdate();
    this._spawn(task);
    return Promise.resolve(id);
  }

  _spawn(task) {
    task.canceled = false;
    task.paused = false;
    task.controller = new AbortController();
    task.received = 0;
    task.total = 0;
    task.speed = 0;
    task.error = '';
    task.savePath = '';
    task.finishedAt = 0;
    task.lastEmit = 0;
    task.lastBytes = 0;
    task.lastTime = Date.now();
    task.status = 'pending';
    this._emitUpdate();
    this._run(task, task.opts).catch((err) => {
      if (task.canceled) return;
      this._fail(task, err && err.message ? err.message : String(err));
    });
  }

  async _run(task, opts) {
    const tmpPath = path.join(task.dir, `.${task.filename}.starbox-part`);
    let stream = null;
    try {
      if (/^file:\/\//i.test(task.url)) {
        const src = new URL(task.url);
        const from = decodeURIComponent(src.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
        fs.copyFileSync(from, tmpPath);
        task.total = fs.statSync(tmpPath).size;
        task.received = task.total;
        task.status = 'downloading';
        this._emitUpdate();
      } else {
        const ses = opts.partition ? session.fromPartition(String(opts.partition)) : session.defaultSession;
        const res = await net.fetch(task.url, {
          method: 'GET',
          headers: opts.headers && typeof opts.headers === 'object' ? opts.headers : undefined,
          session: ses,
          redirect: 'follow',
          signal: task.controller.signal
        });
        if (!res.ok) throw new Error(`服务器返回 HTTP ${res.status}`);
        const len = Number(res.headers.get('content-length') || 0);
        task.total = Number.isFinite(len) ? len : 0;
        if (!res.body) throw new Error('响应没有可读取的数据流');
        task.status = 'downloading';
        this._emitUpdate();
        stream = fs.createWriteStream(tmpPath);
        const reader = res.body.getReader();
        for (;;) {
          if (task.canceled) break;
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          task.received += value.length;
          if (!stream.write(Buffer.from(value))) await new Promise((r) => stream.once('drain', r));
          const now = Date.now();
          if (now - task.lastEmit > 180) {
            const dt = Math.max(1, now - task.lastTime) / 1000;
            const instant = (task.received - task.lastBytes) / dt;
            task.speed = task.speed ? task.speed * 0.6 + instant * 0.4 : instant;
            task.lastBytes = task.received;
            task.lastTime = now;
            task.lastEmit = now;
            this._emitUpdate();
            this._notifyHooks(task, 'progress');
          }
        }
        if (task.canceled) {
          try { await reader.cancel(); } catch (e) { /* ignore */ }
          await new Promise((r) => stream.end(r));
          stream = null;
          try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* ignore */ }
          task.status = task.paused ? 'paused' : 'cancelled';
          task.speed = 0;
          task.finishedAt = Date.now();
          this._emitUpdate();
          if (!task.paused) this._notifyHooks(task, 'complete');
          return;
        }
        await new Promise((resolve, reject) => stream.end((err) => (err ? reject(err) : resolve())));
        stream = null;
        if (task.total <= 0) task.total = task.received;
      }
      const finalPath = uniquePath(task.dir, task.filename);
      fs.renameSync(tmpPath, finalPath);
      task.savePath = finalPath;
      task.status = 'completed';
      task.speed = 0;
      task.received = task.received || fs.statSync(finalPath).size;
      if (!task.total) task.total = task.received;
      task.finishedAt = Date.now();
      this._emitUpdate();
      this._notifyHooks(task, 'complete');
    } catch (err) {
      if (stream) { try { stream.destroy(); } catch (e) { /* ignore */ } }
      try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* ignore */ }
      if (task.canceled || (err && (err.name === 'AbortError' || err.code === 'ERR_ABORTED'))) {
        task.status = task.paused ? 'paused' : 'cancelled';
        task.speed = 0;
        task.finishedAt = Date.now();
        this._emitUpdate();
        if (!task.paused) this._notifyHooks(task, 'complete');
        return;
      }
      this._fail(task, err && err.message ? err.message : String(err));
    }
  }

  _fail(task, message) {
    task.status = 'error';
    task.error = message || '下载失败';
    task.speed = 0;
    task.finishedAt = Date.now();
    this._emitUpdate();
    this._notifyHooks(task, 'error');
  }

  pause(id) {
    const task = this.tasks.get(String(id || ''));
    if (!task) return false;
    if (task.status !== 'pending' && task.status !== 'downloading') return false;
    task.paused = true;
    task.canceled = true;
    try { task.controller.abort(); } catch (e) { /* ignore */ }
    return true;
  }

  resume(id) {
    const task = this.tasks.get(String(id || ''));
    if (!task || task.status !== 'paused') return false;
    this._spawn(task);
    return true;
  }

  retry(id) {
    const task = this.tasks.get(String(id || ''));
    if (!task) return false;
    if (task.status === 'pending' || task.status === 'downloading' || task.status === 'completed') return false;
    this._spawn(task);
    return true;
  }

  cancel(id) {
    const task = this.tasks.get(String(id || ''));
    if (!task) return false;
    if (task.status === 'completed' || task.status === 'error' || task.status === 'cancelled') return false;
    task.canceled = true;
    task.paused = false;
    try { task.controller.abort(); } catch (e) { /* ignore */ }
    return true;
  }

  remove(id) {
    const key = String(id || '');
    const task = this.tasks.get(key);
    if (!task) return false;
    if (task.status === 'pending' || task.status === 'downloading') {
      task.canceled = true;
      try { task.controller.abort(); } catch (e) { /* ignore */ }
    }
    this.tasks.delete(key);
    this._emitUpdate();
    return true;
  }

  clearFinished() {
    for (const [id, task] of this.tasks) {
      if (task.status !== 'pending' && task.status !== 'downloading') this.tasks.delete(id);
    }
    this._emitUpdate();
    return this.list();
  }

  clearAll() {
    for (const task of this.tasks.values()) {
      if (task.status === 'pending' || task.status === 'downloading') {
        task.canceled = true;
        try { task.controller.abort(); } catch (e) { /* ignore */ }
      }
    }
    this.tasks.clear();
    this._emitUpdate();
    return this.list();
  }

  get(id) {
    return this.tasks.get(String(id || '')) || null;
  }
}

module.exports = { DownloadManager, sanitizeFilename };
