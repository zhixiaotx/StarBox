'use strict';

/**
 * 星匣工具箱 · 插件中心 / 组件中心 / 应用中心
 */
(function () {
  const SB = window.SB;
  const { $, $$, esc } = SB;
  const api = SB.api;

  let marketBound = false;
  let componentsBound = false;
  let appsBound = false;

  function state() { return SB.state; }

  // ---------------------------------------------------------------- 插件中心

  function filteredMarket() {
    const st = state();
    const q = (st.marketQuery || '').trim().toLowerCase();
    return st.plugins.filter((p) => {
      if (st.marketCategory !== 'all' && p.category !== st.marketCategory) return false;
      if (!q) return true;
      const hay = `${p.name || ''} ${p.id || ''} ${p.description || ''} ${(p.tags || []).join(' ')} ${p.author || ''}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }

  function filteredInstalled() {
    const st = state();
    const q = (st.installedQuery || '').trim().toLowerCase();
    return st.plugins.filter((p) => {
      if (!p.installed) return false;
      if (!q) return true;
      const hay = `${p.name || ''} ${p.id || ''} ${p.description || ''}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }

  function pluginCardHtml(p) {
    const busy = state().busy.has(p.id);
    const installed = !!p.installed;
    const badges = [`<span class="badge">${esc(p.categoryName || p.category || '插件')}</span>`];
    if (p.standalone) badges.push('<span class="badge accent">独立运行</span>');
    if (p.size) badges.push(`<span class="badge">${esc(SB.fmtBytes(p.size))}</span>`);
    if (installed) badges.push(`<span class="badge ${p.running ? 'success' : 'accent'}">${p.running ? '运行中' : '已安装'}</span>`);
    return `
      <div class="plugin-card" data-plugin-id="${esc(p.id)}">
        <div class="plugin-top">
          ${SB.pluginIconHtml(p)}
          <div class="plugin-head-text">
            <div class="plugin-name">${esc(p.name)}</div>
            <div class="plugin-author">${esc(p.author || '星匣工作室')} · v${esc(p.version || '1.0.0')}</div>
          </div>
        </div>
        <div class="plugin-desc">${esc(p.description || '暂无描述')}</div>
        <div class="badge-row">${badges.join('')}</div>
        <div class="plugin-foot">
          <span class="plugin-meta">${installed ? `已安装 v${esc(p.installedVersion || p.version)}` : '未安装'}</span>
          <div class="plugin-actions">
            ${installed
              ? `<button class="btn ${p.running ? 'ghost' : 'primary'} sm" data-plugin-act="${p.running ? 'close' : 'open'}" data-id="${esc(p.id)}">${p.running ? '停止' : '打开'}</button>`
              : `<button class="btn primary sm" data-plugin-act="install" data-id="${esc(p.id)}" ${busy ? 'disabled' : ''}>${busy ? '安装中…' : '安装'}</button>`}
            <button class="btn ghost sm" data-plugin-act="detail" data-id="${esc(p.id)}">详情</button>
          </div>
        </div>
      </div>`;
  }

  function renderMarket() {
    const section = $('.view[data-view="market"]');
    if (!section) return;
    bindMarket();
    const st = state();
    const installedCount = st.plugins.filter((p) => p.installed).length;
    const tabs = [
      { id: 'market', label: '插件市场', icon: '🛍️', count: st.plugins.length },
      { id: 'installed', label: '已安装', icon: '📦', count: installedCount }
    ];
    if (st.marketTab === 'installed') {
      const list = filteredInstalled();
      section.innerHTML = `
        <div class="tab-row">${SB.tabHtml(tabs, 'installed')}<div class="tab-actions"><button class="btn ghost sm" data-plugin-act="install-file">📂 从文件安装 .zpk</button><button class="btn ghost sm" data-plugin-act="open-market">去插件市场</button></div></div>
        <div class="search-box" style="margin-bottom:12px"><span class="search-ico">⌕</span><input id="installedSearch" type="search" placeholder="搜索已安装插件…" value="${esc(st.installedQuery || '')}" /></div>
        <div class="result-meta">已安装 ${installedCount} 个插件 · 运行中 ${st.plugins.filter((p) => p.running).length} 个</div>
        ${list.length ? `<div class="plugin-grid">${list.map(pluginCardHtml).join('')}</div>` : SB.emptyHtml('📦', installedCount ? '没有匹配的已安装插件' : '还没有安装插件', installedCount ? '换个关键词试试' : '到插件市场挑选需要的工具，或从本地 .zpk 文件安装', '<button class="btn primary" data-plugin-act="open-market">浏览插件市场</button>')}
      `;
    } else {
      const list = filteredMarket();
      section.innerHTML = `
        <div class="tab-row">${SB.tabHtml(tabs, 'market')}<div class="tab-actions"><button class="btn ghost sm" data-plugin-act="install-file">📂 从文件安装 .zpk</button></div></div>
        <div class="market-toolbar">
          <div class="search-box"><span class="search-ico">⌕</span><input id="marketSearch" type="search" placeholder="搜索 ${st.plugins.length} 个插件：名称 / ID / 描述 / 标签…" value="${esc(st.marketQuery || '')}" /></div>
          <div class="filter-row" id="marketCats">
            <button class="chip ${st.marketCategory === 'all' ? 'active' : ''}" data-cat="all">全部 (${st.plugins.length})</button>
            ${st.categories.map((c) => `<button class="chip ${st.marketCategory === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">${esc(c.name)}</button>`).join('')}
          </div>
        </div>
        <div class="result-meta">找到 ${list.length} 个插件${st.marketCategory !== 'all' ? ' · 已按分类筛选' : ''}</div>
        ${list.length ? `<div class="plugin-grid">${list.map(pluginCardHtml).join('')}</div>` : SB.emptyHtml('🔍', '没有找到匹配的插件', '换个关键词或分类试试')}
      `;
    }
    SB.attachImgFallback(section);
  }

  function bindMarket() {
    if (marketBound) return;
    marketBound = true;
    const section = $('.view[data-view="market"]');
    section.addEventListener('click', async (ev) => {
      const tab = ev.target.closest('[data-tab]');
      if (tab) { state().marketTab = tab.dataset.tab; renderMarket(); return; }
      const cat = ev.target.closest('[data-cat]');
      if (cat) { state().marketCategory = cat.dataset.cat; renderMarket(); return; }
      const actBtn = ev.target.closest('[data-plugin-act]');
      if (actBtn) {
        ev.stopPropagation();
        try { await pluginAction(actBtn.dataset.pluginAct, actBtn.dataset.id, actBtn); } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
        return;
      }
      const card = ev.target.closest('.plugin-card');
      if (card) openPluginDetail(card.dataset.pluginId);
    });
    section.addEventListener('input', (ev) => {
      if (ev.target.id === 'marketSearch') { state().marketQuery = ev.target.value; renderMarket(); restoreFocus('#marketSearch'); }
      if (ev.target.id === 'installedSearch') { state().installedQuery = ev.target.value; renderMarket(); restoreFocus('#installedSearch'); }
    });
  }

  function restoreFocus(sel) {
    const input = $(sel);
    if (input) {
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* ignore */ }
    }
  }

  async function pluginAction(act, id, btn) {
    const st = state();
    const p = st.plugins.find((x) => x.id === id);
    if (act === 'open-market') { st.marketTab = 'market'; renderMarket(); return; }
    if (act === 'install-file') {
      const res = await api.installFile();
      if (res) {
        await SB.refreshPlugins();
        SB.toast(`已从文件安装插件：${res.name || res.id || ''}`, 'success');
      }
      return;
    }
    if (!id) return;
    if (act === 'detail') { openPluginDetail(id); return; }
    if (act === 'install') {
      if (st.busy.has(id)) return;
      st.busy.add(id);
      renderMarket();
      try {
        await api.install(id);
        await SB.refreshPlugins();
        SB.toast(`插件「${p ? p.name : id}」已安装到本地`, 'success');
      } finally {
        st.busy.delete(id);
        renderMarket();
      }
      return;
    }
    if (act === 'open') {
      if (st.busy.has(id)) return;
      st.busy.add(id);
      renderMarket();
      try {
        await api.open(id);
        await SB.refreshPlugins();
        SB.toast(`已打开「${p ? p.name : id}」`, 'success');
      } finally {
        st.busy.delete(id);
        renderMarket();
      }
      return;
    }
    if (act === 'close') {
      await api.close(id);
      await SB.refreshPlugins();
      SB.toast('插件已停止', 'success');
      return;
    }
    if (act === 'uninstall') {
      if (!(await SB.confirm(`确定卸载插件「${p ? p.name : id}」吗？插件数据目录会保留。`, { danger: true, okText: '卸载' }))) return;
      await api.uninstall(id);
      await SB.refreshPlugins();
      SB.toast('插件已卸载', 'success');
      return;
    }
    if (act === 'reveal') {
      await api.reveal(id);
      return;
    }
    if (act === 'feedback') {
      if (SB.openFeedbackModal) SB.openFeedbackModal({ pluginId: id, pluginName: p ? p.name : id });
      return;
    }
  }

  async function openPluginDetail(id) {
    const p = state().plugins.find((x) => x.id === id);
    if (!p) { SB.toast('插件不存在', 'error'); return; }
    let logs = [];
    if (p.installed) {
      try { logs = await api.logs(id); } catch (e) { logs = []; }
    }
    const html = `
      <div class="plugin-detail-head">
        ${SB.pluginIconHtml(p, 'lg')}
        <div class="plugin-detail-meta">
          <div class="badge-row">
            <span class="badge">${esc(p.categoryName || p.category || '插件')}</span>
            ${p.standalone ? '<span class="badge accent">独立运行</span>' : ''}
            <span class="badge">v${esc(p.version || '1.0.0')}</span>
            ${p.size ? `<span class="badge">${esc(SB.fmtBytes(p.size))}</span>` : ''}
            ${p.installed ? `<span class="badge success">已安装 v${esc(p.installedVersion || p.version)}</span>` : '<span class="badge warn">未安装</span>'}
            ${p.running ? '<span class="badge success">运行中</span>' : ''}
          </div>
          <div class="modal-sub">作者：${esc(p.author || '星匣工作室')} · ID：${esc(p.id)}</div>
        </div>
      </div>
      <p class="modal-desc">${esc(p.description || '暂无描述')}</p>
      ${p.permissions && p.permissions.length ? `<div class="form-section"><div class="form-label-row"><span>声明权限</span></div><div class="badge-row">${p.permissions.map((x) => `<span class="badge">${esc(x)}</span>`).join('')}</div></div>` : ''}
      ${p.installed ? `<div class="form-section"><div class="form-label-row"><span>运行日志</span></div><div class="modal-logs" id="pluginLogBox">${esc((logs || []).slice(-60).join('\n') || '暂无运行日志')}</div></div>` : ''}`;
    const actions = [{ label: '关闭', cls: 'ghost' }];
    if (p.installed) {
      actions.push({ label: '💬 反馈问题', cls: 'ghost', onClick: () => { if (SB.openFeedbackModal) SB.openFeedbackModal({ pluginId: p.id, pluginName: p.name }); } });
      actions.push({ label: '📂 打开目录', cls: 'ghost', onClick: async () => { await api.reveal(id); } });
      actions.push({ label: '卸载', cls: 'danger', onClick: async () => {
        const ok = await SB.confirm(`确定卸载插件「${p.name}」吗？插件数据目录会保留。`, { danger: true, okText: '卸载' });
        if (!ok) return false;
        await api.uninstall(id);
        await SB.refreshPlugins();
        SB.toast('插件已卸载', 'success');
        return true;
      } });
      actions.push({ label: p.running ? '停止' : '打开', cls: 'primary', onClick: async () => { await pluginAction(p.running ? 'close' : 'open', id); openPluginDetail(id); return false; } });
    } else {
      actions.push({ label: '安装到本地', cls: 'primary', onClick: async () => { await pluginAction('install', id); openPluginDetail(id); return false; } });
    }
    SB.dialog.open({
      title: esc(p.name),
      subtitle: `${p.id}`,
      size: 'md',
      html,
      actions,
      onMount(card) {
        SB.attachImgFallback(card);
      }
    });
  }

  SB.views.market = { render: renderMarket };
  SB.openPluginDetail = openPluginDetail;
  SB.pluginAction = pluginAction;

  // ---------------------------------------------------------------- 组件中心

  function renderComponents() {
    const section = $('.view[data-view="components"]');
    if (!section) return;
    bindComponents();
    const st = state();
    const comps = st.components || [];
    const installed = comps.filter((c) => c.installed);
    const installedSize = installed.reduce((sum, c) => sum + (Number(c.size) || 0), 0);
    const totalSize = comps.reduce((sum, c) => sum + (Number(c.size) || 0), 0);
    section.innerHTML = `
      <div class="component-banner">
        <div>
          <div class="component-banner-title">组件中心 · 运行组件按需下载</div>
          <div class="component-banner-desc">组件包不随安装包分发；点击「安装到本地」会从 GitHub Release（components-v1）下载并校验 sha256 后安装到组件目录（本地已有缓存时直接使用），音视频下载、解析类插件会自动识别并调用。</div>
        </div>
        <div class="comp-actions">
          <button class="btn ghost sm" data-comp-act="open-dir">📂 打开组件目录</button>
        </div>
      </div>
      <div class="stat-grid component-stats">
        <div class="stat-card"><div class="stat-label">组件总数</div><div class="stat-value">${comps.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">已安装</div><div class="stat-value">${installed.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">可安装组件</div><div class="stat-value">${comps.filter((c) => c.downloadable || c.localAvailable).length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">组件体积</div><div class="stat-value">${esc(SB.fmtBytes(totalSize))}<small>已装 ${esc(SB.fmtBytes(installedSize))}</small></div></div>
      </div>
      <div class="component-list">
        ${comps.length ? comps.map(componentCardHtml).join('') : SB.emptyHtml('⧉', '没有可用的本地组件', '请检查 components/catalog.json 是否存在')}
      </div>`;
    SB.attachImgFallback(section);
  }

  function componentCardHtml(c) {
    const st = state();
    const busy = st.busyComponents.has(c.id);
    const progress = st.componentProgress[c.id];
    const statusBadge = c.installed
      ? (c.status === 'outdated' ? '<span class="badge warn">可更新</span>' : '<span class="badge success">已安装</span>')
      : '<span class="badge">未安装</span>';
    const letters = String(c.name || c.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'ST';
    let pct = 0;
    if (progress && progress.total) pct = Math.min(100, Math.round((progress.received / progress.total) * 100));
    if (progress && progress.percent) pct = Math.max(pct, Math.round(progress.percent));
    return `
      <div class="component-card">
        <div class="component-main">
          <div class="comp-icon">${esc(letters)}</div>
          <div class="comp-body">
            <div class="comp-title-row">
              <span class="comp-name">${esc(c.name || c.id)}</span>
              <span class="comp-id">${esc(c.id)}</span>
              ${statusBadge}
              ${c.localAvailable ? '<span class="badge accent">本地已有组件包</span>' : ((c.downloadable || c.localAvailable) ? '<span class="badge accent">Release 资产可下载</span>' : '<span class="badge warn">缺少组件包</span>')}
              ${c.forceUpdate ? '<span class="badge warn">强制更新</span>' : ''}
            </div>
            <div class="comp-desc">${esc(c.description || '')}</div>
            ${c.usedBy ? `<div class="comp-used">适用插件：<b>${esc(c.usedBy)}</b></div>` : ''}
            <div class="comp-used">最新版本：<b>${esc(c.latestVersion || '—')}</b>${c.installed ? ` · 已安装版本：<b>${esc(c.installedVersion || c.latestVersion)}</b>${c.installedPath ? ` · <span class="comp-path" title="${esc(c.installedPath)}">${esc(c.installedPath)}</span>` : ''}` : ''}${c.minVersion ? ` · 最低要求：${esc(c.minVersion)}` : ''}</div>
          </div>
          <div class="comp-side">
            <span class="comp-size">${esc(SB.fmtBytes(c.size))}</span>
            <div class="comp-actions">
              ${c.installed ? '' : `<button class="btn primary sm" data-comp-act="install" data-id="${esc(c.id)}" ${busy || !(c.downloadable || c.localAvailable) ? 'disabled' : ''}>${busy ? '<span class="spinner"></span> 安装中' : '安装到本地'}</button>`}
              ${c.installed && c.status === 'outdated' && (c.downloadable || c.localAvailable) ? `<button class="btn primary sm" data-comp-act="install" data-id="${esc(c.id)}" ${busy ? 'disabled' : ''}>更新</button>` : ''}
              ${c.installed ? `<button class="btn ghost sm" data-comp-act="reveal" data-id="${esc(c.id)}">打开位置</button>` : ''}
              ${c.installed ? `<button class="btn danger sm" data-comp-act="uninstall" data-id="${esc(c.id)}" ${busy ? 'disabled' : ''}>卸载</button>` : ''}
            </div>
          </div>
        </div>
        ${busy || progress ? `
          <div class="comp-progress-wrap">
            <div class="comp-progress-bar"><div class="comp-progress-fill" style="width:${pct}%"></div></div>
            <div class="comp-progress-text"><span>${esc((progress && progress.message) || '正在准备安装组件…')}</span><span>${progress && progress.total ? `${esc(SB.fmtBytes(progress.received || 0))} / ${esc(SB.fmtBytes(progress.total))} · ${pct}%` : ''}</span></div>
          </div>` : ''}
      </div>`;
  }

  function bindComponents() {
    if (componentsBound) return;
    componentsBound = true;
    const section = $('.view[data-view="components"]');
    section.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-comp-act]');
      if (!btn) return;
      const act = btn.dataset.compAct;
      const id = btn.dataset.id || '';
      const st = state();
      try {
        if (act === 'open-dir') { await api.openComponentsDir(); return; }
        if (act === 'install') {
          if (st.busyComponents.has(id)) return;
          st.busyComponents.add(id);
          st.componentProgress[id] = { received: 0, total: 0, percent: 0, message: '正在校验本地组件包并安装…' };
          renderComponents();
          try {
            await api.installComponent(id);
            await SB.refreshComponents();
            SB.toast('组件安装完成', 'success');
          } finally {
            st.busyComponents.delete(id);
            delete st.componentProgress[id];
            renderComponents();
          }
          return;
        }
        if (act === 'uninstall') {
          if (!(await SB.confirm('确定卸载该组件吗？插件在需要时可以通过组件中心重新安装。', { danger: true, okText: '卸载' }))) return;
          await api.uninstallComponent(id);
          await SB.refreshComponents();
          SB.toast('组件已卸载', 'success');
          return;
        }
        if (act === 'reveal') { await api.revealComponent(id); return; }
      } catch (err) {
        SB.toast((err && err.message) || String(err), 'error');
      }
    });
  }

  SB.views.components = {
    render: renderComponents,
    onProgress(payload) {
      if (!payload || !payload.id) return;
      state().componentProgress[payload.id] = payload;
      if (state().view === 'components') renderComponents();
    },
    onComponents(list) {
      state().components = Array.isArray(list) ? list : [];
      SB.updateNavCounts();
      if (state().view === 'components') renderComponents();
    }
  };

  // ---------------------------------------------------------------- 应用中心

  function renderApps() {
    const section = $('.view[data-view="apps"]');
    if (!section) return;
    bindApps();
    const st = state();
    const apps = st.apps || [];
    const platforms = st.platforms || [];
    section.innerHTML = `
      <div class="apps-hero">
        <div>
          <h2>应用中心</h2>
          <p>管理本机独立程序与常用网站快捷入口；也提供平台库直达导航（点击将用系统默认浏览器打开）。</p>
        </div>
        <div class="apps-hero-actions">
          <button class="btn primary" data-app-act="add-file">＋ 添加本机程序</button>
          <button class="btn ghost" data-app-act="add-url">＋ 添加快捷入口</button>
        </div>
      </div>
      <div class="section-head"><h3>我的应用（${apps.length}）</h3></div>
      ${apps.length ? `<div class="app-grid">${apps.map((a) => `
        <div class="app-card">
          <div class="app-card-icon">${a.type === 'url' ? '🌐' : '🖥️'}</div>
          <div class="app-card-body">
            <div class="app-card-title">${esc(a.name)}</div>
            <div class="app-card-sub" title="${esc(a.type === 'url' ? a.url : a.path)}">${esc(a.type === 'url' ? a.url : a.path)}</div>
            <div class="app-card-meta">${a.type === 'url' ? '网址快捷入口' : '本机程序'} · 添加于 ${esc(SB.fmtTime(a.addedAt))}</div>
          </div>
          <div class="app-card-actions">
            <button class="btn primary sm" data-app-act="open" data-id="${esc(a.id)}">打开</button>
            <button class="btn danger sm" data-app-act="remove" data-id="${esc(a.id)}">移除</button>
          </div>
        </div>`).join('')}</div>` : SB.emptyHtml('🧭', '还没有添加应用', '添加本机程序或网站快捷入口，也可以直接使用下方的平台导航', '<button class="btn primary" data-app-act="add-url">添加快捷入口</button>')}
      <div class="section-head"><h3>平台导航</h3><span class="muted">点击卡片将打开对应平台首页（系统浏览器）</span></div>
      <div class="nav-platform-grid">
        ${platforms.map((p) => `<button class="nav-platform-card" data-nav-url="${esc(p.url)}" title="打开：${esc(p.url)}"><span class="np-emoji" style="color:${esc(p.iconColor || '#6366f1')}">${esc(p.iconEmoji || '🌐')}</span><span class="np-name">${esc(p.name)}</span><span class="np-tag">${esc(p.tag || '')}</span></button>`).join('')}
      </div>`;
    SB.attachImgFallback(section);
  }

  function bindApps() {
    if (appsBound) return;
    appsBound = true;
    const section = $('.view[data-view="apps"]');
    section.addEventListener('click', async (ev) => {
      const nav = ev.target.closest('[data-nav-url]');
      if (nav) {
        try { await api.openExternal(nav.dataset.navUrl); } catch (e) { SB.toast(e.message || String(e), 'error'); }
        return;
      }
      const btn = ev.target.closest('[data-app-act]');
      if (!btn) return;
      const act = btn.dataset.appAct;
      const id = btn.dataset.id || '';
      try {
        if (act === 'add-file') {
          const res = await api.addAppFile('');
          if (res) { await SB.refreshApps(); SB.toast(`已添加本机程序：${res.name}`, 'success'); }
          return;
        }
        if (act === 'add-url') { openAddUrlAppModal(); return; }
        if (act === 'open') { await api.openApp(id); return; }
        if (act === 'remove') {
          if (!(await SB.confirm('确定移除该应用入口吗？不会删除原始程序文件。', { danger: true, okText: '移除' }))) return;
          await api.removeApp(id);
          await SB.refreshApps();
          SB.toast('已移除', 'success');
        }
      } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
    });
  }

  function openAddUrlAppModal() {
    const html = `
      <label class="form-field"><span>应用名称 *</span><input id="appUrlName" type="text" placeholder="例如：抖音创作者服务平台" /></label>
      <label class="form-field"><span>网址 *</span><input id="appUrlValue" type="text" placeholder="https://..." /></label>
      <div class="hint-box">网址快捷入口会显示在「我的应用」中，点击后使用系统默认浏览器打开。</div>`;
    SB.dialog.open({
      title: '添加快捷入口',
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '添加', cls: 'primary', onClick: async (close, card) => {
          const name = SB.field(card, '#appUrlName');
          const url = SB.field(card, '#appUrlValue');
          if (!name) throw new Error('请输入应用名称');
          if (!/^https?:\/\//i.test(url)) throw new Error('请输入 http/https 开头的网址');
          const entry = await api.addAppUrl({ name, url });
          await SB.refreshApps();
          SB.toast(`已添加快捷入口：${entry.name}`, 'success');
        } }
      ]
    });
  }

  SB.views.apps = { render: renderApps };
})();
