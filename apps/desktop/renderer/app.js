'use strict';

(() => {
  const api = window.starbox;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const VIEW_META = {
    home: { title: '首页', subtitle: '欢迎使用星匣工具箱' },
    market: { title: '插件中心', subtitle: '精选工具插件，一键安装到本地' },
    components: { title: '组件中心', subtitle: 'FFmpeg、yt-dlp 等运行组件已下载到本地，安装后插件即可直接调用' },
    installed: { title: '已安装', subtitle: '管理已安装的插件与运行状态' },
    tools: { title: '本地工具', subtitle: '常用开发与文本处理工具，全部离线可用' },
    downloads: { title: '下载任务', subtitle: '插件发起的下载任务统一在这里管理' },
    settings: { title: '设置', subtitle: '下载目录、数据位置与关于' }
  };

  const state = {
    view: 'home',
    info: null,
    plugins: [],
    categories: [],
    components: [],
    componentProgress: {},
    busyComponents: new Set(),
    downloads: [],
    settings: { downloadDir: '', effectiveDownloadDir: '' },
    query: '',
    category: 'all',
    selectedId: '',
    busy: new Set(),
    tool: 'json',
    toolsBuilt: false
  };

  const TOOLS = [
    { id: 'json', name: 'JSON 格式化', icon: '{ }', desc: '格式化 / 压缩 / 校验 JSON' },
    { id: 'base64', name: 'Base64 编解码', icon: 'B64', desc: '支持中文的 Base64 转换' },
    { id: 'url', name: 'URL 编解码', icon: '%', desc: 'URL 组件编码与解码' },
    { id: 'time', name: '时间戳转换', icon: '⏱', desc: '秒 / 毫秒与日期时间互转' },
    { id: 'hash', name: '哈希计算', icon: '#', desc: 'SHA-256 / SHA-1 / SHA-512' },
    { id: 'text', name: '文本统计', icon: '文', desc: '字数、行数、字节与阅读时长' },
    { id: 'regex', name: '正则测试', icon: '.*', desc: '实时匹配与结果高亮列表' }
  ];

  // ---------------------------------------------------------------- 基础工具

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtBytes(n) {
    const num = Number(n) || 0;
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`;
    return `${(num / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  function fmtSpeed(n) {
    const num = Number(n) || 0;
    if (num <= 0) return '';
    return `${fmtBytes(num)}/s`;
  }

  function fmtTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function toast(message, type = 'info') {
    const box = $('#toasts');
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.textContent = message;
    box.appendChild(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity .25s';
      setTimeout(() => node.remove(), 260);
    }, 3200);
  }

  function attachImgFallback(root) {
    $$('img', root).forEach((img) => {
      img.addEventListener('error', () => {
        const holder = img.closest('.plugin-icon');
        if (holder) {
          img.remove();
          holder.textContent = holder.dataset.initial || '★';
        }
      });
    });
  }

  function iconHtml(plugin, cls = '') {
    const initial = (String(plugin.name || '?').trim()[0] || '★').toUpperCase();
    const img = plugin.iconUrl ? `<img src="${esc(plugin.iconUrl)}" alt="" draggable="false">` : '';
    return `<div class="plugin-icon ${cls}" data-initial="${esc(initial)}">${img || esc(initial)}</div>`;
  }

  function installedById(id) {
    return state.plugins.find((p) => p.id === id) || null;
  }

  function statusBadge(p) {
    if (!p.installed) return '';
    return p.running
      ? '<span class="badge success">运行中</span>'
      : '<span class="badge accent">已安装</span>';
  }

  // ---------------------------------------------------------------- 视图切换

  function switchView(view) {
    if (!VIEW_META[view]) return;
    state.view = view;
    $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
    $$('.view').forEach((sec) => { sec.hidden = sec.dataset.view !== view; });
    $('#pageTitle').textContent = VIEW_META[view].title;
    $('#pageSubtitle').textContent = VIEW_META[view].subtitle;
    $('#content').scrollTop = 0;
    if (view === 'home') renderHome();
    if (view === 'market') renderMarket();
    if (view === 'components') renderComponents();
    if (view === 'installed') renderInstalled();
    if (view === 'tools') renderTools();
    if (view === 'downloads') renderDownloads();
    if (view === 'settings') renderSettings();
  }

  // ---------------------------------------------------------------- 首页

  function renderHome() {
    const installed = state.plugins.filter((p) => p.installed);
    const running = installed.filter((p) => p.running);
    const activeDl = state.downloads.filter((t) => t.status === 'downloading' || t.status === 'pending');
    $('#statGrid').innerHTML = `
      <div class="stat-card"><div class="stat-label">可用插件</div><div class="stat-value">${state.plugins.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">已安装</div><div class="stat-value">${installed.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">运行中</div><div class="stat-value">${running.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">进行中的下载</div><div class="stat-value">${activeDl.length}<small>个</small></div></div>
    `;

    const picked = state.plugins
      .filter((p) => p.featured || p.id === 'com.mysph.sphdl')
      .sort((a, b) => (b.id === 'com.mysph.sphdl' ? 1 : 0) - (a.id === 'com.mysph.sphdl' ? 1 : 0) || (b.sortWeight - a.sortWeight));
    const pickedIds = new Set(picked.map((p) => p.id));
    const fillers = state.plugins
      .filter((p) => !pickedIds.has(p.id))
      .sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    const featured = picked.concat(fillers).slice(0, 8);
    const grid = $('#featuredGrid');
    grid.innerHTML = featured.map(pluginCardHtml).join('');
    attachImgFallback(grid);
    bindPluginCards(grid);

    const quick = $('#quickTools');
    quick.innerHTML = TOOLS.slice(0, 4).map((t) => `
      <button class="quick-tool" data-open-tool="${esc(t.id)}">
        <span class="quick-tool-ico">${esc(t.icon)}</span>
        <span>
          <div class="quick-tool-name">${esc(t.name)}</div>
          <div class="quick-tool-desc">${esc(t.desc)}</div>
        </span>
      </button>
    `).join('');
    $$('[data-open-tool]', quick).forEach((btn) => btn.addEventListener('click', () => {
      state.tool = btn.dataset.openTool;
      switchView('tools');
    }));
  }

  // ---------------------------------------------------------------- 插件中心

  function allCategories() {
    return state.categories.length ? state.categories : [];
  }

  function renderCategoryChips() {
    const cats = allCategories();
    const items = [{ id: 'all', name: '全部' }, { id: 'installed', name: '已安装' }, ...cats];
    $('#categoryChips').innerHTML = items.map((c) => `
      <button class="chip ${state.category === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">
        ${esc(c.name)}${c.count ? ` <span style="opacity:.55">${c.count}</span>` : ''}
      </button>
    `).join('');
    $$('#categoryChips .chip').forEach((chip) => chip.addEventListener('click', () => {
      state.category = chip.dataset.cat;
      renderMarket();
    }));
  }

  function filteredPlugins() {
    const q = state.query.trim().toLowerCase();
    return state.plugins.filter((p) => {
      if (state.category === 'installed') { if (!p.installed) return false; }
      else if (state.category !== 'all' && p.category !== state.category) return false;
      if (!q) return true;
      const hay = `${p.name || ''} ${p.id || ''} ${p.description || ''} ${p.author || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
  }

  function pluginCardHtml(p) {
    const busy = state.busy.has(p.id);
    let action = '';
    if (p.installed) {
      if (p.running) action += `<button class="btn sm ghost" data-action="close" data-id="${esc(p.id)}">停止</button>`;
      action += `<button class="btn sm primary" data-action="open" data-id="${esc(p.id)}">${busy ? '<span class="spinner"></span>' : '打开'}</button>`;
    } else {
      action += `<button class="btn sm primary" data-action="install" data-id="${esc(p.id)}" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>安装中' : '安装'}</button>`;
    }
    return `
      <article class="plugin-card" data-card-id="${esc(p.id)}">
        <div class="plugin-top">
          ${iconHtml(p)}
          <div style="min-width:0;flex:1">
            <div class="plugin-name">${esc(p.name)}</div>
            <div class="plugin-author">v${esc(p.version)} · ${esc(p.author || '星匣工作室')}</div>
          </div>
        </div>
        <div class="plugin-desc">${esc(p.description || '暂无描述')}</div>
        <div class="plugin-foot">
          <span style="display:flex;gap:6px;align-items:center">
            <span class="badge">${esc(p.categoryName || '工具')}</span>
            ${statusBadge(p)}
          </span>
          <span style="display:flex;gap:6px">${action}</span>
        </div>
      </article>
    `;
  }

  function bindPluginCards(root) {
    $$('.plugin-card', root).forEach((card) => {
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-action]')) return;
        openModal(card.dataset.cardId);
      });
    });
    $$('[data-action]', root).forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        try {
          if (action === 'install') await installPlugin(id);
          if (action === 'open') await openPlugin(id);
          if (action === 'close') await closePlugin(id);
        } catch (err) {
          toast(err.message || String(err), 'error');
        }
      });
    });
  }

  function renderMarket() {
    renderCategoryChips();
    const list = filteredPlugins();
    $('#marketMeta').textContent = `共 ${list.length} 个插件${state.query ? `，关键词「${state.query}」` : ''}${state.category !== 'all' ? `，分类：${state.category === 'installed' ? '已安装' : (allCategories().find((c) => c.id === state.category) || {}).name || state.category}` : ''}`;
    const grid = $('#marketGrid');
    grid.innerHTML = list.map(pluginCardHtml).join('');
    attachImgFallback(grid);
    bindPluginCards(grid);
    $('#marketEmpty').hidden = list.length > 0;
  }

  // ---------------------------------------------------------------- 已安装

  function renderInstalled() {
    const list = state.plugins.filter((p) => p.installed);
    const box = $('#installedList');
    $('#installedEmpty').hidden = list.length > 0;
    box.innerHTML = list.map((p) => {
      const busy = state.busy.has(p.id);
      return `
        <div class="list-row" data-card-id="${esc(p.id)}">
          ${iconHtml(p)}
          <div class="list-info">
            <div class="list-title">${esc(p.name)} <span style="font-weight:400;color:var(--faint);font-size:12px">v${esc(p.installedVersion || p.version)}</span></div>
            <div class="list-sub">${esc(p.id)} · ${esc(p.categoryName || '')} · 安装于 ${fmtTime(p.installedAt)}</div>
          </div>
          <div class="list-actions">
            ${p.running
              ? `<button class="btn sm ghost" data-action="close" data-id="${esc(p.id)}">停止</button>`
              : ''}
            <button class="btn sm primary" data-action="open" data-id="${esc(p.id)}" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>' : '打开'}</button>
            <button class="btn sm ghost" data-action="detail" data-id="${esc(p.id)}">详情</button>
            <button class="btn sm ghost" data-action="reveal" data-id="${esc(p.id)}">目录</button>
            <button class="btn sm danger" data-action="uninstall" data-id="${esc(p.id)}">卸载</button>
          </div>
        </div>
      `;
    }).join('');
    attachImgFallback(box);
    $$('[data-action]', box).forEach((btn) => btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      try {
        if (action === 'open') await openPlugin(id);
        if (action === 'close') await closePlugin(id);
        if (action === 'detail') openModal(id);
        if (action === 'reveal') await api.reveal(id);
        if (action === 'uninstall') await uninstallPlugin(id);
      } catch (err) {
        toast(err.message || String(err), 'error');
      }
    }));
  }

  // ---------------------------------------------------------------- 插件操作

  async function reloadCatalog() {
    const data = await api.catalog();
    state.plugins = data.plugins || [];
    state.categories = data.categories || [];
    updateCounters();
  }

  function updateCounters() {
    $('#installedCount').textContent = String(state.plugins.filter((p) => p.installed).length);
    const compCount = $('#componentCount');
    if (compCount) compCount.textContent = String(state.components.filter((c) => c.installed).length);
    const active = state.downloads.filter((t) => t.status === 'downloading' || t.status === 'pending').length;
    $('#downloadCount').textContent = String(active || state.downloads.length);
  }

  async function refreshCurrent() {
    updateCounters();
    if (state.view === 'home') renderHome();
    if (state.view === 'market') renderMarket();
    if (state.view === 'components') renderComponents();
    if (state.view === 'installed') renderInstalled();
    if (state.view === 'downloads') renderDownloads();
    if (state.view === 'settings') renderSettings();
    if (state.selectedId) fillModal(state.selectedId);
  }

  async function installPlugin(id) {
    if (state.busy.has(id)) return;
    state.busy.add(id);
    await refreshCurrent();
    try {
      await api.install(id);
      await reloadCatalog();
      toast('安装完成，可以在「已安装」中打开', 'success');
    } finally {
      state.busy.delete(id);
      await refreshCurrent();
    }
  }

  async function uninstallPlugin(id) {
    const p = installedById(id);
    if (!window.confirm(`确定要卸载「${p ? p.name : id}」吗？插件数据目录也会一并删除。`)) return;
    await api.uninstall(id);
    await reloadCatalog();
    toast('已卸载', 'success');
    await refreshCurrent();
  }

  async function openPlugin(id) {
    if (state.busy.has(id)) return;
    state.busy.add(id);
    await refreshCurrent();
    try {
      await api.open(id);
      await reloadCatalog();
      toast('插件已启动', 'success');
    } finally {
      state.busy.delete(id);
      await refreshCurrent();
    }
  }

  async function closePlugin(id) {
    await api.close(id);
    await reloadCatalog();
    toast('插件已停止', 'success');
    await refreshCurrent();
  }

  async function installFromFile() {
    const rec = await api.installFile();
    if (!rec) return;
    await reloadCatalog();
    toast(`已安装「${rec.manifest ? rec.manifest.name : rec.id}」`, 'success');
    await refreshCurrent();
  }

  // ---------------------------------------------------------------- 详情弹窗

  function openModal(id) {
    state.selectedId = id;
    $('#modalBackdrop').hidden = false;
    fillModal(id);
  }

  function closeModal() {
    state.selectedId = '';
    $('#modalBackdrop').hidden = true;
  }

  function fillModal(id) {
    const p = installedById(id);
    if (!p) { closeModal(); return; }
    const modalIcon = $('#modalIcon');
    const initial = (String(p.name || '?').trim()[0] || '★').toUpperCase();
    modalIcon.dataset.initial = initial;
    modalIcon.innerHTML = p.iconUrl ? `<img src="${esc(p.iconUrl)}" alt="" draggable="false">` : esc(initial);
    attachImgFallback(modalIcon);
    $('#modalName').textContent = p.name;
    $('#modalSub').textContent = `v${p.installedVersion || p.version} · ${p.author || '星匣工作室'} · ${p.id}`;
    $('#modalBadges').innerHTML = `
      <span class="badge">${esc(p.categoryName || '工具')}</span>
      ${p.featured ? '<span class="badge warn">精选</span>' : ''}
      ${p.installed ? '<span class="badge accent">已安装</span>' : '<span class="badge">未安装</span>'}
      ${p.running ? '<span class="badge success">运行中</span>' : ''}
      <span class="badge">${p.standalone ? '独立窗口' : '网页增强'}</span>
    `;
    $('#modalDesc').textContent = p.description || '暂无描述';
    const rows = [
      ['插件 ID', p.id],
      ['版本', p.installedVersion || p.version],
      ['作者', p.author || '星匣工作室'],
      ['分类', p.categoryName || '工具'],
      ['大小', p.size ? fmtBytes(p.size) : '—'],
      ['插件包', p.package || '本地文件'],
      ['SHA-256', p.sha256 ? p.sha256.slice(0, 16) + '…' : '—'],
      ['权限', (p.permissions || []).length ? p.permissions.join('、') : '无特殊权限'],
      ['安装位置', p.localOnly ? '本地安装' : (p.installed ? '用户数据目录/plugins' : '未安装')]
    ];
    $('#modalInfo').innerHTML = rows.map(([k, v]) => `<div class="kv-row"><div class="kv-key">${esc(k)}</div><div class="kv-val">${esc(v)}</div></div>`).join('');

    const logsEl = $('#modalLogs');
    logsEl.hidden = true;
    logsEl.textContent = '';

    const foot = $('#modalFoot');
    let html = '';
    if (p.installed) {
      if (!p.localOnly) html += `<button class="btn ghost" data-modal-act="logs">查看运行日志</button>`;
      if (p.running) html += '<button class="btn ghost" data-modal-act="close">停止插件</button>';
      html += '<button class="btn primary" data-modal-act="open">打开插件</button>';
      html += '<button class="btn ghost" data-modal-act="reveal">打开目录</button>';
      html += '<button class="btn danger" data-modal-act="uninstall">卸载</button>';
    } else {
      html += `<button class="btn primary" data-modal-act="install" ${state.busy.has(p.id) ? 'disabled' : ''}>${state.busy.has(p.id) ? '<span class="spinner"></span>安装中' : '安装到本地'}</button>`;
    }
    foot.innerHTML = html;
    $$('[data-modal-act]', foot).forEach((btn) => btn.addEventListener('click', async () => {
      const act = btn.dataset.modalAct;
      try {
        if (act === 'install') { await installPlugin(p.id); closeModal(); }
        if (act === 'open') { await openPlugin(p.id); }
        if (act === 'close') { await closePlugin(p.id); }
        if (act === 'uninstall') { await uninstallPlugin(p.id); closeModal(); }
        if (act === 'reveal') { await api.reveal(p.id); }
        if (act === 'logs') {
          const lines = await api.logs(p.id);
          logsEl.hidden = false;
          logsEl.textContent = lines && lines.length ? lines.join('\n') : '暂无日志输出';
        }
      } catch (err) {
        toast(err.message || String(err), 'error');
      }
    }));
  }

  // ---------------------------------------------------------------- 组件中心

  function componentIconText(c) {
    const map = { ffmpeg: 'FF', 'yt-dlp': 'YT', quickjs: 'JS', librempeg: '解', 'sandboxie-plus': '沙' };
    if (map[c.id]) return map[c.id];
    return String(c.name || c.id || '?').trim().slice(0, 2).toUpperCase();
  }

  function renderComponents() {
    const list = state.components || [];
    const installed = list.filter((c) => c.installed);
    const outdated = list.filter((c) => c.status === 'outdated');
    const totalSize = list.reduce((sum, c) => sum + (Number(c.size) || 0), 0);
    $('#componentStats').innerHTML = `
      <div class="stat-card"><div class="stat-label">本地组件</div><div class="stat-value">${list.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">已安装</div><div class="stat-value">${installed.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">可更新</div><div class="stat-value">${outdated.length}<small>个</small></div></div>
      <div class="stat-card"><div class="stat-label">组件包体积</div><div class="stat-value">${esc(fmtBytes(totalSize))}</div></div>
    `;
    $('#componentMeta').textContent = `共 ${list.length} 个组件，已安装 ${installed.length} 个；组件已随软件下载到本地，安装后与插件共享同一组件目录，无需重启即可被插件识别`;
    const box = $('#componentList');
    $('#componentEmpty').hidden = list.length > 0;
    box.innerHTML = list.map((c) => {
      const busy = state.busyComponents.has(c.id);
      const prog = state.componentProgress[c.id] || {};
      const percent = typeof prog.percent === 'number' ? Math.max(0, Math.min(100, prog.percent)) : 0;
      const showProgress = busy && (prog.message || percent > 0);
      let actions = '';
      if (c.installed) {
        if (c.status === 'outdated' && c.localAvailable) {
          actions += `<button class="btn sm primary" data-comp-act="install" data-id="${esc(c.id)}" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>更新中' : `更新到 v${esc(c.latestVersion)}`}</button>`;
        }
        actions += `<button class="btn sm ghost" data-comp-act="reveal" data-id="${esc(c.id)}">打开所在位置</button>`;
        actions += `<button class="btn sm danger" data-comp-act="uninstall" data-id="${esc(c.id)}">卸载</button>`;
      } else {
        actions += `<button class="btn sm primary" data-comp-act="install" data-id="${esc(c.id)}" ${(busy || !c.localAvailable) ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>安装中' : (c.localAvailable ? '安装到本地' : '本地包缺失')}</button>`;
      }
      let badge = '';
      if (c.installed) {
        badge = c.status === 'outdated'
          ? `<span class="badge warn">可更新 v${esc(c.latestVersion)}</span>`
          : `<span class="badge success">已安装 v${esc(c.installedVersion)}</span><span class="badge accent">插件可调用</span>`;
      } else if (c.localAvailable) {
        badge = `<span class="badge accent">本地包就绪 v${esc(c.latestVersion)}</span>`;
      } else {
        badge = '<span class="badge">本地包缺失</span>';
      }
      return `
        <article class="component-card" data-comp-id="${esc(c.id)}">
          <div class="component-main">
            <div class="comp-icon">${esc(componentIconText(c))}</div>
            <div class="comp-body">
              <div class="comp-title-row">
                <span class="comp-name">${esc(c.name)}</span>
                <span class="comp-id">${esc(c.id)}</span>
                ${badge}
              </div>
              <div class="comp-desc">${esc(c.description || '暂无描述')}</div>
              ${c.usedBy ? `<div class="comp-used"><b>适用插件：</b>${esc(c.usedBy)}</div>` : ''}
              ${c.installed ? `<div class="comp-used" style="color:var(--faint);word-break:break-all">安装位置：${esc(c.installedPath || '')}</div>` : ''}
              <div class="comp-progress-wrap" data-comp-progress-wrap="${esc(c.id)}" ${showProgress ? '' : 'hidden'}>
                <div class="comp-progress-bar"><div class="comp-progress-fill" data-comp-bar="${esc(c.id)}" style="width:${percent}%"></div></div>
                <div class="comp-progress-text">
                  <span data-comp-msg="${esc(c.id)}">${esc(prog.message || '准备安装…')}</span>
                  <span data-comp-pct="${esc(c.id)}">${Math.round(percent)}%</span>
                </div>
              </div>
            </div>
            <div class="comp-side">
              <div class="comp-size">${esc(fmtBytes(c.size))}</div>
              <div class="comp-actions">${actions}</div>
            </div>
          </div>
        </article>
      `;
    }).join('');

    $$('[data-comp-act]', box).forEach((btn) => btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const act = btn.dataset.compAct;
      try {
        if (act === 'install') await installComponent(id);
        if (act === 'uninstall') await uninstallComponent(id);
        if (act === 'reveal') await api.revealComponent(id);
      } catch (err) {
        toast(err.message || String(err), 'error');
      }
    }));
  }

  function updateComponentProgress(payload) {
    if (!payload || !payload.id) return;
    state.componentProgress[payload.id] = {
      percent: typeof payload.percent === 'number' ? payload.percent : 0,
      message: payload.message || '',
      received: payload.received || 0,
      total: payload.total || 0
    };
    if (state.view !== 'components') return;
    const wrap = document.querySelector(`[data-comp-progress-wrap="${payload.id}"]`);
    if (!wrap) return;
    wrap.hidden = false;
    const bar = document.querySelector(`[data-comp-bar="${payload.id}"]`);
    const msg = document.querySelector(`[data-comp-msg="${payload.id}"]`);
    const pct = document.querySelector(`[data-comp-pct="${payload.id}"]`);
    const percent = Math.max(0, Math.min(100, state.componentProgress[payload.id].percent));
    if (bar) bar.style.width = `${percent}%`;
    if (msg) msg.textContent = payload.message || '正在安装…';
    if (pct) pct.textContent = `${Math.round(percent)}%`;
  }

  async function installComponent(id) {
    if (state.busyComponents.has(id)) return;
    state.busyComponents.add(id);
    state.componentProgress[id] = { percent: 0, message: '准备安装…' };
    renderComponents();
    try {
      await api.installComponent(id);
      state.components = await api.components();
      const comp = state.components.find((c) => c.id === id);
      toast(`组件「${comp ? comp.name : id}」已安装，相关插件可直接使用`, 'success');
    } catch (err) {
      toast(`安装失败：${err.message || err}`, 'error');
    } finally {
      state.busyComponents.delete(id);
      delete state.componentProgress[id];
      updateCounters();
      if (state.view === 'components') renderComponents();
    }
  }

  async function uninstallComponent(id) {
    const comp = state.components.find((c) => c.id === id);
    if (!window.confirm(`确定要卸载组件「${comp ? comp.name : id}」吗？依赖该组件的插件功能将不可用。`)) return;
    await api.uninstallComponent(id);
    state.components = await api.components();
    toast('组件已卸载', 'success');
    updateCounters();
    if (state.view === 'components') renderComponents();
  }

  // ---------------------------------------------------------------- 下载任务

  function downloadStatusText(t) {
    if (t.status === 'pending') return '等待中';
    if (t.status === 'downloading') return '下载中';
    if (t.status === 'completed') return '已完成';
    if (t.status === 'cancelled') return '已取消';
    if (t.status === 'error') return '失败';
    return t.status;
  }

  function renderDownloads() {
    const list = state.downloads;
    const box = $('#downloadList');
    $('#downloadEmpty').hidden = list.length > 0;
    const active = list.filter((t) => t.status === 'downloading' || t.status === 'pending').length;
    $('#downloadMeta').textContent = list.length ? `共 ${list.length} 个任务，其中 ${active} 个进行中` : '';
    box.innerHTML = list.slice().reverse().map((t) => {
      const percent = t.status === 'completed' ? 100 : (t.percent || 0);
      const barClass = t.status === 'error' ? 'error' : (t.status === 'cancelled' ? 'cancelled' : '');
      let actions = '';
      if (t.status === 'downloading' || t.status === 'pending') {
        actions += `<button class="btn sm ghost" data-dl="cancel" data-id="${esc(t.id)}">取消</button>`;
      }
      if (t.status === 'completed') {
        actions += `<button class="btn sm primary" data-dl="open" data-id="${esc(t.id)}">打开文件</button>`;
        actions += `<button class="btn sm ghost" data-dl="reveal" data-id="${esc(t.id)}">所在位置</button>`;
      }
      return `
        <div class="list-row dl-row">
          <div class="dl-top">
            <div class="list-info">
              <div class="list-title">${esc(t.name)}</div>
              <div class="list-sub">${esc(t.pluginName ? `${t.pluginName} · ` : '')}${downloadStatusText(t)}${t.savePath ? ` · ${esc(t.savePath)}` : ''}</div>
            </div>
            <div class="list-actions">${actions}</div>
          </div>
          <div class="dl-progress"><div class="dl-bar ${barClass}" style="width:${percent}%"></div></div>
          <div class="dl-meta">
            <span>${fmtBytes(t.received)}${t.total ? ` / ${fmtBytes(t.total)}` : ''}</span>
            ${t.speed ? `<span>${fmtSpeed(t.speed)}</span>` : ''}
            <span>${percent}%</span>
            ${t.error ? `<span class="err">${esc(t.error)}</span>` : ''}
            ${t.createdAt ? `<span>${fmtTime(t.createdAt)}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
    $$('[data-dl]', box).forEach((btn) => btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      try {
        if (btn.dataset.dl === 'cancel') await api.cancelDownload(id);
        if (btn.dataset.dl === 'open') await api.openDownload(id);
        if (btn.dataset.dl === 'reveal') await api.revealDownload(id);
      } catch (err) {
        toast(err.message || String(err), 'error');
      }
    }));
  }

  // ---------------------------------------------------------------- 本地工具

  function buildTools() {
    if (state.toolsBuilt) return;
    state.toolsBuilt = true;
    $('#toolTabs').innerHTML = TOOLS.map((t) => `<button class="chip ${state.tool === t.id ? 'active' : ''}" data-tool-tab="${esc(t.id)}">${esc(t.icon)} ${esc(t.name)}</button>`).join('');

    const panels = {
      json: `
        <div class="tool-panel" data-tool="json">
          <h3>JSON 格式化</h3>
          <p class="tool-tip">粘贴 JSON 文本，格式化、压缩或校验语法；数据只在本机处理，不会上传。</p>
          <div class="tool-row">
            <button class="btn primary sm" data-tool-act="json-format">格式化</button>
            <button class="btn ghost sm" data-tool-act="json-minify">压缩</button>
            <button class="btn ghost sm" data-tool-act="json-copy">复制结果</button>
            <button class="btn ghost sm" data-tool-act="json-clear">清空</button>
          </div>
          <textarea id="jsonInput" spellcheck="false" placeholder='{"brand":"星匣工具箱","plugins":282}'></textarea>
          <pre class="tool-output" id="jsonOutput">结果会显示在这里</pre>
        </div>`,
      base64: `
        <div class="tool-panel" data-tool="base64" hidden>
          <h3>Base64 编解码</h3>
          <p class="tool-tip">完整支持中文与 Emoji（UTF-8）。</p>
          <textarea id="b64Input" spellcheck="false" placeholder="输入要编码或解码的文本…"></textarea>
          <div class="tool-row" style="margin-top:12px">
            <button class="btn primary sm" data-tool-act="b64-encode">编码为 Base64</button>
            <button class="btn ghost sm" data-tool-act="b64-decode">解码 Base64</button>
            <button class="btn ghost sm" data-tool-act="b64-copy">复制结果</button>
          </div>
          <pre class="tool-output" id="b64Output">结果会显示在这里</pre>
        </div>`,
      url: `
        <div class="tool-panel" data-tool="url" hidden>
          <h3>URL 编解码</h3>
          <p class="tool-tip">对 URL 参数做 encodeURIComponent / decodeURIComponent。</p>
          <textarea id="urlInput" spellcheck="false" placeholder="https://example.com/?q=星匣 工具箱"></textarea>
          <div class="tool-row" style="margin-top:12px">
            <button class="btn primary sm" data-tool-act="url-encode">编码</button>
            <button class="btn ghost sm" data-tool-act="url-decode">解码</button>
            <button class="btn ghost sm" data-tool-act="url-copy">复制结果</button>
          </div>
          <pre class="tool-output" id="urlOutput">结果会显示在这里</pre>
        </div>`,
      time: `
        <div class="tool-panel" data-tool="time" hidden>
          <h3>时间戳转换</h3>
          <p class="tool-tip">自动识别 10 位（秒）与 13 位（毫秒）时间戳。</p>
          <div class="tool-row">
            <input class="sm-input" id="tsInput" type="number" placeholder="例如 1767225600" />
            <button class="btn primary sm" data-tool-act="ts-convert">转换</button>
            <button class="btn ghost sm" data-tool-act="ts-now">填入当前时间</button>
          </div>
          <pre class="tool-output" id="tsOutput">输入时间戳后点击转换，或选择日期时间反查时间戳</pre>
          <div class="tool-row" style="margin-top:16px">
            <input class="sm-input" id="dtInput" type="datetime-local" />
            <button class="btn ghost sm" data-tool-act="dt-convert">日期时间 → 时间戳</button>
          </div>
        </div>`,
      hash: `
        <div class="tool-panel" data-tool="hash" hidden>
          <h3>哈希计算</h3>
          <p class="tool-tip">通过浏览器内置 WebCrypto 计算，文本不会离开本机。</p>
          <div class="tool-row">
            <select id="hashAlgo" style="width:auto">
              <option value="SHA-256">SHA-256</option>
              <option value="SHA-1">SHA-1</option>
              <option value="SHA-512">SHA-512</option>
            </select>
            <button class="btn primary sm" data-tool-act="hash-calc">计算哈希</button>
            <button class="btn ghost sm" data-tool-act="hash-copy">复制结果</button>
          </div>
          <textarea id="hashInput" spellcheck="false" placeholder="输入要计算哈希的文本…"></textarea>
          <pre class="tool-output" id="hashOutput">结果会显示在这里</pre>
        </div>`,
      text: `
        <div class="tool-panel" data-tool="text" hidden>
          <h3>文本统计</h3>
          <p class="tool-tip">实时统计字数、词数、行数与 UTF-8 字节数。</p>
          <textarea id="textInput" spellcheck="false" placeholder="在这里输入或粘贴文本…"></textarea>
          <div class="tool-stats" id="textStats"></div>
        </div>`,
      regex: `
        <div class="tool-panel" data-tool="regex" hidden>
          <h3>正则测试</h3>
          <p class="tool-tip">输入正则表达式和测试文本，实时查看匹配结果与位置。</p>
          <div class="tool-row">
            <span class="search-ico" style="position:static">/</span>
            <input class="sm-input" id="regexPattern" type="text" value="\\d+" placeholder="正则表达式" />
            <span style="color:var(--faint)">/</span>
            <input class="sm-input" id="regexFlags" type="text" value="g" placeholder="g i m s u" style="max-width:110px" />
          </div>
          <textarea id="regexInput" spellcheck="false" placeholder="输入测试文本…">星匣工具箱 1.0.0 发布于 2026-12-31，共 282 个插件。</textarea>
          <pre class="tool-output" id="regexOutput">匹配结果会显示在这里</pre>
        </div>`
    };
    $('#toolPanels').innerHTML = TOOLS.map((t) => panels[t.id]).join('');

    $$('#toolTabs [data-tool-tab]').forEach((tab) => tab.addEventListener('click', () => {
      state.tool = tab.dataset.toolTab;
      renderTools();
    }));

    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-tool-act]');
      if (!btn) return;
      handleToolAction(btn.dataset.toolAct);
    });
    const textInput = $('#textInput');
    if (textInput) textInput.addEventListener('input', updateTextStats);
    const regexInputs = ['#regexPattern', '#regexFlags', '#regexInput'];
    regexInputs.forEach((sel) => $(sel).addEventListener('input', runRegex));
  }

  function renderTools() {
    buildTools();
    $$('#toolTabs [data-tool-tab]').forEach((tab) => tab.classList.toggle('active', tab.dataset.toolTab === state.tool));
    $$('.tool-panel').forEach((panel) => { panel.hidden = panel.dataset.tool !== state.tool; });
    if (state.tool === 'text') updateTextStats();
    if (state.tool === 'regex') runRegex();
  }

  function copyText(text) {
    if (!text) { toast('没有可复制的内容', 'error'); return; }
    navigator.clipboard.writeText(text).then(() => toast('已复制到剪贴板', 'success')).catch(() => toast('复制失败', 'error'));
  }

  function setOutput(sel, text, isError = false) {
    const el = $(sel);
    el.textContent = text;
    el.classList.toggle('error', isError);
    if (isError) el.classList.add('error'); else el.classList.remove('error');
  }

  function handleToolAction(act) {
    try {
      if (act === 'json-format' || act === 'json-minify') {
        const raw = $('#jsonInput').value.trim();
        if (!raw) { setOutput('#jsonOutput', '请先输入 JSON 文本', true); return; }
        const parsed = JSON.parse(raw);
        setOutput('#jsonOutput', act === 'json-format' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed));
      }
      if (act === 'json-copy') copyText($('#jsonOutput').textContent);
      if (act === 'json-clear') { $('#jsonInput').value = ''; setOutput('#jsonOutput', '结果会显示在这里'); }

      if (act === 'b64-encode') {
        const bytes = new TextEncoder().encode($('#b64Input').value);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        setOutput('#b64Output', btoa(bin));
      }
      if (act === 'b64-decode') {
        const raw = $('#b64Input').value.trim();
        const bin = atob(raw);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        setOutput('#b64Output', new TextDecoder('utf-8').decode(bytes));
      }
      if (act === 'b64-copy') copyText($('#b64Output').textContent);

      if (act === 'url-encode') setOutput('#urlOutput', encodeURIComponent($('#urlInput').value));
      if (act === 'url-decode') setOutput('#urlOutput', decodeURIComponent($('#urlInput').value.trim()));
      if (act === 'url-copy') copyText($('#urlOutput').textContent);

      if (act === 'ts-convert') {
        const raw = String($('#tsInput').value || '').trim();
        if (!raw) { setOutput('#tsOutput', '请输入时间戳', true); return; }
        const num = Number(raw);
        if (!Number.isFinite(num)) { setOutput('#tsOutput', '请输入数字时间戳', true); return; }
        const ms = Math.abs(num) < 1e12 ? num * 1000 : num;
        const d = new Date(ms);
        if (Number.isNaN(d.getTime())) { setOutput('#tsOutput', '时间戳超出范围', true); return; }
        setOutput('#tsOutput', `本地时间：${d.toLocaleString('zh-CN', { hour12: false })}\nISO 8601：${d.toISOString()}\nUTC 时间：${d.toUTCString()}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}`);
      }
      if (act === 'ts-now') {
        $('#tsInput').value = String(Math.floor(Date.now() / 1000));
        handleToolAction('ts-convert');
      }
      if (act === 'dt-convert') {
        const val = $('#dtInput').value;
        if (!val) { setOutput('#tsOutput', '请先选择日期时间', true); return; }
        const ms = new Date(val).getTime();
        setOutput('#tsOutput', `日期时间：${val.replace('T', ' ')}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}`);
      }

      if (act === 'hash-calc') {
        const algo = $('#hashAlgo').value;
        const data = new TextEncoder().encode($('#hashInput').value);
        crypto.subtle.digest(algo, data).then((buf) => {
          const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
          setOutput('#hashOutput', hex);
        }).catch((err) => setOutput('#hashOutput', '计算失败：' + err.message, true));
      }
      if (act === 'hash-copy') copyText($('#hashOutput').textContent);
    } catch (err) {
      const map = {
        'json-format': '#jsonOutput', 'json-minify': '#jsonOutput',
        'b64-decode': '#b64Output', 'url-decode': '#urlOutput'
      };
      if (map[act]) setOutput(map[act], '处理失败：' + (err.message || err), true);
      else toast('处理失败：' + (err.message || err), 'error');
    }
  }

  function updateTextStats() {
    const text = $('#textInput').value;
    const chars = [...text].length;
    const noSpace = [...text.replace(/\s+/g, '')].length;
    const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    const words = (text.match(/[A-Za-z0-9_'-]+/g) || []).length + cjk;
    const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
    const bytes = new TextEncoder().encode(text).length;
    const minutes = Math.max(0, Math.ceil((cjk + words * 0.5) / 300));
    $('#textStats').innerHTML = [
      ['字符数', chars], ['不含空白', noSpace], ['词数', words],
      ['行数', lines], ['UTF-8 字节', bytes], ['中文字符', cjk],
      ['预计阅读', minutes ? minutes + ' 分钟' : '<1 分钟']
    ].map(([label, value]) => `<div class="tool-stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');
  }

  function runRegex() {
    const pattern = $('#regexPattern').value;
    const flags = $('#regexFlags').value;
    const text = $('#regexInput').value;
    const out = $('#regexOutput');
    if (!pattern) { out.textContent = '请输入正则表达式'; out.classList.remove('error'); return; }
    try {
      const re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g');
      const matches = [...text.matchAll(re)].slice(0, 200);
      out.classList.remove('error');
      if (!matches.length) { out.textContent = '没有匹配到内容'; return; }
      out.textContent = `共匹配到 ${matches.length} 处：\n` + matches.map((m, i) => `${i + 1}. [${m.index}] ${JSON.stringify(m[0])}`).join('\n');
    } catch (err) {
      out.textContent = '正则表达式错误：' + err.message;
      out.classList.add('error');
    }
  }

  // ---------------------------------------------------------------- 设置

  function renderSettings() {
    $('#downloadDirInput').value = state.settings.downloadDir || '';
    $('#effectiveDirHint').textContent = `当前生效目录：${state.settings.effectiveDownloadDir || '—'}`;
    const info = state.info || {};
    $('#configInfo').innerHTML = [
      ['版本', `${info.name || '星匣工具箱'} v${info.version || ''}`],
      ['运行环境', `Electron ${info.electron || ''} · ${info.platform || ''}`],
      ['配置目录', info.userData || ''],
      ['插件目录', info.pluginsDir || ''],
      ['市场目录', info.assetPluginsDir || ''],
      ['本地组件包', info.componentsDir || ''],
      ['组件安装目录', info.toolsDir || ''],
      ['本地组件市场', info.componentMarketUrl || '']
    ].map(([k, v]) => `<div class="kv-row"><div class="kv-key">${esc(k)}</div><div class="kv-val">${esc(v)}</div></div>`).join('');
  }

  async function saveSettings() {
    const patch = { downloadDir: $('#downloadDirInput').value.trim() };
    state.settings = await api.setSettings(patch);
    state.info = Object.assign({}, state.info, { downloadDir: state.settings.effectiveDownloadDir });
    renderSettings();
    toast('设置已保存', 'success');
  }

  // ---------------------------------------------------------------- 全局事件绑定

  function bindGlobal() {
    $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
    $$('[data-goto]').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.goto)));

    $('#topInstallFile').addEventListener('click', () => installFromFile().catch((err) => toast(err.message || String(err), 'error')));
    $('#topOpenDir').addEventListener('click', () => api.openDownloadDir().catch((err) => toast(err.message || String(err), 'error')));
    $('#openDownloadDirBtn').addEventListener('click', () => api.openDownloadDir().catch((err) => toast(err.message || String(err), 'error')));
    $('#openDownloadDirBtn2').addEventListener('click', () => api.openDownloadDir().catch((err) => toast(err.message || String(err), 'error')));
    $('#clearDownloadsBtn').addEventListener('click', () => api.clearDownloads().then((list) => { state.downloads = list || []; renderDownloads(); updateCounters(); }));
    $('#pickDirBtn').addEventListener('click', async () => {
      const dir = await api.pickDir();
      if (dir) $('#downloadDirInput').value = dir;
    });
    $('#saveSettingsBtn').addEventListener('click', () => saveSettings().catch((err) => toast(err.message || String(err), 'error')));
    const compDirBtn = $('#openComponentsDirBtn');
    if (compDirBtn) compDirBtn.addEventListener('click', () => api.openComponentsDir().catch((err) => toast(err.message || String(err), 'error')));
    $('#openConfigDirBtn').addEventListener('click', () => api.openConfigDir().catch((err) => toast(err.message || String(err), 'error')));
    $('#installFileBtn2').addEventListener('click', () => installFromFile().catch((err) => toast(err.message || String(err), 'error')));

    let searchTimer = null;
    $('#marketSearch').addEventListener('input', (ev) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = ev.target.value;
        if (state.view === 'market') renderMarket();
      }, 120);
    });

    $('#modalClose').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', (ev) => { if (ev.target.id === 'modalBackdrop') closeModal(); });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal();
    });
  }

  // ---------------------------------------------------------------- 启动

  async function bootstrap() {
    bindGlobal();
    try {
      const [info, catalog, downloads, settings, components] = await Promise.all([
        api.info(), api.catalog(), api.downloads(), api.getSettings(), api.components()
      ]);
      state.info = info;
      state.plugins = catalog.plugins || [];
      state.categories = catalog.categories || [];
      state.downloads = downloads || [];
      state.settings = settings || state.settings;
      state.components = components || [];
    } catch (err) {
      toast('初始化失败：' + (err.message || err), 'error');
    }
    updateCounters();
    switchView('home');

    api.onPlugins((data) => {
      if (!data) return;
      state.plugins = data.plugins || [];
      state.categories = data.categories || state.categories;
      updateCounters();
      if (state.view === 'home') renderHome();
      if (state.view === 'market') renderMarket();
      if (state.view === 'installed') renderInstalled();
      if (state.selectedId) fillModal(state.selectedId);
    });
    api.onDownloads((list) => {
      state.downloads = list || [];
      updateCounters();
      if (state.view === 'downloads') renderDownloads();
      if (state.view === 'home') renderHome();
    });
    api.onComponents((list) => {
      state.components = list || [];
      updateCounters();
      if (state.view === 'components') renderComponents();
    });
    api.onComponentProgress((payload) => updateComponentProgress(payload));
  }

  bootstrap();
})();
