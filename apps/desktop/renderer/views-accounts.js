'use strict';

/**
 * 星匣工具箱 · 账号工作台
 * 多账号保持器：账号/分组/平台库/字段模板、内嵌隔离浏览器、Cookie 捕获与工具箱、
 * 批量导入导出、批量管理、备份与恢复。
 */
(function () {
  const SB = window.SB;
  const { $, $$, esc } = SB;
  const core = SB.core;
  const api = SB.api;

  let skeletonBuilt = false;
  let webSeq = 0;
  let capturing = false;
  let ctxTargetId = '';

  function state() { return SB.state; }
  function getAccount(id) { return state().accounts.find((a) => a.id === id) || null; }
  function currentAccount() { return getAccount(state().selectedAccountId); }
  function platformOf(acc) {
    return state().platforms.find((p) => p.id === acc.platform)
      || { id: acc.platform, name: acc.platformName || acc.platform, tag: acc.platformTag || '自定义', iconEmoji: '🌐', iconColor: '#6366f1', url: acc.targetUrl };
  }
  function groupNameOf(acc) {
    const g = state().groups.find((x) => x.id === acc.groupId);
    return g ? g.name : '默认分组';
  }
  function groupColorOf(acc) {
    const g = state().groups.find((x) => x.id === acc.groupId);
    return (g && g.color) || '#7c6cff';
  }
  function dateStamp() {
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }

  function visibleAccounts(ignoreSearch) {
    const st = state();
    const q = (st.accountQuery || '').trim().toLowerCase();
    return st.accounts.filter((a) => {
      if (st.accountGroup !== 'all' && a.groupId !== st.accountGroup) return false;
      if (ignoreSearch || !q) return true;
      const cf = Object.values(a.customFields || {}).join(' ');
      const hay = `${a.name || ''} ${a.remark || ''} ${a.uid || ''} ${a.phone || ''} ${a.platformName || ''} ${a.platformTag || ''} ${a.targetUrl || ''} ${cf}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }

  // ---------------------------------------------------------------- 骨架

  function buildSkeleton(section) {
    if (skeletonBuilt) return;
    skeletonBuilt = true;
    section.innerHTML = `
      <div class="acc-layout">
        <aside class="acc-side" id="accSide"></aside>
        <section class="acc-main">
          <div id="accBrowserHeader"></div>
          <div class="acc-stage" id="accStage">
            <div id="accEmpty"></div>
            <div id="accBrowser" class="acc-browser" hidden>
              <div class="webview-loading" id="accWebLoading"></div>
              <div class="webview-box" id="accWebviewBox"></div>
              <aside class="acc-drawer" id="accDrawer" hidden></aside>
            </div>
          </div>
        </section>
      </div>`;
    const sectionEl = section;
    sectionEl.addEventListener('click', onClick);
    sectionEl.addEventListener('input', onInput);
    sectionEl.addEventListener('change', onChange);
    sectionEl.addEventListener('contextmenu', onContextMenu);
    buildCtxMenu();
  }

  // ---------------------------------------------------------------- 侧栏

  function renderSide() {
    const st = state();
    const side = $('#accSide');
    if (!side) return;
    const groupsHtml = [
      { id: 'all', name: '全部', icon: '🌐', color: '#7c6cff', count: st.accounts.length },
      ...st.groups.map((g) => ({ id: g.id, name: g.name, icon: g.icon || '📁', color: g.color || '#7c6cff', count: st.accounts.filter((a) => a.groupId === g.id).length }))
    ].map((g) => `
      <button class="group-tab ${st.accountGroup === g.id ? 'active' : ''}" data-group-tab="${esc(g.id)}" title="${esc(g.name)}">
        <span class="group-tab-icon" style="color:${esc(g.color)}">${esc(g.icon)}</span>
        <span class="gname">${esc(g.name)}</span>
        <span class="gbadge">${g.count}</span>
      </button>`).join('');

    side.innerHTML = `
      <div class="acc-side-head">
        <button class="btn primary acc-add-btn" data-acc-act="add"><span>＋</span><span>添加账号</span></button>
        <button class="icon-btn" data-acc-act="groups" title="分组管理">📁</button>
        <button class="icon-btn" data-acc-act="platforms" title="目标平台库管理">🌐</button>
        <button class="icon-btn" data-acc-act="fields" title="自定义字段模板">🏷️</button>
      </div>
      <div class="group-tabs" id="groupTabs">${groupsHtml}<button class="group-tab add-group" data-acc-act="groups" title="管理分组">＋</button></div>
      <div class="search-box acc-search">
        <span class="search-ico">⌕</span>
        <input id="accSearch" type="search" placeholder="搜索名称 / 备注 / UID / 手机 / 自定义字段…" value="${esc(st.accountQuery || '')}" autocomplete="off" />
      </div>
      <div class="list-toolbar">
        <button class="btn ghost sm" data-acc-act="import">批量导入</button>
        <button class="btn ghost sm" data-acc-act="batch-toggle">${st.accountBatchMode ? '退出批量' : '批量管理'}</button>
        <span class="bulk-count" id="bulkCount" ${st.accountBatchMode ? '' : 'hidden'}>已选 ${st.batchSelected.size} 个</span>
      </div>
      <div class="batch-bar" id="batchBar" ${st.accountBatchMode ? '' : 'hidden'}>
        <div class="batch-bar-head">
          <b id="batchBarCount">已选 ${st.batchSelected.size} 个</b>
          <button class="link-btn" data-acc-act="batch-select-all">全选</button>
          <button class="link-btn" data-acc-act="batch-clear">清空</button>
          <button class="link-btn" data-acc-act="batch-exit">退出批量</button>
        </div>
        <div class="batch-actions">
          <button class="batch-btn" data-acc-act="batch-move">换分组</button>
          <button class="batch-btn" data-acc-act="batch-export-cookie">导出Cookie</button>
          <button class="batch-btn" data-acc-act="batch-export-accounts">导出账号</button>
          <button class="batch-btn" data-acc-act="batch-open">批量打开</button>
          <button class="batch-btn" data-acc-act="batch-plugin">绑定插件</button>
          <button class="batch-btn" data-acc-act="batch-cache">清缓存</button>
          <button class="batch-btn danger" data-acc-act="batch-delete">删除</button>
        </div>
      </div>
      <div class="acc-list" id="accList"></div>
      <div class="acc-side-foot">
        <button class="btn ghost sm" data-acc-act="copy-group-cookies" title="复制当前分组所有账号的 Cookie">📋 复制本组Cookie</button>
        <button class="btn ghost sm" data-acc-act="cookie-toolbox">🧰 Cookie工具箱</button>
        <button class="btn ghost sm" data-acc-act="export-accounts">📤 导出账号</button>
        <button class="btn ghost sm" data-acc-act="backup">📦 备份/导入</button>
      </div>`;
    renderAccountList();
  }

  function renderAccountList() {
    const box = $('#accList');
    if (!box) return;
    const st = state();
    const list = visibleAccounts();
    if (!list.length) {
      box.innerHTML = `
        <div class="acc-list-empty">
          <div class="placeholder-ico">📭</div>
          <p>${st.accounts.length ? '没有符合条件的账号' : '暂无账号'}</p>
          <p class="sub-tip">${st.accounts.length ? '换个分组或搜索关键词试试' : '点击上方「添加账号」或「批量导入」快速开始'}</p>
        </div>`;
      return;
    }
    box.innerHTML = list.map((a) => {
      const p = platformOf(a);
      const color = p.iconColor || '#6366f1';
      const selected = st.selectedAccountId === a.id;
      const checked = st.batchSelected.has(a.id);
      const subParts = [];
      if (a.phone) subParts.push(a.phone);
      if (a.uid) subParts.push(`UID ${a.uid}`);
      if (!subParts.length) subParts.push(p.tag || '自定义');
      subParts.push(groupNameOf(a));
      return `
        <div class="acc-item ${selected ? 'selected' : ''} ${st.accountBatchMode ? 'batch-mode' : ''}" data-acc-id="${esc(a.id)}">
          ${st.accountBatchMode ? `<span class="acc-check ${checked ? 'on' : ''}">${checked ? '✓' : ''}</span>` : ''}
          <div class="acc-avatar" style="background:${esc(color)}22;color:${esc(color)};border-color:${esc(color)}44">${esc(p.iconEmoji || '🌐')}</div>
          <div class="acc-info">
            <div class="acc-name-row">
              <span class="acc-name">${esc(a.name)}</span>
              <span class="acc-plat" style="background:${esc(color)}22;color:${esc(color)}">${esc(p.tag || '自定义')}</span>
            </div>
            <div class="acc-sub">${esc(subParts.join(' · '))}</div>
          </div>
          <span class="cookie-dot ${a.hasCookies ? 'on' : ''}" title="${a.hasCookies ? `已保存 ${a.cookieCount} 条 Cookie` : '暂无 Cookie（打开账号登录后自动捕获）'}"></span>
        </div>`;
    }).join('');
    const countEl = $('#bulkCount');
    if (countEl) {
      countEl.textContent = `已选 ${st.batchSelected.size} 个`;
      countEl.hidden = !st.accountBatchMode;
    }
    const barCount = $('#batchBarCount');
    if (barCount) barCount.textContent = `已选 ${st.batchSelected.size} 个`;
  }

  // ---------------------------------------------------------------- 主区域

  function renderMain(forceWebview) {
    const st = state();
    const acc = currentAccount();
    const emptyBox = $('#accEmpty');
    const browser = $('#accBrowser');
    const header = $('#accBrowserHeader');
    if (!emptyBox || !browser || !header) return;
    if (!acc) {
      header.innerHTML = '';
      browser.hidden = true;
      emptyBox.hidden = false;
      emptyBox.innerHTML = `
        <div class="acc-empty">
          <div class="empty-hero">🌐</div>
          <h2>通用网页登录态保持与多账号工作台</h2>
          <p>支持主流平台预设与<strong>任意自定义网站</strong><br>物理隔离 Session 分区 · 自定义字段 · 灵活分组 · 批量导入导出 · Cookie 工具箱</p>
          <div class="feature-card-grid">
            <button class="feature-card" data-acc-act="add"><div class="fc-ico">➕</div><h3>添加新账号</h3><p>选择平台或输入任意网址，在内嵌浏览器登录并自动捕获 Cookie</p></button>
            <button class="feature-card" data-acc-act="groups"><div class="fc-ico">📁</div><h3>分组管理</h3><p>创建业务分组，精细化管理多矩阵账号</p></button>
            <button class="feature-card" data-acc-act="fields"><div class="fc-ico">🏷️</div><h3>自定义字段模板</h3><p>配置负责人、密码、账号等级等默认字段</p></button>
            <button class="feature-card" data-acc-act="backup"><div class="fc-ico">📥</div><h3>导入与备份</h3><p>全量导入历史 JSON 备份，跨设备快速迁移</p></button>
          </div>
        </div>`;
      $('#accWebviewBox').innerHTML = '';
      st.loadedAccountId = '';
      return;
    }
    emptyBox.hidden = true;
    emptyBox.innerHTML = '';
    browser.hidden = false;
    renderHeader();
    renderDrawer();
    ensureWebview(forceWebview);
  }

  function renderHeader() {
    const header = $('#accBrowserHeader');
    if (!header) return;
    const acc = currentAccount();
    if (!acc) { header.innerHTML = ''; return; }
    const p = platformOf(acc);
    const color = p.iconColor || '#6366f1';
    header.innerHTML = `
      <div class="browser-top-nav">
        <div class="nav-controls-left">
          <button class="icon-btn" data-browser-act="back" title="后退">←</button>
          <button class="icon-btn" data-browser-act="forward" title="前进">→</button>
          <button class="icon-btn" data-browser-act="reload" title="刷新">↻</button>
          <button class="icon-btn" data-browser-act="home" title="回到账号主页 / 登录入口">⌂</button>
          <div class="browser-account-badge">
            <span class="acc-avatar sm" style="background:${esc(color)}22;color:${esc(color)};border-color:${esc(color)}44">${esc(p.iconEmoji || '🌐')}</span>
            <div class="badge-text">
              <div class="web-name-row">
                <span class="web-name">${esc(acc.name)}</span>
                <span class="badge accent">${esc(p.tag || '自定义')}</span>
              </div>
              <div class="web-meta">${esc(groupNameOf(acc))}${acc.phone ? ` · ${esc(acc.phone)}` : ''}${acc.uid ? ` · UID ${esc(acc.uid)}` : ''}${acc.remark ? ` · ${esc(acc.remark)}` : ''} · Cookie ${acc.cookieCount || 0} 条</div>
            </div>
          </div>
        </div>
        <div class="nav-controls-right">
          <button class="btn ghost sm" data-acc-act="popout" title="在独立窗口打开该账号（可多开）">🪟 独立窗口</button>
          <button class="btn ghost sm" data-acc-act="capture" title="立即从当前会话捕获 Cookie 并保存">🍪 捕获Cookie</button>
          <button class="btn ghost sm" data-acc-act="clear-cache" title="清理该账号的缓存与本地存储">🧹 清缓存</button>
          <button class="btn ghost sm ${state().accountDrawer === 'plugins' ? 'active-toggle' : ''}" data-acc-act="drawer-plugins" title="为这个账号启用插件">🧩 插件</button>
          <button class="btn ghost sm ${state().accountDrawer === 'cookie' ? 'active-toggle' : ''}" data-acc-act="drawer-cookie" title="查看 / 编辑 / 粘贴 Cookie">✏️ Cookie</button>
          <button class="btn ghost sm" data-acc-act="edit" title="编辑账号档案">✎ 编辑</button>
          <button class="btn danger sm" data-acc-act="delete" title="删除账号">🗑</button>
        </div>
      </div>
      <div class="acc-subbar">
        ${acc.uid ? `<span class="tag-pill">UID：${esc(acc.uid)}</span>` : ''}
        ${acc.phone ? `<span class="tag-pill">登录账号：${esc(acc.phone)}</span>` : ''}
        ${Object.entries(acc.customFields || {}).map(([k, v]) => `<span class="tag-pill">${esc(k)}：${esc(v)}</span>`).join('')}
        ${acc.remark ? `<span class="tag-pill">备注：${esc(acc.remark)}</span>` : ''}
        <span class="tag-pill dim">${esc(acc.targetUrl || '')}</span>
      </div>`;
  }

  async function ensureWebview(force) {
    const acc = currentAccount();
    const box = $('#accWebviewBox');
    const st = state();
    if (!box) return;
    if (!acc) { box.innerHTML = ''; st.loadedAccountId = ''; return; }
    if (!force && st.loadedAccountId === acc.id && box.querySelector('webview')) return;
    const seq = ++webSeq;
    st.loadedAccountId = acc.id;
    box.innerHTML = '<div class="webview-placeholder"><span class="spinner"></span><span>正在准备隔离会话与登录页面…</span></div>';
    try { await api.browserApplyCookies(acc.id); } catch (e) { /* ignore */ }
    if (seq !== webSeq) return;
    const url = acc.loginUrl || acc.targetUrl;
    const wv = document.createElement('webview');
    wv.setAttribute('partition', `persist:starbox_acct_${acc.id.replace(/[^a-zA-Z0-9_]/g, '_')}`);
    wv.setAttribute('src', url);
    wv.setAttribute('allowpopups', '');
    wv.style.width = '100%';
    wv.style.height = '100%';
    wv.addEventListener('did-start-loading', () => {
      if (seq !== webSeq) return;
      const bar = $('#accWebLoading');
      if (bar) bar.classList.add('on');
      const ph = box.querySelector('.webview-placeholder');
      if (ph) ph.remove();
    });
    wv.addEventListener('did-stop-loading', () => {
      if (seq !== webSeq) return;
      const bar = $('#accWebLoading');
      if (bar) bar.classList.remove('on');
      captureSilently(acc.id);
    });
    wv.addEventListener('did-fail-load', (ev) => {
      if (seq !== webSeq) return;
      if (ev.errorCode === -3) return;
      const bar = $('#accWebLoading');
      if (bar) bar.classList.remove('on');
      if (!box.querySelector('webview')) return;
      let hint = box.querySelector('.webview-fail');
      if (!hint) {
        hint = document.createElement('div');
        hint.className = 'webview-fail';
        hint.innerHTML = `<div>页面加载失败（${esc(ev.errorDescription || '网络不可用')}）</div><div class="hint-sub">可重试，或在当前账号 Cookie 中粘贴登录 Cookie 后点击「保存并注入」</div>`;
        box.appendChild(hint);
      } else {
        hint.firstElementChild.textContent = `页面加载失败（${ev.errorDescription || '网络不可用'}）`;
      }
    });
    wv.addEventListener('did-finish-load', () => {
      const fail = box.querySelector('.webview-fail');
      if (fail) fail.remove();
    });
    box.innerHTML = '';
    box.appendChild(wv);
    st.webview = wv;
  }

  async function captureSilently(id) {
    if (capturing || state().selectedAccountId !== id) return;
    capturing = true;
    try {
      const res = await api.browserCapture(id);
      await SB.loadAccountsState();
      if (state().selectedAccountId === id) {
        renderSide();
        renderHeader();
      }
      if (res && res.count >= 0) { /* 静默更新 */ }
    } catch (e) { /* ignore */ } finally {
      capturing = false;
    }
  }

  async function captureNow(id, showToast) {
    try {
      const res = await api.browserCapture(id);
      await SB.loadAccountsState();
      renderSide();
      renderHeader();
      renderDrawer();
      if (showToast) SB.toast(res.count ? `已捕获并保存 ${res.count} 条 Cookie` : '当前会话没有 Cookie，请先在页面中完成登录', res.count ? 'success' : 'info');
    } catch (err) {
      if (showToast) SB.toast('捕获失败：' + ((err && err.message) || err), 'error');
    }
  }

  // ---------------------------------------------------------------- 抽屉

  function renderDrawer() {
    const drawer = $('#accDrawer');
    if (!drawer) return;
    const acc = currentAccount();
    const mode = state().accountDrawer;
    if (!acc || !mode) { drawer.hidden = true; drawer.innerHTML = ''; return; }
    drawer.hidden = false;
    if (mode === 'plugins') renderPluginDrawer(drawer, acc);
    else if (mode === 'cookie') renderCookieDrawer(drawer, acc);
  }

  function renderPluginDrawer(drawer, acc) {
    const installed = state().plugins.filter((p) => p.installed);
    const bound = new Set(acc.pluginIds || []);
    drawer.innerHTML = `
      <div class="drawer-head">
        <div><strong>🧩 窗口插件</strong><div class="drawer-sub">勾选 = 在这个账号窗口启用；保存后立即写入账号档案</div></div>
        <button class="icon-btn" data-drawer-act="close">✕</button>
      </div>
      <div class="drawer-body">
        ${installed.length ? installed.map((p) => `
          <label class="drawer-plugin-row">
            <input type="checkbox" data-plugin-check value="${esc(p.id)}" ${bound.has(p.id) ? 'checked' : ''} />
            ${SB.pluginIconHtml(p, 'sm')}
            <span class="dp-info"><b>${esc(p.name)}</b><small>${esc(p.id)}</small></span>
          </label>`).join('') : '<p class="drawer-empty">还没有安装任何插件，去插件中心安装后再来绑定。</p>'}
      </div>
      <div class="drawer-foot">
        <button class="btn primary sm" data-drawer-act="save-plugins">保存绑定</button>
        <button class="btn ghost sm" data-drawer-act="open-market">打开插件中心</button>
      </div>`;
  }

  async function renderCookieDrawer(drawer, acc) {
    drawer.innerHTML = `
      <div class="drawer-head">
        <div><strong>✏️ Cookie 编辑</strong><div class="drawer-sub">支持 Cookie 请求头（a=1; b=2）、JSON 数组/对象、Netscape 格式</div></div>
        <button class="icon-btn" data-drawer-act="close">✕</button>
      </div>
      <div class="drawer-body">
        <div class="drawer-hint">保存后会写入账号档案并注入该账号的隔离会话；清空会同时清理本地保存的 Cookie。</div>
        <textarea class="drawer-textarea" id="cookieEditInput" placeholder="粘贴或编辑 Cookie…" spellcheck="false">正在读取…</textarea>
        <div class="drawer-parse" id="cookieParseHint"></div>
      </div>
      <div class="drawer-foot">
        <button class="btn primary sm" data-drawer-act="save-cookie">保存并注入</button>
        <button class="btn ghost sm" data-drawer-act="parse-cookie">解析预览</button>
        <button class="btn danger sm" data-drawer-act="clear-cookie">清空 Cookie</button>
      </div>`;
    const area = drawer.querySelector('#cookieEditInput');
    try {
      const list = await api.getCookies([acc.id]);
      const item = (list && list[0]) || { cookies: [], cookieHeader: '' };
      const cookies = item.cookies || [];
      area.value = cookies.length ? cookies.map((c) => `${c.name}=${c.value}`).join('; ') : (item.cookieHeader || '');
      updateParseHint(drawer, item.cookies || [], item.cookieHeader || '');
      area.addEventListener('input', () => updateParseHint(drawer, core.parseCookieInput(area.value), ''));
    } catch (e) {
      area.value = '';
      const hint = drawer.querySelector('#cookieParseHint');
      if (hint) hint.textContent = '读取 Cookie 失败：' + ((e && e.message) || e);
    }
  }

  function updateParseHint(drawer, cookies, header) {
    const hint = drawer.querySelector('#cookieParseHint');
    if (!hint) return;
    const list = cookies || [];
    if (!list.length) { hint.textContent = '未解析到 Cookie'; return; }
    const h = header || core.cookieHeaderFrom(list);
    hint.innerHTML = `<span class="badge success">解析到 ${list.length} 条 Cookie</span><div class="parse-preview">${esc(h.length > 220 ? h.slice(0, 220) + '…' : h)}</div>`;
  }

  // ---------------------------------------------------------------- 交互

  function selectAccount(id) {
    const st = state();
    if (st.selectedAccountId === id && st.loadedAccountId === id) return;
    st.selectedAccountId = id;
    st.accountDrawer = '';
    renderSide();
    renderMain();
  }

  function onClick(ev) {
    const groupTab = ev.target.closest('[data-group-tab]');
    if (groupTab) {
      state().accountGroup = groupTab.dataset.groupTab;
      renderSide();
      return;
    }
    const browserAct = ev.target.closest('[data-browser-act]');
    if (browserAct) {
      const wv = state().webview;
      const acc = currentAccount();
      const act = browserAct.dataset.browserAct;
      if (wv) {
        try {
          if (act === 'back' && wv.canGoBack()) wv.goBack();
          if (act === 'forward' && wv.canGoForward()) wv.goForward();
          if (act === 'reload') wv.reload();
          if (act === 'home' && acc) wv.loadURL(acc.loginUrl || acc.targetUrl);
        } catch (e) { SB.toast('浏览器操作失败：' + (e.message || e), 'error'); }
      }
      return;
    }
    const drawerAct = ev.target.closest('[data-drawer-act]');
    if (drawerAct) {
      handleDrawerAction(drawerAct.dataset.drawerAct).catch((err) => SB.toast(err.message || String(err), 'error'));
      return;
    }
    const item = ev.target.closest('.acc-item');
    if (item) {
      const id = item.dataset.accId;
      if (state().accountBatchMode) {
        const set = state().batchSelected;
        if (set.has(id)) set.delete(id); else set.add(id);
        renderAccountList();
      } else {
        hideCtxMenu();
        selectAccount(id);
      }
      return;
    }
    const actBtn = ev.target.closest('[data-acc-act]');
    if (actBtn) {
      handleAction(actBtn.dataset.accAct).catch((err) => SB.toast((err && err.message) || String(err), 'error'));
    }
  }

  function onInput(ev) {
    if (ev.target && ev.target.id === 'accSearch') {
      state().accountQuery = ev.target.value;
      renderAccountList();
    }
    if (ev.target && ev.target.id === 'cookieEditInput') {
      const drawer = $('#accDrawer');
      if (drawer) updateParseHint(drawer, core.parseCookieInput(ev.target.value), '');
    }
  }

  function onChange() { /* 预留 */ }

  async function handleDrawerAction(act) {
    const acc = currentAccount();
    if (!acc) return;
    const drawer = $('#accDrawer');
    if (act === 'close') {
      state().accountDrawer = '';
      renderDrawer();
      renderHeader();
      return;
    }
    if (act === 'open-market') {
      state().accountDrawer = '';
      renderHeader();
      renderDrawer();
      SB.switchView('market');
      return;
    }
    if (act === 'save-plugins') {
      const ids = $$('[data-plugin-check]:checked', drawer).map((el) => el.value);
      await api.updateAccount(acc.id, { pluginIds: ids });
      await SB.loadAccountsState();
      SB.toast(`已为账号「${acc.name}」保存 ${ids.length} 个窗口插件`, 'success');
      renderHeader();
      return;
    }
    if (act === 'parse-cookie') {
      const text = drawer.querySelector('#cookieEditInput').value;
      updateParseHint(drawer, core.parseCookieInput(text), '');
      return;
    }
    if (act === 'save-cookie') {
      const text = drawer.querySelector('#cookieEditInput').value;
      if (!text.trim()) { SB.toast('请输入 Cookie 内容', 'error'); return; }
      const meta = await api.setCookiesInput(acc.id, text);
      await SB.loadAccountsState();
      SB.toast(`Cookie 已保存并注入会话（${meta.cookieCount} 条）`, 'success');
      state().accountDrawer = '';
      renderSide();
      renderHeader();
      renderDrawer();
      // Cookie 注入后刷新当前页面
      const wv = state().webview;
      if (wv) { try { wv.reload(); } catch (e) { /* ignore */ } }
      return;
    }
    if (act === 'clear-cookie') {
      if (!(await SB.confirm(`确定清空账号「${acc.name}」保存的 Cookie 吗？`, { danger: true, okText: '清空' }))) return;
      await api.clearCookies(acc.id);
      await SB.loadAccountsState();
      SB.toast('已清空该账号 Cookie', 'success');
      state().accountDrawer = '';
      renderSide();
      renderHeader();
      renderDrawer();
    }
  }

  async function handleAction(act) {
    const st = state();
    const acc = currentAccount();
    if (act === 'add') { openAccountForm(null); return; }
    if (act === 'groups') { openGroupsModal(); return; }
    if (act === 'platforms') { openPlatformsModal(); return; }
    if (act === 'fields') { openFieldTemplatesModal(); return; }
    if (act === 'import') { openBatchImportModal(); return; }
    if (act === 'backup') { openBackupModal(); return; }
    if (act === 'cookie-toolbox') { openCookieToolboxModal(); return; }
    if (act === 'export-accounts') { openExportAccountsModal(st.batchSelected.size ? [...st.batchSelected] : null); return; }
    if (act === 'copy-group-cookies') { await copyGroupCookies(); return; }

    // 批量
    if (act === 'batch-toggle') {
      st.accountBatchMode = !st.accountBatchMode;
      st.batchSelected = new Set();
      renderSide();
      return;
    }
    if (act === 'batch-exit') { st.accountBatchMode = false; st.batchSelected = new Set(); renderSide(); return; }
    if (act === 'batch-select-all') {
      st.batchSelected = new Set(visibleAccounts().map((a) => a.id));
      renderAccountList();
      return;
    }
    if (act === 'batch-clear') { st.batchSelected = new Set(); renderAccountList(); return; }
    if (act.startsWith('batch-')) {
      const ids = [...st.batchSelected];
      if (act === 'batch-select-all' || act === 'batch-clear' || act === 'batch-exit') return;
      if (!ids.length) { SB.toast('请先勾选账号', 'info'); return; }
      if (act === 'batch-move') return openMoveGroupModal(ids);
      if (act === 'batch-export-cookie') return exportCartCookies(ids);
      if (act === 'batch-export-accounts') return openExportAccountsModal(ids);
      if (act === 'batch-open') {
        for (const id of ids) {
          try { await api.browserOpenWindow(id); } catch (e) { /* ignore */ }
        }
        SB.toast(`已在独立窗口打开 ${ids.length} 个账号`, 'success');
        return;
      }
      if (act === 'batch-plugin') return openBatchPluginModal(ids);
      if (act === 'batch-cache') {
        await api.clearAccountCache(ids);
        SB.toast(`已清理 ${ids.length} 个账号的缓存`, 'success');
        return;
      }
      if (act === 'batch-delete') {
        if (!(await SB.confirm(`确定要删除所选 ${ids.length} 个账号吗？删除后不可恢复。`, { danger: true, okText: '删除' }))) return;
        const n = await api.deleteAccounts(ids);
        st.batchSelected = new Set();
        if (ids.includes(st.selectedAccountId)) { st.selectedAccountId = ''; st.loadedAccountId = ''; }
        await SB.loadAccountsState();
        st.accountBatchMode = false;
        renderSide();
        renderMain();
        SB.toast(`已删除 ${n} 个账号`, 'success');
        return;
      }
    }

    if (!acc) return;
    if (act === 'popout') {
      await api.browserOpenWindow(acc.id);
      SB.toast('已在独立窗口打开该账号', 'success');
      return;
    }
    if (act === 'capture') { await captureNow(acc.id, true); return; }
    if (act === 'clear-cache') {
      if (!(await SB.confirm(`确定清理账号「${acc.name}」的页面缓存吗？Cookie 不会被清除。`, { okText: '清理' }))) return;
      await api.browserClear(acc.id);
      SB.toast('缓存已清理', 'success');
      return;
    }
    if (act === 'drawer-plugins') {
      st.accountDrawer = st.accountDrawer === 'plugins' ? '' : 'plugins';
      renderHeader();
      renderDrawer();
      return;
    }
    if (act === 'drawer-cookie') {
      st.accountDrawer = st.accountDrawer === 'cookie' ? '' : 'cookie';
      renderHeader();
      renderDrawer();
      return;
    }
    if (act === 'edit') { openAccountForm(acc); return; }
    if (act === 'delete') {
      if (!(await SB.confirm(`确定要删除账号「${acc.name}」吗？其本地 Cookie 与会话缓存也会一并清理。`, { danger: true, okText: '删除' }))) return;
      await api.deleteAccount(acc.id);
      st.selectedAccountId = '';
      st.loadedAccountId = '';
      st.accountDrawer = '';
      await SB.loadAccountsState();
      renderSide();
      renderMain();
      SB.toast('账号已删除', 'success');
    }
  }

  // ---------------------------------------------------------------- 复制/导出/批量

  async function copyGroupCookies() {
    const list = visibleAccounts(true);
    if (!list.length) { SB.toast('当前分组没有账号', 'info'); return; }
    const data = await api.getCookies(list.map((a) => a.id));
    const map = new Map((data || []).map((d) => [d.id, d]));
    const withCookies = list.map((a) => Object.assign({}, a, { cookies: (map.get(a.id) || {}).cookies || [] }));
    const text = core.formatCookieOutput(withCookies, 'header', { groupNameOf });
    if (!text.trim()) { SB.toast('这些账号还没有 Cookie，请先打开账号登录', 'info'); return; }
    SB.copyText(text, `已复制 ${list.length} 个账号的 Cookie`);
  }

  async function exportCartCookies(ids) {
    const list = state().accounts.filter((a) => ids.includes(a.id));
    const data = await api.getCookies(ids);
    const map = new Map((data || []).map((d) => [d.id, d]));
    const withCookies = list.map((a) => Object.assign({}, a, { cookies: (map.get(a.id) || {}).cookies || [] }));
    const text = core.formatCookieOutput(withCookies, 'cookie-phone', { groupNameOf });
    if (!text.trim()) { SB.toast('所选账号还没有 Cookie', 'info'); return; }
    await SB.saveText(`cookies-${dateStamp()}.txt`, text, { title: '导出 Cookie', filters: [{ name: '文本文件', extensions: ['txt'] }] });
  }

  function openMoveGroupModal(ids) {
    const st = state();
    const html = `
      <p class="modal-desc">将所选 ${ids.length} 个账号移动到：</p>
      <label class="form-field"><span>目标分组</span>
        <select id="moveGroupSelect">${st.groups.map((g) => `<option value="${esc(g.id)}">${esc(g.icon || '📁')} ${esc(g.name)}</option>`).join('')}</select>
      </label>
      <div class="inline-add"><input id="moveNewGroupName" type="text" placeholder="或新建分组名称" /><button class="btn ghost sm" type="button" id="moveNewGroupBtn">新建并移动</button></div>`;
    SB.dialog.open({
      title: '📁 更换账号所属分组',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '移动', cls: 'primary', onClick: async (close, card) => {
          const gid = SB.field(card, '#moveGroupSelect');
          const n = await api.moveAccountsToGroup(ids, gid);
          await SB.loadAccountsState();
          SB.toast(`已移动 ${n} 个账号`, 'success');
          state().batchSelected = new Set();
          renderSide();
        } }
      ],
      onMount(card) {
        card.querySelector('#moveNewGroupBtn').addEventListener('click', async () => {
          const name = SB.field(card, '#moveNewGroupName');
          if (!name) { SB.toast('请输入新分组名称', 'error'); return; }
          try {
            const g = await api.addGroup({ name });
            await api.moveAccountsToGroup(ids, g.id);
            await SB.loadAccountsState();
            SB.toast(`已新建分组并移动 ${ids.length} 个账号`, 'success');
            SB.dialog.close();
            state().batchSelected = new Set();
            renderSide();
          } catch (e) { SB.toast(e.message || String(e), 'error'); }
        });
      }
    });
  }

  function openBatchPluginModal(ids) {
    const installed = state().plugins.filter((p) => p.installed);
    if (!installed.length) { SB.toast('还没有安装任何插件', 'info'); return; }
    const accounts = state().accounts.filter((a) => ids.includes(a.id));
    const common = installed.filter((p) => accounts.every((a) => (a.pluginIds || []).includes(p.id))).map((p) => p.id);
    const html = `
      <p class="modal-desc">为所选的 ${ids.length} 个账号批量绑定窗口插件（会覆盖这些账号原有的插件绑定）：</p>
      <div class="check-list">
        ${installed.map((p) => `<label class="check-row"><input type="checkbox" data-bp-check value="${esc(p.id)}" ${common.includes(p.id) ? 'checked' : ''} /><span><b>${esc(p.name)}</b><small>${esc(p.id)}</small></span></label>`).join('')}
      </div>`;
    SB.dialog.open({
      title: '🧩 批量绑定插件',
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '应用绑定', cls: 'primary', onClick: async (close, card) => {
          const pluginIds = $$('[data-bp-check]:checked', card).map((el) => el.value);
          for (const a of accounts) {
            try { await api.updateAccount(a.id, { pluginIds }); } catch (e) { /* ignore */ }
          }
          await SB.loadAccountsState();
          renderSide();
          renderHeader();
          SB.toast(`已为 ${accounts.length} 个账号绑定 ${pluginIds.length} 个插件`, 'success');
        } }
      ]
    });
  }

  // ---------------------------------------------------------------- 账号表单

  function openAccountForm(account) {
    const isEdit = !!account;
    const st = state();
    if (!st.platforms.length) { SB.toast('平台库尚未加载', 'error'); return; }
    let selectedPlatform = account ? account.platform : (st.platforms.find((p) => p.id === 'douyin_creator') || st.platforms[0]).id;
    const defaultGroupId = account ? account.groupId : (st.accountGroup !== 'all' ? st.accountGroup : 'default');
    const groupOptions = st.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === defaultGroupId ? 'selected' : ''}>${esc(g.icon || '📁')} ${esc(g.name)}</option>`).join('');
    const initialFields = account ? Object.entries(account.customFields || {}) : (st.fieldTemplates || []).map((k) => [k, '']);
    const html = `
      <div class="form-section">
        <div class="form-label-row"><span>选择目标平台或预设</span><button class="btn ghost sm" type="button" id="formOpenPlatforms">＋ 自定义添加平台</button></div>
        <div class="platform-grid" id="formPlatformGrid">
          ${st.platforms.map((p) => `<button type="button" class="platform-card ${p.id === selectedPlatform ? 'active' : ''}" data-platform-key="${esc(p.id)}"><span class="plat-emoji">${esc(p.iconEmoji || '🌐')}</span><span class="plat-name">${esc(p.name)}</span></button>`).join('')}
        </div>
      </div>
      <div class="form-grid-2">
        <label class="form-field"><span>账号名称</span><input id="formName" type="text" value="${esc(account ? account.name : '')}" placeholder="输入账号名称（留空自动生成）" /></label>
        <label class="form-field"><span>所属分组 *</span><select id="formGroup">${groupOptions}</select></label>
      </div>
      <label class="form-field"><span>目标网址 / 登录入口 *</span><input id="formUrl" type="text" value="${esc(account ? account.targetUrl : '')}" placeholder="https://..." /></label>
      <div class="form-grid-2">
        <label class="form-field"><span>登录账号 / 手机号</span><input id="formPhone" type="text" value="${esc(account ? account.phone : '')}" placeholder="用于导出与搜索" /></label>
        <label class="form-field"><span>UID</span><input id="formUid" type="text" value="${esc(account ? account.uid : '')}" placeholder="平台 UID（可选）" /></label>
      </div>
      <label class="form-field"><span>备注</span><input id="formRemark" type="text" value="${esc(account ? account.remark : '')}" placeholder="账号用途、负责人等备注" /></label>
      <div class="form-section">
        <div class="form-label-row"><span>自定义字段</span><button class="btn ghost sm" type="button" id="formAddField">＋ 添加字段</button></div>
        <div id="formCustomFields" class="cf-list"></div>
        <div class="suggest-row" id="formSuggestRow">
          <span class="suggest-label">常用推荐：</span>
          ${(st.suggestedFields || []).map((s) => `<button type="button" class="chip" data-suggest-field="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
      </div>`;
    SB.dialog.open({
      title: isEdit ? '✏️ 编辑账号档案与自定义字段' : '➕ 添加网页账号',
      subtitle: '账号资料保存在本地；登录在账号内嵌浏览器中完成并自动捕获 Cookie',
      size: 'lg',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: isEdit ? '保存修改' : '添加账号', cls: 'primary', onClick: async (close, card) => {
          const cfBox = card.querySelector('#formCustomFields');
          const customFields = {};
          cfBox.querySelectorAll('[data-cf-row]').forEach((row) => {
            const k = row.querySelector('[data-cf-key]').value.trim();
            const v = row.querySelector('[data-cf-val]').value;
            if (k) customFields[k] = v;
          });
          const payload = {
            platform: selectedPlatform,
            name: SB.field(card, '#formName'),
            targetUrl: SB.field(card, '#formUrl'),
            groupId: SB.field(card, '#formGroup'),
            phone: SB.field(card, '#formPhone'),
            uid: SB.field(card, '#formUid'),
            remark: SB.field(card, '#formRemark'),
            customFields
          };
          if (!payload.targetUrl) { SB.toast('请输入目标网址或登录入口 URL', 'error'); return false; }
          if (isEdit) {
            await api.updateAccount(account.id, payload);
            await SB.loadAccountsState();
            SB.toast('账号已更新', 'success');
            renderSide();
            renderHeader();
            renderDrawer();
          } else {
            const meta = await api.addAccount(payload);
            await SB.loadAccountsState();
            SB.toast('账号已添加，点开账号即可在页面里登录', 'success');
            state().accountGroup = 'all';
            state().selectedAccountId = meta.id;
            state().accountDrawer = '';
            renderSide();
            renderMain();
          }
        } }
      ],
      onMount(card) {
        const grid = card.querySelector('#formPlatformGrid');
        grid.addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-platform-key]');
          if (!btn) return;
          const p = st.platforms.find((x) => x.id === btn.dataset.platformKey);
          if (!p) return;
          selectedPlatform = p.id;
          grid.querySelectorAll('.platform-card').forEach((c) => c.classList.toggle('active', c === btn));
          const urlInput = card.querySelector('#formUrl');
          if (!isEdit && p.id !== 'custom' && p.url) urlInput.value = p.url;
          if (isEdit && p.id !== 'custom' && p.url && (urlInput.value === '' || urlInput.value === 'https://www.baidu.com')) urlInput.value = p.url;
          const nameInput = card.querySelector('#formName');
          if (nameInput) nameInput.placeholder = `例如：${p.tag || '账号'}主号01`;
        });
        const cfBox = card.querySelector('#formCustomFields');
        const addRow = (k = '', v = '') => {
          const row = document.createElement('div');
          row.className = 'cf-row';
          row.dataset.cfRow = '1';
          row.innerHTML = `<input data-cf-key type="text" placeholder="字段名" value="${esc(k)}" /><input data-cf-val type="text" placeholder="字段值" value="${esc(v)}" /><button type="button" class="btn ghost sm" data-cf-del>删除</button>`;
          cfBox.appendChild(row);
        };
        initialFields.forEach(([k, v]) => addRow(k, v));
        if (!initialFields.length) addRow('', '');
        card.querySelector('#formAddField').addEventListener('click', () => addRow('', ''));
        cfBox.addEventListener('click', (ev) => {
          const del = ev.target.closest('[data-cf-del]');
          if (del) del.closest('[data-cf-row]').remove();
        });
        card.querySelector('#formSuggestRow').addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-suggest-field]');
          if (!btn) return;
          const key = btn.dataset.suggestField;
          const exists = [...cfBox.querySelectorAll('[data-cf-key]')].some((i) => i.value.trim() === key);
          if (!exists) addRow(key, '');
        });
        card.querySelector('#formOpenPlatforms').addEventListener('click', () => openPlatformsModal());
      }
    });
  }

  // ---------------------------------------------------------------- 分组 / 平台 / 字段模板

  function openGroupsModal() {
    const st = state();
    const html = `
      <div class="manage-list">
        ${st.groups.map((g) => `
          <div class="manage-row" data-group-id="${esc(g.id)}">
            <input data-g-icon type="text" class="icon-input" value="${esc(g.icon || '📁')}" maxlength="4" />
            <input data-g-name type="text" value="${esc(g.name)}" ${g.id === 'default' ? 'disabled' : ''} />
            <input data-g-color type="color" value="${esc(g.color || '#7c6cff')}" />
            <span class="manage-count">${g.count || 0} 个账号</span>
            <button class="btn ghost sm" data-g-save ${g.id === 'default' ? 'disabled' : ''}>保存</button>
            <button class="btn danger sm" data-g-del ${g.id === 'default' ? 'disabled' : ''}>删除</button>
          </div>`).join('')}
      </div>
      <div class="manage-add">
        <input id="newGroupIcon" type="text" class="icon-input" value="📁" maxlength="4" />
        <input id="newGroupName" type="text" placeholder="输入新分组名称" />
        <input id="newGroupColor" type="color" value="#22d3ee" />
        <button class="btn primary sm" id="btnAddGroup">添加分组</button>
      </div>
      <p class="modal-desc" style="margin-bottom:0">删除分组后，组内账号会自动移入「默认分组」，账号本身不会被删除。</p>`;
    SB.dialog.open({
      title: '📁 分组管理体系',
      size: 'md',
      html,
      actions: [{ label: '完成', cls: 'primary' }],
      onMount(card) {
        card.querySelector('.manage-list').addEventListener('click', async (ev) => {
          const row = ev.target.closest('[data-group-id]');
          if (!row) return;
          const id = row.dataset.groupId;
          try {
            if (ev.target.closest('[data-g-save]')) {
              await api.updateGroup(id, {
                name: row.querySelector('[data-g-name]').value.trim(),
                color: row.querySelector('[data-g-color]').value,
                icon: row.querySelector('[data-g-icon]').value.trim()
              });
              await SB.loadAccountsState();
              renderSide();
              renderHeader();
              openGroupsModal();
              SB.toast('分组已保存', 'success');
            }
            if (ev.target.closest('[data-g-del]')) {
              if (!(await SB.confirm('确定删除该分组吗？组内账号将移入默认分组。', { danger: true, okText: '删除' }))) return;
              await api.deleteGroup(id);
              await SB.loadAccountsState();
              if (state().accountGroup === id) state().accountGroup = 'all';
              renderSide();
              openGroupsModal();
              SB.toast('分组已删除', 'success');
            }
          } catch (e) { SB.toast(e.message || String(e), 'error'); }
        });
        card.querySelector('#btnAddGroup').addEventListener('click', async () => {
          const name = SB.field(card, '#newGroupName');
          if (!name) { SB.toast('请输入分组名称', 'error'); return; }
          try {
            await api.addGroup({ name, color: card.querySelector('#newGroupColor').value, icon: card.querySelector('#newGroupIcon').value.trim() || '📁' });
            await SB.loadAccountsState();
            renderSide();
            openGroupsModal();
            SB.toast('分组已创建', 'success');
          } catch (e) { SB.toast(e.message || '创建失败', 'error'); }
        });
      }
    });
  }

  function openPlatformsModal() {
    const st = state();
    const html = `
      <div class="manage-list platform-manage-list">
        ${st.platforms.map((p) => `
          <div class="manage-row" data-platform-id="${esc(p.id)}">
            <span class="plat-emoji-lg" style="color:${esc(p.iconColor || '#6366f1')}">${esc(p.iconEmoji || '🌐')}</span>
            <div class="manage-plat-info">
              <b>${esc(p.name)}</b>
              <small>${esc(p.tag || '')} · ${esc(p.url || '')}</small>
            </div>
            ${p.isCustom ? `<button class="btn danger sm" data-p-del>删除</button>` : '<span class="muted">系统预设</span>'}
          </div>`).join('')}
      </div>
      <div class="manage-add platform-add">
        <input id="newPlatEmoji" type="text" class="icon-input" value="🌐" maxlength="4" />
        <input id="newPlatName" type="text" placeholder="平台名称（如：我的工作台）" />
        <input id="newPlatTag" type="text" placeholder="短标签（4字内）" style="max-width:110px" />
        <input id="newPlatUrl" type="text" placeholder="https://..." />
        <input id="newPlatColor" type="color" value="#0ea5e9" />
        <button class="btn primary sm" id="btnAddPlatform">添加平台</button>
      </div>
      <p class="modal-desc" style="margin-bottom:0">自定义平台会出现在「添加账号」的平台九宫格中，可随时删除。</p>`;
    SB.dialog.open({
      title: '🌐 目标平台库与自定义管理',
      size: 'md',
      html,
      actions: [{ label: '完成', cls: 'primary' }],
      onMount(card) {
        card.querySelector('.platform-manage-list').addEventListener('click', async (ev) => {
          if (!ev.target.closest('[data-p-del]')) return;
          const row = ev.target.closest('[data-platform-id]');
          const id = row.dataset.platformId;
          if (!(await SB.confirm('确定从平台库删除该自定义平台吗？', { danger: true, okText: '删除' }))) return;
          try {
            await api.deletePlatform(id);
            await SB.loadAccountsState();
            openPlatformsModal();
            SB.toast('平台已删除', 'success');
          } catch (e) { SB.toast(e.message || String(e), 'error'); }
        });
        card.querySelector('#btnAddPlatform').addEventListener('click', async () => {
          const name = SB.field(card, '#newPlatName');
          const url = SB.field(card, '#newPlatUrl');
          if (!name) { SB.toast('请输入平台名称', 'error'); return; }
          if (!url) { SB.toast('请输入平台网址', 'error'); return; }
          try {
            await api.addPlatform({
              name, tag: SB.field(card, '#newPlatTag') || name.slice(0, 4), url,
              iconEmoji: card.querySelector('#newPlatEmoji').value.trim() || '🌐',
              iconColor: card.querySelector('#newPlatColor').value
            });
            await SB.loadAccountsState();
            openPlatformsModal();
            SB.toast('平台已添加到平台库', 'success');
          } catch (e) { SB.toast(e.message || '添加失败', 'error'); }
        });
      }
    });
  }

  function openFieldTemplatesModal() {
    let draft = (state().fieldTemplates || []).slice();
    const suggested = state().suggestedFields || [];
    const renderList = (card) => {
      const box = card.querySelector('#ftList');
      box.innerHTML = draft.length ? draft.map((k, i) => `<span class="ft-chip">${esc(k)} <button type="button" data-ft-remove="${i}" title="移除">×</button></span>`).join('') : '<span class="muted">暂无默认字段，添加后会在新建账号时自动填充</span>';
    };
    const html = `
      <p class="modal-desc">默认字段模板会在每次「添加账号」时自动预填到自定义字段中，适合放负责人、账号密码、账号等级等常用字段。</p>
      <div class="form-label-row"><span>当前模板字段</span></div>
      <div class="ft-list" id="ftList"></div>
      <div class="inline-add">
        <input id="ftNewName" type="text" placeholder="输入字段名，例如：负责人" />
        <button class="btn ghost sm" type="button" id="ftAddBtn">添加到模板</button>
      </div>
      <div class="form-label-row" style="margin-top:16px"><span>常用推荐（点击添加）</span></div>
      <div class="suggest-row" id="ftSuggest">
        ${suggested.map((s) => `<button type="button" class="chip" data-ft-suggest="${esc(s)}">＋ ${esc(s)}</button>`).join('')}
      </div>`;
    SB.dialog.open({
      title: '🏷️ 默认自定义字段模板',
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '保存模板', cls: 'primary', onClick: async (close, card) => {
          const saved = await api.saveFieldTemplates(draft);
          await SB.loadAccountsState();
          SB.toast(`已保存 ${saved.length} 个默认字段`, 'success');
        } }
      ],
      onMount(card) {
        renderList(card);
        const add = (key) => {
          const k = String(key || '').trim();
          if (!k) return;
          if (draft.includes(k)) { SB.toast('该字段已在模板中', 'info'); return; }
          draft.push(k);
          renderList(card);
        };
        card.querySelector('#ftAddBtn').addEventListener('click', () => {
          const input = card.querySelector('#ftNewName');
          add(input.value);
          input.value = '';
        });
        card.querySelector('#ftList').addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-ft-remove]');
          if (!btn) return;
          draft.splice(Number(btn.dataset.ftRemove), 1);
          renderList(card);
        });
        card.querySelector('#ftSuggest').addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-ft-suggest]');
          if (btn) add(btn.dataset.ftSuggest);
        });
      }
    });
  }

  // ---------------------------------------------------------------- 批量导入

  function openBatchImportModal() {
    let preview = null;
    const html = `
      <p class="modal-desc">支持从 Excel / 表格复制的制表符文本、CSV 文件。<br>表头推荐：<b>账号名、平台、网址、分组、备注、手机号、UID</b>；其余列会自动作为自定义字段；分组不存在时会自动创建。</p>
      <div class="row-gap">
        <button class="btn ghost sm" type="button" id="biPickFile">📂 选择 CSV / TXT 文件</button>
        <button class="btn ghost sm" type="button" id="biFillSample">填入示例</button>
      </div>
      <textarea id="biText" class="code-textarea" rows="7" spellcheck="false" placeholder="账号名	平台	网址	分组	备注	手机号	UID&#10;抖音主号	抖音	https://creator.douyin.com/	默认分组	主运营	13800000000	10001"></textarea>
      <div id="biPreview" class="bi-preview"><p class="muted">粘贴表格或选择文件后，这里会显示导入预览</p></div>`;
    SB.dialog.open({
      title: '批量导入账号',
      subtitle: '粘贴表格 / CSV、自动识别列并预览统计',
      size: 'lg',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '确认导入', cls: 'primary', onClick: async (close, card) => {
          if (!preview || !preview.validCount) throw new Error('没有可导入的有效账号，请检查内容');
          const stForPreview = { accounts: state().accounts, customPlatforms: state().platforms.filter((p) => p.isCustom) };
          const fresh = core.buildImportPreview(card.querySelector('#biText').value, stForPreview);
          const entries = fresh.entries.filter((e) => e.valid).map((e) => ({
            name: e.name, platform: e.platform, targetUrl: e.targetUrl, loginUrl: e.loginUrl,
            groupName: e.groupName, remark: e.remark, phone: e.phone, uid: e.uid, customFields: e.customFields
          }));
          if (!entries.length) throw new Error('没有可导入的有效账号');
          const res = await api.batchAddAccounts(entries);
          await SB.loadAccountsState();
          renderSide();
          const skipText = res.skipped && res.skipped.length ? `，跳过 ${res.skipped.length} 个` : '';
          SB.toast(`批量导入完成：成功 ${res.imported} 个${skipText}`, 'success', 4500);
        } }
      ],
      onMount(card) {
        const ta = card.querySelector('#biText');
        const box = card.querySelector('#biPreview');
        const update = () => {
          const text = ta.value;
          if (!text.trim()) { preview = null; box.innerHTML = '<p class="muted">粘贴表格或选择文件后，这里会显示导入预览</p>'; return; }
          const stForPreview = { accounts: state().accounts, customPlatforms: state().platforms.filter((p) => p.isCustom) };
          preview = core.buildImportPreview(text, stForPreview);
          if (!preview.entries.length) { box.innerHTML = '<p class="muted">没有解析到可导入的账号行，请检查是否包含表头与数据</p>'; return; }
          const shown = preview.entries.slice(0, 30);
          box.innerHTML = `
            <div class="bi-stats">
              <span class="badge success">有效 ${preview.validCount}</span>
              <span class="badge warn">重复 ${preview.duplicateCount}</span>
              <span class="badge danger">无效 ${preview.invalidCount}</span>
              <span class="muted">共解析 ${preview.entries.length} 行${preview.entries.length > 30 ? '（下方仅预览前 30 行）' : ''}</span>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>状态</th><th>账号名</th><th>平台</th><th>网址</th><th>分组</th><th>手机号</th><th>原因</th></tr></thead>
                <tbody>
                  ${shown.map((e) => `<tr class="${e.valid ? '' : 'row-invalid'}"><td>${e.valid ? '✅ 可导入' : (e.duplicate ? '⚠️ 重复' : '❌ 无效')}</td><td>${esc(e.name)}</td><td>${esc(e.platformTag || e.platformName)}</td><td class="cell-url">${esc(e.targetUrl)}</td><td>${esc(e.groupName || '默认分组')}</td><td>${esc(e.phone)}</td><td>${esc(e.reason || '')}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>`;
        };
        let timer = null;
        ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 120); });
        card.querySelector('#biPickFile').addEventListener('click', async () => {
          const f = await SB.openText({ title: '选择批量导入文件', filters: [{ name: 'CSV / 文本', extensions: ['csv', 'txt', 'tsv'] }, { name: '所有文件', extensions: ['*'] }] });
          if (f) { ta.value = f.content; update(); }
        });
        card.querySelector('#biFillSample').addEventListener('click', () => {
          const groups = state().groups;
          const g = groups[0] ? groups[0].name : '默认分组';
          ta.value = `账号名\t平台\t网址\t分组\t备注\t手机号\tUID\n抖音主号\t抖音\thttps://creator.douyin.com/\t${g}\t示例账号\t13800000000\t10001\nB站主号\tB站\thttps://member.bilibili.com/platform/home\t${g}\t示例账号\t13800000001\t10002`;
          update();
        });
      }
    });
  }

  // ---------------------------------------------------------------- 导出账号 / Cookie 工具箱

  function openExportAccountsModal(preselectedIds) {
    const st = state();
    const hasSel = Array.isArray(preselectedIds) && preselectedIds.length > 0;
    const html = `
      <p class="modal-desc">账号清单格式只导出白名单字段（不包含自定义字段与密码）；带 Cookie 的格式仅在明确选择时生成。</p>
      <div class="form-grid-2">
        <label class="form-field"><span>导出范围</span>
          <select id="expScope">
            ${hasSel ? `<option value="selected">已勾选的 ${preselectedIds.length} 个账号</option>` : ''}
            <option value="group">当前分组${st.accountGroup === 'all' ? '（全部账号）' : ''}</option>
            <option value="filtered">当前搜索筛选结果（${visibleAccounts().length} 个）</option>
            <option value="all">全部账号（${st.accounts.length} 个）</option>
          </select>
        </label>
        <label class="form-field"><span>导出格式</span>
          <select id="expFormat">
            <option value="csv">CSV 账号清单（推荐，Excel 可直接打开）</option>
            <option value="json">JSON 账号清单</option>
            <option value="cookie-json">带 Cookie 打包（JSON）</option>
            <option value="cookie-txt">带 Cookie 文本行（cookie---手机号）</option>
          </select>
        </label>
      </div>
      <div class="hint-box">CSV 导出带 UTF-8 BOM；Cookie 格式需要先从账号会话读取 Cookie（未登录的账号可能为空）。</div>`;
    SB.dialog.open({
      title: '导出账号',
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '导出并保存', cls: 'primary', onClick: async (close, card) => {
          const scope = SB.field(card, '#expScope');
          const format = SB.field(card, '#expFormat');
          let list;
          if (scope === 'selected' && hasSel) list = st.accounts.filter((a) => preselectedIds.includes(a.id));
          else if (scope === 'group' && st.accountGroup !== 'all') list = st.accounts.filter((a) => a.groupId === st.accountGroup);
          else if (scope === 'filtered') list = visibleAccounts();
          else list = st.accounts.slice();
          if (!list.length) throw new Error('没有可导出的账号');
          const isCookie = format === 'cookie-json' || format === 'cookie-txt';
          if (isCookie) {
            const cookieData = await api.getCookies(list.map((a) => a.id));
            const map = new Map((cookieData || []).map((d) => [d.id, d]));
            list = list.map((a) => Object.assign({}, a, { cookies: (map.get(a.id) || {}).cookies || [] }));
          }
          const text = core.exportAccountsText(list, format, groupNameOf);
          const ext = format === 'csv' ? 'csv' : (format === 'cookie-txt' ? 'txt' : 'json');
          const prefix = isCookie ? 'cookies' : 'accounts';
          const filters = [{ name: ext.toUpperCase(), extensions: [ext] }];
          await SB.saveText(`${prefix}-${dateStamp()}.${ext}`, text, { title: '导出账号', filters });
        } }
      ]
    });
  }

  function openCookieToolboxModal() {
    const st = state();
    let format = 'cookie-phone';
    let seq = 0;
    const html = `
      <div class="toolbox-scope-row">
        <span class="form-label-inline">操作范围：</span>
        <label><input type="radio" name="ctScope" value="current" ${st.selectedAccountId ? 'checked' : 'disabled'} /> 当前账号</label>
        <label><input type="radio" name="ctScope" value="group" ${st.selectedAccountId ? '' : 'checked'} /> 当前分组${st.accountGroup === 'all' ? '（全部）' : ''}</label>
        <label><input type="radio" name="ctScope" value="all" ${st.selectedAccountId ? '' : 'checked'} /> 全部分组</label>
      </div>
      <div class="format-cards">
        ${core.COOKIE_FORMATS.map((f) => `<button type="button" class="format-card ${f.id === format ? 'active' : ''}" data-ct-format="${esc(f.id)}"><b>${esc(f.name)}</b><small>${esc(f.desc)}</small></button>`).join('')}
      </div>
      <label class="form-field" id="ctTemplateWrap" hidden><span>自定义模板（占位符：{cookie} {name} {phone} {uid} {platform} {group} {remark}）</span><input id="ctTemplate" type="text" value="{name}:{cookie}---{phone}" /></label>
      <div class="form-label-row"><span>实时预览</span><span class="muted">共 <b id="ctCount">0</b> 个账号</span></div>
      <textarea id="ctPreview" class="code-textarea" rows="9" readonly></textarea>`;
    SB.dialog.open({
      title: '🧰 Cookie 工具箱与格式导出',
      subtitle: '按范围与格式批量生成 Cookie 文本，支持一键复制或保存为文件',
      size: 'lg',
      html,
      actions: [
        { label: '关闭', cls: 'ghost' },
        { label: '复制结果', cls: 'primary', onClick: (close, card) => {
          const ta = card.querySelector('#ctPreview');
          if (!ta.value.trim()) { SB.toast('暂无可复制的内容', 'error'); return false; }
          SB.copyText(ta.value, '已复制 Cookie 结果到剪贴板');
        } },
        { label: '保存为文件', cls: 'ghost', onClick: async (close, card) => {
          const ta = card.querySelector('#ctPreview');
          if (!ta.value.trim()) { SB.toast('暂无可保存的内容', 'error'); return; }
          await SB.saveText(`cookie-toolbox-${dateStamp()}.txt`, ta.value, { title: '保存 Cookie 结果', filters: [{ name: '文本文件', extensions: ['txt'] }] });
        } }
      ],
      onMount(card) {
        const preview = card.querySelector('#ctPreview');
        const countEl = card.querySelector('#ctCount');
        const tmplWrap = card.querySelector('#ctTemplateWrap');
        const update = async () => {
          const mySeq = ++seq;
          const scope = (card.querySelector('input[name="ctScope"]:checked') || {}).value || 'all';
          let targets = [];
          if (scope === 'current') targets = st.accounts.filter((a) => a.id === st.selectedAccountId);
          else if (scope === 'group') targets = st.accountGroup === 'all' ? st.accounts.slice() : st.accounts.filter((a) => a.groupId === st.accountGroup);
          else targets = st.accounts.slice();
          if (!targets.length) { countEl.textContent = '0'; preview.value = '暂无选中的账号数据'; return; }
          try {
            const data = await api.getCookies(targets.map((a) => a.id));
            if (mySeq !== seq) return;
            const map = new Map((data || []).map((d) => [d.id, d]));
            const withCookies = targets.map((a) => Object.assign({}, a, { cookies: (map.get(a.id) || {}).cookies || [] }));
            const tmpl = card.querySelector('#ctTemplate').value || '{cookie}---{phone}';
            preview.value = core.formatCookieOutput(withCookies, format, { template: tmpl, groupNameOf });
            countEl.textContent = String(targets.length);
          } catch (e) {
            preview.value = '读取账号 Cookie 失败：' + ((e && e.message) || e);
          }
        };
        card.addEventListener('change', (ev) => {
          if (ev.target.name === 'ctScope') update();
        });
        card.addEventListener('input', (ev) => {
          if (ev.target.id === 'ctTemplate') { format = 'custom'; card.querySelectorAll('[data-ct-format]').forEach((b) => b.classList.toggle('active', b.dataset.ctFormat === 'custom')); tmplWrap.hidden = false; update(); }
        });
        card.querySelector('.format-cards').addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-ct-format]');
          if (!btn) return;
          format = btn.dataset.ctFormat;
          card.querySelectorAll('[data-ct-format]').forEach((b) => b.classList.toggle('active', b === btn));
          tmplWrap.hidden = format !== 'custom';
          update();
        });
        update();
      }
    });
  }

  // ---------------------------------------------------------------- 备份

  function openBackupModal() {
    const html = `
      <p class="modal-desc">可将所有分组、自定义平台、字段模板、账号与 Cookie 记录完整导出为 JSON 备份，亦可一键导入恢复。</p>
      <div class="backup-actions">
        <button class="btn primary" type="button" id="btnExportBackup">📤 导出完整备份（保存为 JSON 文件）</button>
      </div>
      <div class="form-section" style="margin-top:16px">
        <div class="form-label-row"><span>导入备份数据</span><button class="btn ghost sm" type="button" id="btnPickBackupFile">📂 选择备份文件</button></div>
        <textarea id="backupImportText" class="code-textarea" rows="6" spellcheck="false" placeholder="请在此粘贴导出的备份 JSON 字符串…"></textarea>
      </div>
      <div class="hint-box">导入会覆盖当前账号、分组、自定义平台与字段模板；操作前建议先导出一次备份。备份文件包含 Cookie，请妥善保管。</div>`;
    SB.dialog.open({
      title: '📦 数据备份与导入导出',
      size: 'md',
      html,
      actions: [
        { label: '关闭', cls: 'ghost' },
        { label: '确认导入', cls: 'primary', onClick: async (close, card) => {
          const text = card.querySelector('#backupImportText').value.trim();
          if (!text) throw new Error('请先粘贴备份 JSON 或选择备份文件');
          const res = await api.importBackup(text);
          await SB.loadAccountsState();
          const sel = state().selectedAccountId;
          if (sel && !state().accounts.some((a) => a.id === sel)) { state().selectedAccountId = ''; state().loadedAccountId = ''; }
          renderSide();
          renderMain();
          SB.toast(`导入完成：账号 ${res.accounts} 个、分组 ${res.groups} 个、自定义平台 ${res.customPlatforms} 个、字段模板 ${res.fieldTemplates} 个`, 'success', 4500);
        } }
      ],
      onMount(card) {
        card.querySelector('#btnExportBackup').addEventListener('click', async () => {
          try {
            const backup = await api.exportBackup();
            backup.schema = backup.schema || 1;
            await SB.saveText(`starbox-backup-${dateStamp()}.json`, JSON.stringify(backup, null, 2), { title: '导出完整备份', filters: [{ name: 'JSON 文件', extensions: ['json'] }] });
          } catch (e) { SB.toast('导出失败：' + ((e && e.message) || e), 'error'); }
        });
        card.querySelector('#btnPickBackupFile').addEventListener('click', async () => {
          const f = await SB.openText({ title: '选择备份文件', filters: [{ name: 'JSON 备份', extensions: ['json'] }, { name: '所有文件', extensions: ['*'] }] });
          if (f) card.querySelector('#backupImportText').value = f.content;
        });
      }
    });
  }

  // ---------------------------------------------------------------- 右键菜单

  function buildCtxMenu() {
    if ($('#accCtxMenu')) return;
    const menu = document.createElement('div');
    menu.id = 'accCtxMenu';
    menu.className = 'ctx-menu';
    menu.hidden = true;
    menu.innerHTML = `
      <button class="ctx-item" data-ctx="open">选中并打开</button>
      <button class="ctx-item" data-ctx="move">移动分组</button>
      <button class="ctx-item" data-ctx="copy-cookie">复制 Cookie</button>
      <button class="ctx-item" data-ctx="window">独立窗口打开</button>
      <button class="ctx-item" data-ctx="cache">清缓存</button>
      <button class="ctx-item" data-ctx="toolbox">Cookie 工具箱</button>
      <div class="ctx-divider"></div>
      <button class="ctx-item" data-ctx="edit">编辑账号</button>
      <button class="ctx-item danger" data-ctx="delete">删除账号</button>`;
    document.body.appendChild(menu);
    document.addEventListener('click', (ev) => {
      if (!ev.target.closest('#accCtxMenu')) hideCtxMenu();
    });
    document.addEventListener('scroll', hideCtxMenu, true);
    menu.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-ctx]');
      if (!btn) return;
      const id = ctxTargetId;
      hideCtxMenu();
      const acc = getAccount(id);
      if (!acc) return;
      try {
        const act = btn.dataset.ctx;
        if (act === 'open') selectAccount(id);
        if (act === 'move') openMoveGroupModal([id]);
        if (act === 'copy-cookie') {
          const data = await api.getCookies([id]);
          const item = (data && data[0]) || { cookies: [], cookieHeader: '' };
          if (!item.cookieHeader) { SB.toast('该账号还没有 Cookie', 'info'); return; }
          SB.copyText(item.cookieHeader, '已复制该账号 Cookie');
        }
        if (act === 'window') { await api.browserOpenWindow(id); SB.toast('已在独立窗口打开', 'success'); }
        if (act === 'cache') { await api.browserClear(id); SB.toast('缓存已清理', 'success'); }
        if (act === 'toolbox') { state().selectedAccountId = id; renderSide(); renderMain(); openCookieToolboxModal(); }
        if (act === 'edit') openAccountForm(acc);
        if (act === 'delete') {
          if (!(await SB.confirm(`确定要删除账号「${acc.name}」吗？`, { danger: true, okText: '删除' }))) return;
          await api.deleteAccount(id);
          if (state().selectedAccountId === id) { state().selectedAccountId = ''; state().loadedAccountId = ''; }
          await SB.loadAccountsState();
          renderSide();
          renderMain();
          SB.toast('账号已删除', 'success');
        }
      } catch (e) { SB.toast(e.message || String(e), 'error'); }
    });
  }

  function onContextMenu(ev) {
    const item = ev.target.closest('.acc-item');
    if (!item) return;
    ev.preventDefault();
    ctxTargetId = item.dataset.accId;
    const menu = $('#accCtxMenu');
    if (!menu) return;
    menu.hidden = false;
    const x = Math.min(ev.clientX, window.innerWidth - 190);
    const y = Math.min(ev.clientY, window.innerHeight - 310);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  function hideCtxMenu() {
    const menu = $('#accCtxMenu');
    if (menu) menu.hidden = true;
  }

  // ---------------------------------------------------------------- 对外

  SB.views.accounts = {
    render() {
      const section = $('.view[data-view="accounts"]');
      if (!section) return;
      buildSkeleton(section);
      renderSide();
      renderMain();
    },
    refresh() {
      const section = $('.view[data-view="accounts"]');
      if (!section || section.hidden) return;
      renderSide();
      renderHeader();
      renderDrawer();
      // 当前选中的账号被删除时切回空状态
      if (!currentAccount()) renderMain();
    },
    selectAccount,
    openAdd: () => openAccountForm(null),
    openRequest: null
  };
  SB.openBackupModal = openBackupModal;
  SB.openCookieToolboxModal = openCookieToolboxModal;
})();
