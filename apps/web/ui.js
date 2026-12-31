'use strict';

/**
 * 星匣工具箱 · 网页端公共层
 */
window.SB = window.SB || {};

(function () {
  const SB = window.SB;
  SB.core = window.StarBoxCore;
  SB.store = window.WebStore;
  SB.views = SB.views || {};

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  SB.$ = $;
  SB.$$ = $$;

  SB.esc = function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  SB.fmtBytes = (n) => SB.core.formatBytes(n);
  SB.fmtTime = (ts) => SB.core.formatDateTime(ts);
  SB.fmtAgo = (ts) => SB.core.timeAgo(ts);
  SB.fmtSpeed = (n) => (Number(n) > 0 ? `${SB.core.formatBytes(n)}/s` : '');

  SB.toast = function toast(message, type = 'info', ms) {
    const box = $('#toasts');
    if (!box) return;
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.textContent = message;
    box.appendChild(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity .25s';
      setTimeout(() => node.remove(), 260);
    }, ms || 3200);
  };

  SB.copyText = function copyText(text, okMsg) {
    if (!text) { SB.toast('没有可复制的内容', 'error'); return; }
    const done = () => SB.toast(okMsg || '已复制到剪贴板', 'success');
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy'); ta.remove();
        return ok;
      } catch (e) { return false; }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => { fallback() ? done() : SB.toast('复制失败，请手动选择复制', 'error'); });
    } else {
      fallback() ? done() : SB.toast('复制失败，请手动选择复制', 'error');
    }
  };

  SB.dialog = {
    open(opts) {
      const o = opts || {};
      const root = $('#modalRoot');
      const card = $('#modalCard');
      if (!root || !card) return;
      card.className = `modal ${o.size ? `modal-${o.size}` : ''}`;
      card.innerHTML = `
        <button class="modal-close" id="modalCloseBtn" title="关闭">✕</button>
        <div class="modal-head"><div class="modal-title-wrap"><div class="modal-title">${SB.esc(o.title || '')}</div>${o.subtitle ? `<div class="modal-sub">${SB.esc(o.subtitle)}</div>` : ''}</div></div>
        <div class="modal-body" id="modalBody">${o.html || ''}</div>
        <div class="modal-foot" id="modalFoot"></div>`;
      const close = () => SB.dialog.close();
      const foot = $('#modalFoot', card);
      (o.actions || []).forEach((a) => {
        const btn = document.createElement('button');
        btn.className = `btn ${a.cls || 'ghost'}`;
        btn.textContent = a.label;
        btn.addEventListener('click', async () => {
          try {
            const ret = a.onClick ? await a.onClick(close, card) : undefined;
            if (ret === false) return;
            if (a.close !== false) close();
          } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
        });
        foot.appendChild(btn);
      });
      root.hidden = false;
      $('#modalCloseBtn', card).addEventListener('click', close);
      root.onclick = (ev) => { if (ev.target === root) close(); };
      if (typeof o.onMount === 'function') o.onMount(card, close);
    },
    close() {
      const root = $('#modalRoot');
      if (root) root.hidden = true;
      const card = $('#modalCard');
      if (card) card.innerHTML = '';
    }
  };

  SB.confirm = function confirmDialog(message, opts) {
    const o = opts || {};
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop confirm-backdrop';
      wrap.innerHTML = `
        <div class="modal confirm-card" role="alertdialog" aria-modal="true">
          <div class="modal-head"><div class="modal-title-wrap"><div class="modal-title">${SB.esc(o.title || '确认操作')}</div></div></div>
          <p class="modal-desc">${SB.esc(message)}</p>
          <div class="modal-foot">
            <button class="btn ghost" data-confirm="no">取消</button>
            <button class="btn ${o.danger ? 'danger' : 'primary'}" data-confirm="yes">${SB.esc(o.okText || '确定')}</button>
          </div>
        </div>`;
      const finish = (val) => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(val); };
      const onKey = (ev) => { if (ev.key === 'Escape') finish(false); };
      wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap) finish(false);
        const btn = ev.target.closest('[data-confirm]');
        if (btn) finish(btn.dataset.confirm === 'yes');
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(wrap);
      const yes = wrap.querySelector('[data-confirm="yes"]');
      if (yes) yes.focus();
    });
  };

  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    const root = $('#modalRoot');
    if (root && !root.hidden) SB.dialog.close();
  });

  SB.saveText = function saveText(defaultName, content, opts) {
    try {
      const o = opts || {};
      const mime = o.mime || (defaultName.endsWith('.json') ? 'application/json;charset=utf-8' : defaultName.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8');
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      SB.toast(`已开始下载：${defaultName}`, 'success');
      return defaultName;
    } catch (e) {
      SB.toast('保存失败：' + ((e && e.message) || e), 'error');
      return '';
    }
  };

  SB.openText = function openText(opts) {
    const o = opts || {};
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      const exts = (o.extensions || ['json', 'csv', 'txt']).map((x) => `.${x}`).join(',');
      input.accept = exts;
      input.style.display = 'none';
      document.body.appendChild(input);
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) { input.remove(); resolve(null); return; }
        const reader = new FileReader();
        reader.onload = () => { input.remove(); resolve({ name: file.name, content: String(reader.result || '') }); };
        reader.onerror = () => { input.remove(); SB.toast('读取文件失败', 'error'); resolve(null); };
        reader.readAsText(file, 'utf-8');
      });
      input.addEventListener('cancel', () => { input.remove(); resolve(null); });
      input.click();
    });
  };

  SB.field = (root, sel) => {
    const el = root.querySelector(sel);
    return el ? String(el.value == null ? '' : el.value).trim() : '';
  };

  SB.pluginIconHtml = function pluginIconHtml(p, cls) {
    const initial = (String((p && p.name) || '?').trim()[0] || '★').toUpperCase();
    const img = p && p.iconUrl ? `<img src="${SB.esc(p.iconUrl)}" alt="" draggable="false">` : '';
    return `<div class="plugin-icon ${cls || ''}" data-initial="${SB.esc(initial)}">${img || SB.esc(initial)}</div>`;
  };

  SB.attachImgFallback = function attachImgFallback(root) {
    root.querySelectorAll('img').forEach((img) => {
      img.addEventListener('error', () => {
        const holder = img.closest('.plugin-icon, .avatar');
        if (holder) { img.remove(); holder.textContent = holder.dataset.initial || '★'; }
      });
    });
  };

  SB.emptyHtml = function emptyHtml(icon, title, desc, actionHtml) {
    return `<div class="empty"><div class="empty-ico">${SB.esc(icon || '✦')}</div><div class="empty-title">${SB.esc(title || '暂无内容')}</div><div class="empty-desc">${SB.esc(desc || '')}</div>${actionHtml || ''}</div>`;
  };

  SB.tabHtml = function tabHtml(tabs, activeId) {
    return tabs.map((t) => `<button class="tab-btn ${t.id === activeId ? 'active' : ''}" data-tab="${SB.esc(t.id)}">${t.icon ? `<span>${SB.esc(t.icon)}</span>` : ''}${SB.esc(t.label)}${t.count !== undefined ? ` <em>${SB.esc(t.count)}</em>` : ''}</button>`).join('');
  };

  SB.statusBadge = function statusBadge(status) {
    const map = {
      pending: ['等待中', ''], downloading: ['下载中', 'accent'], paused: ['已暂停', 'warn'],
      completed: ['已完成', 'success'], cancelled: ['已取消', ''], error: ['失败', 'danger']
    };
    const item = map[status] || [status, ''];
    return `<span class="badge ${item[1]}">${SB.esc(item[0])}</span>`;
  };

  SB.state = {
    view: 'home', mode: 'keeper', settings: { mode: 'keeper' },
    plugins: [], categories: [], components: [],
    installedPlugins: [], downloadedComponents: [],
    downloads: [],
    accounts: [], groups: [], platforms: [], fieldTemplates: [], suggestedFields: [],
    profile: null, announcements: [], requests: [], feedback: [], chat: [], apps: [],
    busy: new Set(), busyComponents: new Set(), componentProgress: {},
    selectedAccountId: '', accountQuery: '', accountGroup: 'all', accountBatchMode: false, batchSelected: new Set(), accountTab: 'guide',
    marketTab: 'market', marketQuery: '', marketCategory: 'all', installedQuery: '',
    tool: 'json', noticeTab: 'announcements', profileTab: 'member',
    diagnostics: null, logsData: null, updateInfo: null, info: null
  };
})();
