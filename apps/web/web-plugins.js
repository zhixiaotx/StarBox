'use strict';

/**
 * 星匣工具箱 · 网页端 插件中心 / 组件中心 / 应用中心
 */
(function () {
  const SB = window.SB;
  const { $, $$, esc } = SB;
  const store = SB.store;

  function state() { return SB.state; }
  function catalogPlugin(id) { return state().plugins.find((p) => p.id === id) || null; }
  function installedRecord(id) { return state().installedPlugins.find((p) => p.id === id) || null; }
  function compRecord(id) { return state().downloadedComponents.find((c) => c.id === id) || null; }

  function viewSection(view) { return $(`.view[data-view="${view}"]`); }

  // ---------------------------------------------------------------- 插件市场

  function filteredPlugins() {
    const st = state();
    const q = (st.marketQuery || '').trim().toLowerCase();
    const list = st.plugins.filter((p) => {
      if (st.marketCategory !== 'all' && p.category !== st.marketCategory) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.description} ${p.author} ${p.id} ${p.categoryName || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
    return list;
  }

  function pluginCardHtml(p) {
    const rec = installedRecord(p.id);
    return `
      <div class="plugin-card ${rec ? 'installed' : ''}" data-plugin-id="${esc(p.id)}">
        ${SB.pluginIconHtml(p)}
        <div class="plugin-info">
          <div class="plugin-name-row"><span class="plugin-name">${esc(p.name)}</span>${p.standalone ? '<span class="badge accent">独立</span>' : ''}${rec ? '<span class="badge success">已下载</span>' : ''}</div>
          <div class="plugin-desc">${esc(p.description || '')}</div>
          <div class="plugin-meta"><span>v${esc(p.version)}</span><span>${esc(p.author || '')}</span><span>${esc(p.categoryName || p.category)}</span><span>${SB.fmtBytes(p.size)}</span></div>
          <div class="plugin-actions">
            <button class="btn primary sm" data-plugin-act="download">${rec ? '重新下载' : '下载插件包'}</button>
            <button class="btn ghost sm" data-plugin-act="detail">详情</button>
          </div>
        </div>
      </div>`;
  }

  function renderMarket() {
    const section = viewSection('market');
    if (!section) return;
    if (!section.dataset.built) {
      section.dataset.built = '1';
      section.innerHTML = `
        <div class="page-head"><div><h2>🧩 插件中心</h2><p class="muted">282 个去品牌兼容插件 · 下载 .zpk 插件包后可在电脑端安装运行；网页端保存下载与收藏记录</p></div></div>
        <div class="tabs" id="marketTabs"></div>
        <div id="marketBody"></div>`;
      section.addEventListener('click', onMarketClick);
      section.addEventListener('input', onMarketInput);
      section.addEventListener('change', onMarketChange);
    }
    const st = state();
    const tabs = section.querySelector('#marketTabs');
    tabs.innerHTML = SB.tabHtml([
      { id: 'market', label: '插件市场', icon: '🧩', count: st.plugins.length },
      { id: 'installed', label: '已安装', icon: '📦', count: st.installedPlugins.length }
    ], st.marketTab);
    renderMarketBody();
  }

  function renderMarketBody() {
    const st = state();
    const section = viewSection('market');
    const body = section && section.querySelector('#marketBody');
    if (!body) return;
    if (st.marketTab === 'installed') {
      const q = (st.installedQuery || '').trim().toLowerCase();
      const list = st.installedPlugins.filter((p) => !q || `${p.name} ${p.id}`.toLowerCase().includes(q));
      body.innerHTML = `
        <div class="search-box" style="max-width:420px;margin-bottom:14px"><span class="search-ico">⌕</span><input id="installedSearch" type="search" placeholder="搜索已下载插件…" value="${esc(st.installedQuery || '')}" /></div>
        ${list.length ? `<div class="plugin-grid">${list.map((rec) => { const p = catalogPlugin(rec.id); return pluginCardHtml(p || { id: rec.id, name: rec.name || rec.id, version: rec.version, description: '该插件不在当前目录中', categoryName: '本地记录', size: 0, author: '' }); }).join('')}</div>` : (q ? SB.emptyHtml('🔍', '没有匹配的已下载插件', '换个关键词试试，或清空搜索框查看全部已下载插件。') : SB.emptyHtml('📦', '还没有下载任何插件', '在插件市场点击「下载插件包」，下载完成后会记录到这里，可随时再次下载或卸载记录。', '<button class="btn primary" data-market-go="market">去插件市场</button>'))}`;
      return;
    }
    const cats = [{ id: 'all', name: '全部' }, ...st.categories];
    const list = filteredPlugins();
    body.innerHTML = `
      <div class="market-toolbar">
        <div class="search-box"><span class="search-ico">⌕</span><input id="marketSearch" type="search" placeholder="搜索插件名称、功能、作者…" value="${esc(st.marketQuery || '')}" /></div>
        <select id="marketCategory">${cats.map((c) => `<option value="${esc(c.id)}" ${st.marketCategory === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <span class="muted">共 ${list.length} 个</span>
      </div>
      ${st.plugins.length ? (list.length ? `<div class="plugin-grid">${list.map(pluginCardHtml).join('')}</div>` : SB.emptyHtml('🔍', '没有匹配的插件', '换个关键词或分类试试')) : `<div class="panel"><p class="muted">正在加载插件目录…若长时间无响应，请确认通过 <code>node apps/web/server.mjs</code> 启动本地服务器访问。</p></div>`}`;
    SB.attachImgFallback(body);
  }

  function onMarketClick(ev) {
    const go = ev.target.closest('[data-market-go]');
    if (go) { state().marketTab = go.dataset.marketGo; renderMarket(); return; }
    const tab = ev.target.closest('[data-tab]');
    if (tab) { state().marketTab = tab.dataset.tab; renderMarket(); return; }
    const actBtn = ev.target.closest('[data-plugin-act]');
    if (!actBtn) return;
    const card = actBtn.closest('[data-plugin-id]');
    const id = card && card.dataset.pluginId;
    if (!id) return;
    if (actBtn.dataset.pluginAct === 'detail') { openPluginDetail(id); return; }
    if (actBtn.dataset.pluginAct === 'download') { downloadPlugin(id); }
  }
  function onMarketInput(ev) {
    if (ev.target.id === 'marketSearch') { state().marketQuery = ev.target.value; renderMarketBody(); const el = viewSection('market').querySelector('#marketSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
    if (ev.target.id === 'installedSearch') { state().installedQuery = ev.target.value; renderMarketBody(); const el = viewSection('market').querySelector('#installedSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  }
  function onMarketChange(ev) {
    if (ev.target.id === 'marketCategory') { state().marketCategory = ev.target.value; renderMarketBody(); }
  }

  function downloadPlugin(id) {
    const p = catalogPlugin(id);
    if (!p) { SB.toast('未找到该插件信息', 'error'); return; }
    const url = `market/${p.package}`;
    SB.downloads.start({
      url, filename: `${p.id}-${p.version}.zpk`, size: p.size, sourceLabel: `插件：${p.name}`,
      onComplete() {
        store.markPluginInstalled(p.id, {
          name: p.name, version: p.version, author: p.author, categoryName: p.categoryName,
          icon: p.icon || '', package: p.package, size: p.size || 0
        });
        SB.refreshPlugins();
        SB.toast(`插件「${p.name}」插件包已下载完成并记录为已安装`, 'success', 4000);
      }
    });
    SB.switchView('downloads');
    SB.toast(`已开始下载插件包：${p.name}`, 'info');
  }

  function openPluginDetail(id) {
    const p = catalogPlugin(id);
    const rec = installedRecord(id);
    const info = rec || {};
    const target = p || { id, name: info.name || id, version: info.version || '', description: '', author: '', categoryName: info.categoryName || '', size: info.size || 0 };
    const iconUrl = p && p.icon ? `market/${p.icon}` : '';
    const html = `
      <div class="detail-head">
        ${SB.pluginIconHtml({ ...target, iconUrl }, 'lg')}
        <div class="detail-title">
          <h2>${esc(target.name)}</h2>
          <div class="detail-meta">
            <span class="badge accent">${esc(target.categoryName || target.category || '插件')}</span>
            <span>v${esc(target.version || '')}</span>
            <span>${esc(target.author || '')}</span>
            ${target.standalone ? '<span class="badge">独立程序</span>' : ''}
            ${rec ? '<span class="badge success">已下载</span>' : ''}
          </div>
        </div>
      </div>
      <p class="detail-desc">${esc(target.description || '')}</p>
      <div class="kv">
        <div class="kv-row"><span class="kv-key">插件 ID</span><span class="kv-val">${esc(target.id)}</span></div>
        <div class="kv-row"><span class="kv-key">版本</span><span class="kv-val">${esc(target.version || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">大小</span><span class="kv-val">${SB.fmtBytes(target.size || 0)}</span></div>
        <div class="kv-row"><span class="kv-key">适用平台</span><span class="kv-val">${esc((target.platforms || ['windows']).join(' / '))}</span></div>
        <div class="kv-row"><span class="kv-key">最低宿主版本</span><span class="kv-val">${esc(target.minAppVersion || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">所需权限</span><span class="kv-val">${esc((target.permissions || []).join('、') || '无额外权限')}</span></div>
        ${rec && rec.installedAt ? `<div class="kv-row"><span class="kv-key">下载记录时间</span><span class="kv-val">${esc(SB.fmtTime(rec.installedAt))}</span></div>` : ''}
      </div>
      <div class="hint-box">网页端可下载 .zpk 插件包，下载完成后会记录到「已安装」。插件宿主运行环境为电脑端（Windows），如需实际运行插件，请把下载的 .zpk 文件通过「从文件安装」添加到星匣工具箱电脑端。</div>`;
    const actions = [];
    if (rec) actions.push({ label: '卸载记录', cls: 'danger', onClick: async () => {
      if (!(await SB.confirm(`确定从已下载列表中移除插件「${target.name}」吗？（不会删除浏览器已下载的文件）`, { danger: true, okText: '移除' }))) return;
      store.uninstallPlugin(id);
      SB.refreshPlugins();
      SB.toast('已移除插件下载记录', 'success');
    } });
    actions.push({ label: '复制插件信息', cls: 'ghost', onClick: () => SB.copyText(`${target.name} v${target.version} (${target.id})`, '已复制插件信息') });
    actions.push({ label: '关闭', cls: 'ghost' });
    actions.push({ label: rec ? '重新下载插件包' : '下载插件包', cls: 'primary', onClick: () => { downloadPlugin(id); } });
    SB.dialog.open({ title: '插件详情', size: 'md', html, actions });
  }

  // ---------------------------------------------------------------- 组件中心

  function renderComponents() {
    const section = viewSection('components');
    if (!section) return;
    const st = state();
    const comps = st.components;
    const items = comps.map((c) => {
      const latest = c.latest || (c.versions && c.versions[c.versions.length - 1]) || {};
      const ver = (c.versions || []).find((v) => v.version === latest) || (c.versions || [])[(c.versions || []).length - 1] || {};
      const rec = compRecord(c.id);
      const busy = st.busyComponents.has(c.id);
      return `
        <div class="component-card ${rec ? 'installed' : ''}" data-component-id="${esc(c.id)}">
          <div class="component-head">
            <div class="component-ico">⧉</div>
            <div class="component-title">
              <h3>${esc(c.name)} ${rec ? '<span class="badge success">已下载</span>' : ''}</h3>
              <div class="component-meta"><span class="badge accent">${esc(componentCatName(c.category))}</span><span>v${esc(ver.version || '')}</span><span>${SB.fmtBytes(ver.size || 0)}</span></div>
            </div>
          </div>
          <p class="component-desc">${esc(c.description || '')}</p>
          <div class="component-used">${esc(c.usedBy || '')}</div>
          <details class="component-details"><summary>版本说明与校验信息</summary><div class="component-detail-body"><div>执行文件：<code>${esc(ver.executable || '')}</code></div><div>平台：${esc(ver.platform || 'win32-x64')} · 渠道：${esc(ver.channel || 'stable')}</div><div>SHA-256：<code class="hash-text">${esc(ver.sha256 || '')}</code></div>${ver.notes ? `<div>说明：${esc(ver.notes)}</div>` : ''}</div></details>
          <div class="component-actions">
            <button class="btn primary sm" data-comp-act="download" ${busy ? 'disabled' : ''}>${busy ? '下载中…' : (rec ? '重新下载' : '下载组件')}</button>
            ${rec ? '<button class="btn danger sm" data-comp-act="remove">移除记录</button>' : ''}
            <button class="btn ghost sm" data-comp-act="copy-url">复制下载地址</button>
          </div>
        </div>`;
    }).join('');
    section.innerHTML = `
      <div class="page-head">
        <div><h2>⧉ 组件中心</h2><p class="muted">5 个运行组件按需从 GitHub Release（components-v1）资产下载并校验 sha256，不随网页端构建产物分发</p></div>
      </div>
      <div class="hint-box" style="margin-bottom:16px">组件说明：FFmpeg、yt-dlp、QuickJS、Sandboxie-Plus、红果解码器为电脑端插件运行所需的本地依赖。网页端点击下载会从 Release 资产获取组件原始可执行文件/安装包并保存到浏览器下载目录，供电脑端使用；浏览器环境本身不会执行这些组件。</div>
      ${comps.length ? `<div class="component-grid">${items}</div>` : `<div class="panel"><p class="muted">正在加载组件目录…若长时间无响应，请确认通过 <code>node apps/web/server.mjs</code> 启动本地服务器访问。</p></div>`}`;
  }

  function componentCatName(cat) {
    const map = { runtime: '运行时', media: '媒体处理', download: '下载引擎', script: '脚本引擎', decoder: '解码器', tool: '工具' };
    return map[cat] || cat || '组件';
  }

  function componentDownload(id) {
    const c = state().components.find((x) => x.id === id);
    if (!c) return;
    const latest = c.latest || ((c.versions || [])[(c.versions || []).length - 1] || {});
    const ver = (c.versions || []).find((v) => v.version === latest) || (c.versions || [])[(c.versions || []).length - 1] || {};
    if (!ver.package) { SB.toast('该组件缺少下载地址', 'error'); return; }
    if (SB.state.busyComponents.has(id)) { SB.toast('该组件正在下载中，请到下载中心查看进度', 'info'); return; }
    SB.state.busyComponents.add(id);
    renderComponents();
    const pkg = String(ver.package);
    const downloadUrl = /^https?:\/\//i.test(pkg) ? pkg : `components/${pkg}`;
    SB.downloads.start({
      url: downloadUrl, filename: ver.executable || `${id}-${ver.version}.bin`, size: ver.size || 0,
      sourceLabel: `组件：${c.name}`,
      onComplete() {
        SB.state.busyComponents.delete(id);
        store.markComponentDownloaded(id, { name: c.name, version: ver.version, executable: ver.executable, size: ver.size || 0, sha256: ver.sha256 || '' });
        SB.refreshComponents();
        SB.toast(`组件「${c.name}」已下载完成并保存到浏览器下载目录`, 'success', 4200);
      }
    });
    SB.switchView('downloads');
    SB.toast(`已开始下载组件：${c.name}（${SB.fmtBytes(ver.size || 0)}）`, 'info');
  }

  // ---------------------------------------------------------------- 应用中心

  function renderApps() {
    const section = viewSection('apps');
    if (!section) return;
    const st = state();
    section.innerHTML = `
      <div class="page-head">
        <div><h2>🧭 应用中心</h2><p class="muted">自定义网页应用快捷入口与常用平台导航</p></div>
        <div class="head-actions"><button class="btn primary sm" data-apps-act="add-url">＋ 添加快捷入口</button></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>🔗 我的快捷入口</h3><span class="muted">${st.apps.length} 个</span></div>
        ${st.apps.length ? `<div class="app-grid">${st.apps.map((a) => `
          <div class="app-card" data-app-id="${esc(a.id)}">
            <div class="app-ico">${esc((a.name || '🔗').trim()[0] || '🔗')}</div>
            <div class="app-info"><b>${esc(a.name)}</b><small>${esc(a.url)}</small></div>
            <div class="app-actions">
              <button class="btn primary sm" data-apps-act="open">打开</button>
              <button class="btn ghost sm" data-apps-act="remove">移除</button>
            </div>
          </div>`).join('')}</div>` : SB.emptyHtml('🔗', '还没有快捷入口', '添加常用网页工具或平台地址，一键从应用中心打开。', '<button class="btn primary" data-apps-act="add-url">添加快捷入口</button>')}
        <div class="hint-box" style="margin-top:14px">网页端仅支持添加网页地址入口；电脑端还支持添加本机独立程序与从文件导入 .exe/.lnk 快捷方式。</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>🌐 平台导航</h3><span class="muted">${st.platforms.length} 个平台</span></div>
        <div class="platform-nav-grid">${st.platforms.map((p) => `
          <div class="platform-nav-card" data-apps-platform="${esc(p.id)}">
            <span class="plat-emoji-lg" style="color:${esc(p.iconColor || '#6366f1')}">${esc(p.iconEmoji || '🌐')}</span>
            <div class="platform-nav-info"><b>${esc(p.name)}</b><small>${esc(p.url || '')}</small></div>
            <div class="platform-nav-actions"><button class="btn ghost sm" data-apps-act="open-platform">打开</button><button class="btn ghost sm" data-apps-act="copy-platform">复制地址</button></div>
          </div>`).join('')}</div>
      </div>`;
    if (section._appsHandler) section.removeEventListener('click', section._appsHandler);
    section._appsHandler = (ev) => {
      const btn = ev.target.closest('[data-apps-act]');
      if (!btn) return;
      const act = btn.dataset.appsAct;
      if (act === 'add-url') { openAddAppModal(); return; }
      const card = btn.closest('[data-app-id]');
      if (act === 'open' && card) {
        const app = st.apps.find((a) => a.id === card.dataset.appId);
        if (app) window.open(app.url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (act === 'remove' && card) {
        const app = st.apps.find((a) => a.id === card.dataset.appId);
        SB.confirm(`确定移除快捷入口「${app ? app.name : ''}」吗？`, { danger: true, okText: '移除' }).then((ok) => {
          if (!ok) return;
          store.removeApp(card.dataset.appId);
          const d = store.accountsState();
          state().apps = store.listApps();
          renderApps();
          SB.toast('已移除快捷入口', 'success');
        });
        return;
      }
      if (act === 'open-platform' || act === 'copy-platform') {
        const pcard = btn.closest('[data-apps-platform]');
        const p = st.platforms.find((x) => x.id === (pcard && pcard.dataset.appsPlatform));
        if (!p) return;
        if (act === 'open-platform') { if (p.url) window.open(p.url, '_blank', 'noopener,noreferrer'); else SB.toast('该平台没有预设网址', 'info'); }
        else SB.copyText(p.url || '', '已复制平台地址');
      }
    };
    section.addEventListener('click', section._appsHandler);
  }

  function openAddAppModal() {
    const html = `
      <label class="form-field"><span>入口名称 *</span><input id="appName" type="text" placeholder="例如：飞书文档" /></label>
      <label class="form-field"><span>网页地址 *</span><input id="appUrl" type="text" placeholder="https://..." /></label>
      <div class="hint-box">会校验地址格式；保存后显示在「我的快捷入口」，可随时移除。</div>`;
    SB.dialog.open({
      title: '＋ 添加快捷入口', size: 'md', html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '保存', cls: 'primary', onClick: async (close, card) => {
          const name = SB.field(card, '#appName');
          const url = SB.field(card, '#appUrl');
          if (!name) throw new Error('请输入入口名称');
          const res = store.addApp({ name, url, type: 'url' });
          state().apps = store.listApps();
          renderApps();
          SB.toast(res && res.updated ? '已更新快捷入口' : '快捷入口已添加', 'success');
        } }
      ]
    });
  }

  // ---------------------------------------------------------------- 对外

  SB.views.market = {
    render() { renderMarket(); },
    refresh() { const s = viewSection('market'); if (s && !s.hidden) renderMarket(); },
    selectTab(tab) { state().marketTab = tab; renderMarket(); }
  };
  SB.views.components = {
    render() { renderComponents(); },
    refresh() { const s = viewSection('components'); if (s && !s.hidden) renderComponents(); }
  };
  SB.views.apps = {
    render() { renderApps(); },
    refresh() { const s = viewSection('apps'); if (s && !s.hidden) renderApps(); }
  };
  SB.openPluginDetail = openPluginDetail;

  // 委托组件中心按钮事件（每轮重绘后容器节点不变，用事件委托保证只绑定一次）
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-comp-act]');
    if (!btn) return;
    const card = btn.closest('[data-component-id]');
    if (!card) return;
    const id = card.dataset.componentId;
    const act = btn.dataset.compAct;
    const c = state().components.find((x) => x.id === id);
    if (act === 'download') { componentDownload(id); return; }
    if (act === 'copy-url') {
      const latest = c && (c.latest || ((c.versions || [])[(c.versions || []).length - 1] || {}));
      const ver = c && ((c.versions || []).find((v) => v.version === latest) || (c.versions || [])[(c.versions || []).length - 1] || {});
      if (ver && ver.package) {
        const pkg = String(ver.package);
        const href = /^https?:\/\//i.test(pkg) ? pkg : new URL(`components/${pkg}`, location.href).href;
        SB.copyText(href, '已复制组件下载地址');
      }
      return;
    }
    if (act === 'remove') {
      if (!c) return;
      SB.confirm(`确定移除组件「${c.name}」的下载记录吗？（不会删除浏览器已下载的文件）`, { danger: true, okText: '移除' }).then((ok) => {
        if (!ok) return;
        store.removeComponentRecord(id);
        SB.refreshComponents();
        SB.toast('已移除组件下载记录', 'success');
      });
    }
  });
})();
