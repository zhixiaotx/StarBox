'use strict';

/**
 * 星匣工具箱 · 网页端下载管理器
 * 对同源插件包 / 组件包进行带进度的流式下载，完成后交给浏览器保存到本地下载目录。
 */
(function () {
  const SB = window.SB;
  const tasks = new Map();
  let seq = 0;

  function publicTask(t) {
    return {
      id: t.id, name: t.filename, url: t.url, dir: '浏览器下载目录', savePath: t.filename,
      received: t.received, total: t.total, speed: t.speed,
      percent: t.total > 0 ? Math.min(100, Math.round((t.received / t.total) * 1000) / 10) : (t.status === 'completed' ? 100 : 0),
      status: t.status, error: t.error || '', pluginName: t.sourceLabel || '网页端下载',
      createdAt: t.createdAt, finishedAt: t.finishedAt || 0
    };
  }

  function emit() {
    const list = [...tasks.values()].map(publicTask);
    if (typeof SB.onDownloadsChanged === 'function') {
      try { SB.onDownloadsChanged(list); } catch (e) { console.error(e); }
    }
  }

  function spawn(task) {
    task.canceled = false;
    task.paused = false;
    task.received = 0;
    task.total = task.knownTotal || 0;
    task.speed = 0;
    task.error = '';
    task.finishedAt = 0;
    task.status = 'pending';
    task.controller = new AbortController();
    emit();
    run(task).catch((err) => {
      if (task.canceled) return;
      fail(task, (err && err.message) || String(err));
    });
  }

  function fail(task, message) {
    task.status = 'error';
    task.error = message || '下载失败';
    task.speed = 0;
    task.finishedAt = Date.now();
    emit();
  }

  async function run(task) {
    try {
      const res = await fetch(task.url, { signal: task.controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(`服务器返回 HTTP ${res.status}`);
      const len = Number(res.headers.get('content-length') || 0);
      task.total = len || task.knownTotal || 0;
      task.status = 'downloading';
      emit();
      const chunks = [];
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        let lastEmit = 0;
        let lastBytes = 0;
        let lastTime = Date.now();
        for (;;) {
          if (task.canceled) break;
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          chunks.push(value);
          task.received += value.length;
          const now = Date.now();
          if (now - lastEmit > 180) {
            const dt = Math.max(1, now - lastTime) / 1000;
            const instant = (task.received - lastBytes) / dt;
            task.speed = task.speed ? task.speed * 0.6 + instant * 0.4 : instant;
            lastBytes = task.received;
            lastTime = now;
            lastEmit = now;
            emit();
          }
        }
        if (task.canceled) {
          try { await reader.cancel(); } catch (e) { /* ignore */ }
          finishCanceled(task);
          return;
        }
      } else {
        const buf = await res.arrayBuffer();
        chunks.push(new Uint8Array(buf));
        task.received = buf.byteLength;
        if (!task.total) task.total = task.received;
      }
      if (!task.total) task.total = task.received;
      const blob = new Blob(chunks, { type: task.mime || 'application/octet-stream' });
      triggerSave(blob, task.filename);
      task.status = 'completed';
      task.speed = 0;
      task.finishedAt = Date.now();
      emit();
      if (typeof task.opts.onComplete === 'function') {
        try { await task.opts.onComplete({ ...publicTask(task), filename: task.filename }); } catch (e) { /* ignore */ }
      }
    } catch (err) {
      if (task.canceled || (err && (err.name === 'AbortError'))) {
        finishCanceled(task);
        return;
      }
      fail(task, (err && err.message) || String(err));
    }
  }

  function finishCanceled(task) {
    task.status = task.paused ? 'paused' : 'cancelled';
    task.speed = 0;
    task.finishedAt = Date.now();
    emit();
  }

  function triggerSave(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  SB.downloads = {
    start(options) {
      const o = options || {};
      const id = `wdl_${Date.now().toString(36)}_${++seq}`;
      const task = {
        id, url: o.url, filename: o.filename || 'download', knownTotal: Number(o.size) || 0,
        sourceLabel: o.sourceLabel || '', mime: o.mime || '', opts: o,
        received: 0, total: Number(o.size) || 0, speed: 0, status: 'pending', error: '', createdAt: Date.now(),
        finishedAt: 0, canceled: false, paused: false, controller: new AbortController()
      };
      tasks.set(id, task);
      spawn(task);
      return id;
    },
    list() { return [...tasks.values()].map(publicTask); },
    get(id) { return tasks.get(id) || null; },
    pause(id) {
      const t = tasks.get(id); if (!t) return false;
      if (t.status !== 'downloading' && t.status !== 'pending') return false;
      t.paused = true; t.canceled = true;
      try { t.controller.abort(); } catch (e) { /* ignore */ }
      return true;
    },
    resume(id) { const t = tasks.get(id); if (!t || t.status !== 'paused') return false; spawn(t); return true; },
    retry(id) {
      const t = tasks.get(id); if (!t) return false;
      if (t.status === 'downloading' || t.status === 'pending' || t.status === 'completed') return false;
      spawn(t); return true;
    },
    cancel(id) {
      const t = tasks.get(id); if (!t) return false;
      if (t.status === 'completed' || t.status === 'error' || t.status === 'cancelled') return false;
      t.canceled = true; t.paused = false;
      try { t.controller.abort(); } catch (e) { /* ignore */ }
      return true;
    },
    remove(id) {
      const t = tasks.get(id); if (!t) return false;
      if (t.status === 'downloading' || t.status === 'pending') {
        t.canceled = true;
        try { t.controller.abort(); } catch (e) { /* ignore */ }
      }
      tasks.delete(id);
      emit();
      return true;
    },
    clearFinished() {
      for (const [id, t] of tasks) {
        if (t.status !== 'downloading' && t.status !== 'pending') tasks.delete(id);
      }
      emit();
      return this.list();
    },
    clearAll() {
      for (const t of tasks.values()) {
        if (t.status === 'downloading' || t.status === 'pending') {
          t.canceled = true;
          try { t.controller.abort(); } catch (e) { /* ignore */ }
        }
      }
      tasks.clear();
      emit();
      return [];
    }
  };
})();
