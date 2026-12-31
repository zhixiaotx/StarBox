'use strict';

/**
 * 星匣工具箱 · 网页端入口
 */
(function () {
  const SB = window.SB;
  const { $, $$ } = SB;
  const store = SB.store;
  const core = SB.core;

  const VIEW_META = {
    home: { title: '首页', sub: '星匣工具箱 · 网页端本地完整版' },
    accounts: { title: '账号工作台', sub: '多账号保持器：自定义字段 · 灵活分组 · 批量导入导出 · Cookie 助手' },
    apps: { title: '应用中心', sub: '快捷入口与常用平台导航' },
    market: { title: '插件中心', sub: '282 个兼容插件，下载 .zpk 插件包到本地' },
    components: { title: '组件中心', sub: 'FFmpeg、yt-dlp 等组件已随星匣工具箱预先下载并本地提供' },
    downloads: { title: '下载中心', sub: '插件包与组件包下载任务统一在这里管理' },
    tools: { title: '本地工具', sub: '10 个常用开发与文本处理工具，全部离线可用' },
    profile: { title: '个人中心', sub: '本地账户 · 会员与卡密 · 邀请好友 · 设备与宠物挂件' },
    chat: { title: '社区聊天室', sub: '本地社区留言板' },
    notices: { title: '公告与需求', sub: '公告通知 · 软件需求提交 · 问题反馈' },
    settings: { title: '设置与诊断', sub: '启动模式、备份恢复、日志诊断与更新检查' }
  };

  let deferredPrompt = null;
  let downloadRenderScheduled = false;
  let petBound = false;

  SB.switchView = function switchView(view) {
    if (!VIEW_META[view]) return;
    const st = SB.state;
    if (view === 'accounts' && st.mode === 'plugins') view = 'market';
    st.view = view;
    $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
    $$('.view').forEach((sec) => { sec.hidden = sec.dataset.view !== view; });
    $('#pageTitle').textContent = VIEW_META[view].title;
    $('#pageSubtitle').textContent = VIEW_META[view].sub;
    const content = $('#content');
    if (content) content.scrollTop = 0;
    closeSidebar();
    const mod = SB.views[view];
    if (mod && typeof mod.render === 'function') {
      try { mod.render(); } catch (err) {
        console.error(err);
        SB.toast(`页面渲染出错：${(err && err.message) || err}`, 'error');
      }
    }
  };

  SB.updateNavCounts = function updateNavCounts() {
    const st = SB.state;
    const set = (id, text, hidden) => {
      const el = $(id);
      if (!el) return;
      el.textContent = text;
      if (hidden !== undefined) el.hidden = !!hidden;
    };
    set('#accountCount', String((st.accounts || []).length), false);
    set('#installedCount', String((st.installedPlugins || []).length), false);
    set('#componentCount', String((st.downloadedComponents || []).length), false);
    set('#downloadCount', String((st.downloads || []).filter((d) => d.status === 'downloading' || d.status === 'pending' || d.status === 'paused').length), false);
    const unread = (st.announcements || []).filter((a) => !a.read).length;
    set('#noticeCount', String(unread), unread === 0);
    const dot = $('#memberDot');
    if (dot) {
      const p = st.profile || {};
      dot.hidden = !(p.loggedIn && p.membership && p.membership.active);
    }
  };

  SB.updateTopbar = function updateTopbar() {
    const st = SB.state;
    const p = st.profile || { loggedIn: false };
    const avatar = $('#topAvatar');
    const name = $('#topProfileName');
    const unread = (st.announcements || []).filter((a) => !a.read).length;
    const badge = $('#topNoticeBadge');
    if (badge) { badge.textContent = String(unread); badge.hidden = unread === 0; }
    if (p.loggedIn && p.user) {
      if (avatar) avatar.textContent = (p.user.nickname || p.user.username || '星').trim()[0].toUpperCase();
      if (name) name.textContent = p.user.nickname || p.user.username;
    } else {
      if (avatar) avatar.textContent = '访';
      if (name) name.textContent = '未登录';
    }
  };

  SB.applyMode = function applyMode() {
    const st = SB.state;
    st.mode = st.settings && st.settings.mode === 'plugins' ? 'plugins' : 'keeper';
    $$('#modeSwitch .mode-switch-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === st.mode));
    const accNav = $('.nav-item[data-view="accounts"]');
    if (accNav) accNav.hidden = st.mode === 'plugins';
    if (st.mode === 'plugins' && st.view === 'accounts') SB.switchView('market');
  };

  // ---------------------------------------------------------------- 宠物挂件

  SB.applyPet = function applyPet(pet) {
    const node = $('#webPet');
    if (!node) return;
    const p = pet || { enabled: false, style: 'star', name: '小星' };
    const emojis = { star: '⭐', cat: '🐱', robot: '🤖' };
    node.hidden = !p.enabled;
    if (!p.enabled) return;
    const emoji = $('#webPetEmoji');
    const name = $('#webPetName');
    if (emoji) emoji.textContent = emojis[p.style] || '⭐';
    if (name) name.textContent = p.name || '小星';
    if (!petBound) {
      petBound = true;
      const closeBtn = $('#webPetClose');
      const disable = () => {
        const next = store.setPet({ enabled: false });
        if (SB.state.profile) SB.state.profile.pet = next;
        SB.applyPet(next);
        SB.views.profile.refresh();
        SB.toast('页面宠物挂件已关闭，可在「个人中心 → 桌宠 / 挂件」重新开启', 'info');
      };
      if (closeBtn) closeBtn.addEventListener('click', (ev) => { ev.stopPropagation(); disable(); });
      node.addEventListener('dblclick', disable);
      let dragging = false;
      let startX = 0; let startY = 0; let originLeft = 0; let originTop = 0;
      node.addEventListener('pointerdown', (ev) => {
        if (ev.target.closest('#webPetClose')) return;
        const rect = node.getBoundingClientRect();
        node.style.right = 'auto'; node.style.bottom = 'auto';
        node.style.left = `${rect.left}px`; node.style.top = `${rect.top}px`;
        dragging = true; startX = ev.clientX; startY = ev.clientY; originLeft = rect.left; originTop = rect.top;
        try { node.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      });
      node.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        const maxLeft = Math.max(0, window.innerWidth - node.offsetWidth);
        const maxTop = Math.max(0, window.innerHeight - node.offsetHeight);
        node.style.left = `${Math.min(maxLeft, Math.max(0, originLeft + ev.clientX - startX))}px`;
        node.style.top = `${Math.min(maxTop, Math.max(0, originTop + ev.clientY - startY))}px`;
      });
      const stop = () => { dragging = false; };
      node.addEventListener('pointerup', stop);
      node.addEventListener('pointercancel', stop);
    }
  };

  // ---------------------------------------------------------------- 侧栏（移动端）

  function openSidebar() {
    const sb = $('#sidebar');
    const bd = $('#sidebarBackdrop');
    if (sb) sb.classList.add('open');
    if (bd) bd.hidden = false;
  }
  function closeSidebar() {
    const sb = $('#sidebar');
    const bd = $('#sidebarBackdrop');
    if (sb) sb.classList.remove('open');
    if (bd) bd.hidden = true;
  }

  // ---------------------------------------------------------------- 数据刷新

  function normalizePlugins(catalog) {
    const plugins = (catalog.plugins || []).map((p) => Object.assign({}, p, { iconUrl: p.icon ? `market/${p.icon}` : '' }));
    return { plugins, categories: catalog.categories || [] };
  }
  function normalizeComponents(catalog) {
    const list = Array.isArray(catalog) ? catalog : (catalog.components || []);
    return list.map((c) => {
      let latest = c.latest;
      if (latest && typeof latest === 'object') latest = latest.version;
      if (!latest) latest = ((c.versions || [])[(c.versions || []).length - 1] || {}).version || '';
      return Object.assign({}, c, { latest });
    });
  }

  SB.loadAccountsState = function loadAccountsState() {
    const d = store.accountsState();
    const st = SB.state;
    st.accounts = d.accounts || [];
    st.groups = d.groups || [];
    st.platforms = d.platforms || [];
    st.fieldTemplates = d.fieldTemplates || [];
    st.suggestedFields = d.suggestedFields || [];
    SB.updateNavCounts();
  };

  SB.refreshPlugins = async function refreshPlugins() {
    const st = SB.state;
    st.installedPlugins = store.listInstalledPlugins();
    try {
      const res = await fetch('market/catalog.json', { cache: 'no-store' });
      if (res.ok) {
        const data = normalizePlugins(await res.json());
        st.plugins = data.plugins;
        st.categories = data.categories;
      }
    } catch (e) { /* 保留已加载目录 */ }
    SB.updateNavCounts();
    SB.updateTopbar();
    if (st.view === 'market') SB.views.market.render();
    if (st.view === 'home') SB.views.home.render();
    if (st.view === 'accounts' && SB.views.accounts.refresh) SB.views.accounts.refresh();
  };

  SB.refreshComponents = function refreshComponents() {
    const st = SB.state;
    st.downloadedComponents = store.listDownloadedComponents();
    [...st.busyComponents].forEach((id) => {
      const busy = (st.downloads || []).some((t) => t.status === 'downloading' || t.status === 'pending' || t.status === 'paused');
      if (!busy) st.busyComponents.delete(id);
    });
    SB.updateNavCounts();
    if (st.view === 'components') SB.views.components.render();
  };

  SB.onDownloadsChanged = function onDownloadsChanged(list) {
    SB.state.downloads = Array.isArray(list) ? list : [];
    SB.updateNavCounts();
    if (!downloadRenderScheduled && SB.state.view === 'downloads') {
      downloadRenderScheduled = true;
      requestAnimationFrame(() => {
        downloadRenderScheduled = false;
        if (SB.state.view === 'downloads') SB.views.downloads.render();
      });
    }
  };

  SB.diagInfo = async function diagInfo() {
    const st = SB.state;
    const info = store.storageInfo();
    return {
      version: core.VERSION,
      environment: 'Web 浏览器 / PWA',
      userAgent: navigator.userAgent,
      platform: navigator.platform || '',
      screen: `${window.screen.width}x${window.screen.height}`,
      language: navigator.language || '',
      online: navigator.onLine,
      standalone: !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches),
      accountCount: (st.accounts || []).length,
      installedPluginCount: (st.installedPlugins || []).length,
      downloadedComponentCount: (st.downloadedComponents || []).length,
      catalogPluginCount: (st.plugins || []).length,
      catalogComponentCount: (st.components || []).length,
      storageBytes: info.localStorageBytes,
      storageKey: info.localStorageKey,
      pendingTasks: (st.downloads || []).filter((t) => t.status === 'downloading' || t.status === 'pending').length
    };
  };

  // ---------------------------------------------------------------- PWA

  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredPrompt = ev;
    const btn = $('#topInstallPwa');
    if (btn) btn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    const btn = $('#topInstallPwa');
    if (btn) btn.hidden = true;
    SB.toast('星匣工具箱已安装为桌面/移动应用', 'success');
  });
  SB.installPwa = async function installPwa() {
    if (!deferredPrompt) {
      SB.toast('当前浏览器暂未触发安装条件：请使用 Chrome/Edge 通过 http://127.0.0.1 或 HTTPS 访问，并通过浏览器菜单「安装应用」完成安装', 'info', 5000);
      return;
    }
    try {
      await deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) { /* ignore */ }
      deferredPrompt = null;
      const btn = $('#topInstallPwa');
      if (btn) btn.hidden = true;
    } catch (e) {
      SB.toast('请在浏览器菜单（⋮）中选择「安装星匣工具箱 / 安装应用」完成安装', 'info', 5000);
    }
  };

  // ---------------------------------------------------------------- 初始化

  async function loadInitial() {
    const st = SB.state;
    SB.loadAccountsState();
    st.settings = store.getSettings();
    st.profile = store.getProfile();
    st.installedPlugins = store.listInstalledPlugins();
    st.downloadedComponents = store.listDownloadedComponents();
    st.downloads = SB.downloads.list();
    st.announcements = store.announcements();
    const misc = store.state().misc;
    st.requests = misc.requests.slice();
    st.feedback = misc.feedback.slice();
    st.chat = store.listChat();
    st.apps = store.listApps();
    st.info = {
      version: core.VERSION, environment: 'Web 浏览器 / PWA', userAgent: navigator.userAgent,
      platform: navigator.platform || '', screen: `${window.screen.width}x${window.screen.height}`
    };

    const [pluginRes, compRes] = await Promise.all([
      fetch('market/catalog.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('components/catalog.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ]);
    if (pluginRes) {
      const data = normalizePlugins(pluginRes);
      st.plugins = data.plugins; st.categories = data.categories;
    } else {
      console.warn('插件目录加载失败，请确认通过 node apps/web/server.mjs 启动本地服务器访问');
    }
    if (compRes) st.components = normalizeComponents(compRes);

    SB.applyMode();
    SB.applyPet(st.profile.pet);
    SB.updateTopbar();
    SB.updateNavCounts();
    SB.switchView('home');
    store.log('网页端启动完成');
  }

  function bindGlobalEvents() {
    const nav = $('#nav');
    if (nav) {
      nav.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.nav-item');
        if (!btn) return;
        SB.switchView(btn.dataset.view);
      });
    }
    const modeSwitch = $('#modeSwitch');
    if (modeSwitch) {
      modeSwitch.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.mode-switch-btn');
        if (!btn) return;
        const mode = btn.dataset.mode;
        if (mode === SB.state.mode) return;
        try {
          store.setSettings({ mode });
          SB.state.settings = store.getSettings();
          SB.applyMode();
          if (SB.state.view === 'settings') SB.views.settings.render();
          SB.toast(mode === 'plugins' ? '已切换到插件市场模式' : '已切换到保持器模式', 'success');
        } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
      });
    }
    const topAnn = $('#topAnnouncement');
    if (topAnn) topAnn.addEventListener('click', () => SB.openAnnouncementsModal && SB.openAnnouncementsModal());
    const topReq = $('#topRequest');
    if (topReq) topReq.addEventListener('click', () => SB.openRequestModal && SB.openRequestModal());
    const topProfile = $('#topProfile');
    if (topProfile) topProfile.addEventListener('click', () => SB.switchView('profile'));
    const topInstall = $('#topInstallPwa');
    if (topInstall) topInstall.addEventListener('click', () => SB.installPwa());

    const sbOpen = $('#sidebarOpen');
    if (sbOpen) sbOpen.addEventListener('click', openSidebar);
    const sbClose = $('#sidebarClose');
    if (sbClose) sbClose.addEventListener('click', closeSidebar);
    const bd = $('#sidebarBackdrop');
    if (bd) bd.addEventListener('click', closeSidebar);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeSidebar();
    });
  }

  window.addEventListener('error', (ev) => {
    try {
      store.log(`页面异常: ${ev.message} @ ${ev.filename}:${ev.lineno}`, 'ERROR');
      SB.state.logsData = { logs: store.getLogs(), crashes: [] };
    } catch (e) { /* ignore */ }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    try {
      const reason = ev.reason;
      store.log(`未处理异常: ${(reason && (reason.stack || reason.message)) || reason}`, 'ERROR');
      SB.state.logsData = { logs: store.getLogs(), crashes: [] };
    } catch (e) { /* ignore */ }
  });

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('sw.js').catch((err) => {
      console.warn('Service Worker 注册失败（不影响在线使用）', err);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents();
    registerServiceWorker();
    loadInitial().catch((err) => {
      console.error(err);
      SB.toast('初始化失败：' + ((err && err.message) || err), 'error', 6000);
    });
  });
})();
