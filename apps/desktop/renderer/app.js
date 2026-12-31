'use strict';

/**
 * 星匣工具箱 · 电脑端渲染进程入口
 */
(function () {
  const SB = window.SB;
  const { $, $$ } = SB;
  const api = SB.api;

  const VIEW_META = {
    home: { title: '首页', sub: '星匣工具箱 · 本地离线完整版' },
    accounts: { title: '账号工作台', sub: '多账号保持器：自定义字段 · 灵活分组 · 批量导入导出 · 内置隔离浏览器' },
    apps: { title: '应用中心', sub: '本机独立程序、快捷入口与平台导航' },
    market: { title: '插件中心', sub: '精选工具插件，一键安装到本地' },
    components: { title: '组件中心', sub: 'FFmpeg、yt-dlp 等运行组件已下载到本地，安装后插件即可直接调用' },
    downloads: { title: '下载中心', sub: '插件与页面下载任务统一在这里管理' },
    tools: { title: '本地工具', sub: '10 个常用开发与文本处理工具，全部离线可用' },
    profile: { title: '个人中心', sub: '本地账户 · 会员与卡密 · 邀请好友 · 设备与桌面宠物' },
    chat: { title: '社区聊天室', sub: '本地社区留言板' },
    notices: { title: '公告与需求', sub: '公告通知 · 软件需求提交 · 问题反馈' },
    settings: { title: '设置与诊断', sub: '下载目录、启动模式、备份恢复、日志诊断与更新检查' }
  };

  SB.switchView = function switchView(view) {
    if (!VIEW_META[view]) return;
    const st = SB.state;
    if (view === 'accounts' && st.mode === 'plugins') {
      // 插件市场模式下隐藏账号工作台
      view = 'market';
    }
    st.view = view;
    $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
    $$('.view').forEach((sec) => { sec.hidden = sec.dataset.view !== view; });
    $('#pageTitle').textContent = VIEW_META[view].title;
    $('#pageSubtitle').textContent = VIEW_META[view].sub;
    const content = $('#content');
    if (content) content.scrollTop = 0;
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
    set('#accountCount', String(st.accounts.length));
    set('#installedCount', String(st.plugins.filter((p) => p.installed).length));
    set('#componentCount', String((st.components || []).filter((c) => c.installed).length));
    set('#downloadCount', String((st.downloads || []).filter((d) => d.status === 'downloading' || d.status === 'pending' || d.status === 'paused').length));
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

  // ---------------------------------------------------------------- 数据刷新

  SB.loadAccountsState = async function loadAccountsState() {
    const d = await api.accountsState();
    const st = SB.state;
    st.accounts = d.accounts || [];
    st.groups = d.groups || [];
    st.platforms = d.platforms || [];
    st.fieldTemplates = d.fieldTemplates || [];
    st.suggestedFields = d.suggestedFields || [];
    SB.updateNavCounts();
  };

  SB.refreshPlugins = async function refreshPlugins() {
    const data = await api.catalog();
    const st = SB.state;
    st.plugins = data.plugins || [];
    st.categories = data.categories || [];
    SB.updateNavCounts();
    SB.updateTopbar();
    if (st.view === 'market') SB.views.market.render();
    if (st.view === 'home') SB.views.home.render();
  };

  SB.refreshComponents = async function refreshComponents() {
    SB.state.components = (await api.components()) || [];
    SB.updateNavCounts();
    if (SB.state.view === 'components') SB.views.components.render();
  };

  SB.refreshDownloads = async function refreshDownloads() {
    SB.state.downloads = (await api.downloads()) || [];
    SB.updateNavCounts();
    if (SB.state.view === 'downloads') SB.views.downloads.render();
  };

  SB.refreshApps = async function refreshApps() {
    SB.state.apps = (await api.listApps()) || [];
    if (SB.state.view === 'apps') SB.views.apps.render();
  };

  SB.refreshProfile = async function refreshProfile() {
    SB.state.profile = await api.getProfile();
    SB.updateTopbar();
    SB.updateNavCounts();
  };

  SB.refreshAnnouncements = async function refreshAnnouncements() {
    SB.state.announcements = (await api.listAnnouncements()) || [];
    SB.updateNavCounts();
    SB.updateTopbar();
  };

  // ---------------------------------------------------------------- 初始化

  async function loadInitial() {
    const tasks = [
      ['info', api.info()],
      ['settings', api.getSettings()],
      ['catalog', api.catalog()],
      ['components', api.components()],
      ['downloads', api.downloads()],
      ['accounts', api.accountsState()],
      ['profile', api.getProfile()],
      ['announcements', api.listAnnouncements()],
      ['requests', api.listRequests()],
      ['feedback', api.listFeedback()],
      ['chat', api.listChat()],
      ['apps', api.listApps()]
    ];
    const results = await Promise.all(tasks.map(([, promise]) => promise.then((v) => v).catch((e) => ({ __error: (e && e.message) || String(e) }))));
    const map = {};
    tasks.forEach(([key], i) => { map[key] = results[i]; });
    const st = SB.state;

    if (map.info && !map.info.__error) st.info = map.info;
    if (map.settings && !map.settings.__error) st.settings = map.settings;
    if (map.catalog && !map.catalog.__error) {
      st.plugins = map.catalog.plugins || [];
      st.categories = map.catalog.categories || [];
    }
    if (map.components && Array.isArray(map.components)) st.components = map.components;
    if (map.downloads && Array.isArray(map.downloads)) st.downloads = map.downloads;
    if (map.accounts && !map.accounts.__error) {
      st.accounts = map.accounts.accounts || [];
      st.groups = map.accounts.groups || [];
      st.platforms = map.accounts.platforms || [];
      st.fieldTemplates = map.accounts.fieldTemplates || [];
      st.suggestedFields = map.accounts.suggestedFields || [];
    }
    if (map.profile && !map.profile.__error) st.profile = map.profile;
    if (Array.isArray(map.announcements)) st.announcements = map.announcements;
    if (Array.isArray(map.requests)) st.requests = map.requests;
    if (Array.isArray(map.feedback)) st.feedback = map.feedback;
    if (Array.isArray(map.chat)) st.chat = map.chat;
    if (Array.isArray(map.apps)) st.apps = map.apps;

    SB.applyMode();
    SB.updateTopbar();
    SB.updateNavCounts();
    SB.switchView('home');
    const failed = tasks.filter(([key]) => map[key] && map[key].__error).map(([key]) => key);
    if (failed.length) console.warn('部分数据加载失败：', failed.join(', '));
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
      modeSwitch.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('.mode-switch-btn');
        if (!btn) return;
        const mode = btn.dataset.mode;
        if (mode === SB.state.mode) return;
        try {
          SB.state.settings = await api.setSettings({ mode });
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

    // 主进程事件
    api.onPlugins((payload) => {
      if (!payload) return;
      const st = SB.state;
      if (Array.isArray(payload.plugins)) st.plugins = payload.plugins;
      if (Array.isArray(payload.categories)) st.categories = payload.categories;
      SB.updateNavCounts();
      if (st.view === 'market') SB.views.market.render();
      if (st.view === 'home') SB.views.home.render();
    });
    api.onDownloads((list) => {
      SB.state.downloads = Array.isArray(list) ? list : [];
      SB.updateNavCounts();
      if (SB.state.view === 'downloads') SB.views.downloads.render();
    });
    api.onComponents((list) => {
      if (SB.views.components && SB.views.components.onComponents) SB.views.components.onComponents(list);
    });
    api.onComponentProgress((payload) => {
      if (SB.views.components && SB.views.components.onProgress) SB.views.components.onProgress(payload);
    });
    api.onAccountsChanged(async () => {
      try {
        await SB.loadAccountsState();
        if (SB.views.accounts && SB.views.accounts.refresh) SB.views.accounts.refresh();
        if (SB.state.view === 'home') SB.views.home.render();
      } catch (e) { /* ignore */ }
    });
    api.onProfileChanged(async () => {
      try {
        await SB.refreshProfile();
        if (SB.state.view === 'profile') SB.views.profile.render();
      } catch (e) { /* ignore */ }
    });
  }

  window.addEventListener('error', (ev) => {
    try {
      if (api && api.reportError) api.reportError({ message: `渲染异常: ${ev.message} @ ${ev.filename}:${ev.lineno}` }).catch(() => {});
    } catch (e) { /* ignore */ }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    try {
      const reason = ev.reason;
      if (api && api.reportError) api.reportError({ message: `未处理异常: ${(reason && (reason.stack || reason.message)) || reason}` }).catch(() => {});
    } catch (e) { /* ignore */ }
  });

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents();
    loadInitial().catch((err) => {
      console.error(err);
      SB.toast('初始化失败：' + ((err && err.message) || err), 'error', 6000);
    });
  });
})();
