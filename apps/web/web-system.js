'use strict';

/**
 * 星匣工具箱 · 网页端 首页 / 个人中心 / 社区聊天室 / 公告与需求 / 设置与诊断
 */
(function () {
  const SB = window.SB;
  const { $, esc } = SB;
  const store = SB.store;
  const core = SB.core;

  let homeBound = false;
  let profileBound = false;
  let chatBound = false;
  let noticesBound = false;
  let settingsBound = false;
  let authTab = 'login';
  let diagLoading = false;

  function state() { return SB.state; }
  function profile() {
    return state().profile || {
      loggedIn: false, user: null, membership: { active: false }, orders: [], entitlements: [], invites: [],
      plans: core.PLANS, pet: { enabled: false, style: 'star', name: '小星' }, device: null, inviteCode: '', invitedBy: ''
    };
  }
  function syncProfile() { state().profile = store.getProfile(); SB.updateTopbar(); }

  // ---------------------------------------------------------------- 首页

  function renderHome() {
    const section = $('.view[data-view="home"]');
    if (!section) return;
    bindHome();
    const st = state();
    const p = st.profile || {};
    const installed = st.installedPlugins || [];
    const installedIds = new Set(installed.map((x) => x.id));
    const activeDl = (st.downloads || []).filter((t) => t.status === 'downloading' || t.status === 'pending' || t.status === 'paused');
    const comps = st.components || [];
    const downloadedComps = st.downloadedComponents || [];
    const unread = (st.announcements || []).filter((a) => !a.read);
    const latestAnn = unread[0] || (st.announcements || [])[0];
    const featured = st.plugins
      .slice()
      .sort((a, b) => (Number(b.featured) - Number(a.featured)) || (Number(b.sortWeight) || 0) - (Number(a.sortWeight) || 0))
      .slice(0, 6);
    const nickname = p.loggedIn && p.user ? (p.user.nickname || p.user.username) : '星匣用户';
    const memberBadge = p.loggedIn && p.membership && p.membership.active
      ? `<span class="badge success">${esc(p.membership.planName || '本地会员')} · 剩余 ${p.membership.daysLeft} 天</span>`
      : '<span class="badge">本地版功能全部开放</span>';

    section.innerHTML = `
      <div class="hero">
        <div class="hero-glow"></div>
        <div class="hero-body">
          <span class="hero-tag">网页端 PWA · V${esc(core.VERSION)} · 三端功能一致</span>
          <h2>你好，${esc(nickname)} 👋<br>欢迎使用星匣工具箱</h2>
          <p>多账号工作台 + 插件与组件中心 + 应用中心 + 下载中心 + 本地工具箱 + 个人中心，全部数据保存在浏览器本地，离线可用。</p>
          <div class="hero-actions">
            <button class="btn primary lg" data-home-act="goto-accounts">🗂️ 打开账号工作台</button>
            <button class="btn ghost lg" data-home-act="goto-market">🧩 浏览插件中心</button>
            ${memberBadge}
          </div>
        </div>
      </div>

      ${latestAnn ? `
        <div class="ann-banner" data-home-act="open-announcements" title="点击查看全部公告">
          <div class="ann-banner-ico">📣</div>
          <div class="ann-banner-body">
            <div class="ann-banner-title">${esc(latestAnn.title)} ${unread.length ? `<span class="badge accent">${unread.length} 条未读</span>` : ''}</div>
            <div class="ann-banner-desc">${esc(latestAnn.body)}</div>
          </div>
          <span class="ann-banner-link">查看全部 ›</span>
        </div>` : ''}

      <div class="stat-grid stat-grid-6">
        <div class="stat-card"><div class="stat-label">账号总数</div><div class="stat-value">${st.accounts.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">已下载插件</div><div class="stat-value">${installed.length}<small>个（共 ${st.plugins.length}）</small></div></div>
        <div class="stat-card"><div class="stat-label">进行中任务</div><div class="stat-value">${activeDl.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">已下载组件</div><div class="stat-value">${downloadedComps.length}<small>/ ${comps.length} 个</small></div></div>
        <div class="stat-card"><div class="stat-label">快捷入口</div><div class="stat-value">${(st.apps || []).length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">未读公告</div><div class="stat-value">${unread.length}<small>条</small></div></div>
      </div>

      <div class="section-head"><h3>快捷入口</h3></div>
      <div class="entry-grid">
        <button class="entry-card" data-home-act="goto-accounts"><span class="entry-ico">🗂️</span><div><b>账号工作台</b><small>多平台账号保持 · 分组 · Cookie 助手</small></div></button>
        <button class="entry-card" data-home-act="goto-market"><span class="entry-ico">🧩</span><div><b>插件中心</b><small>${st.plugins.length} 个插件 · 下载 .zpk 插件包</small></div></button>
        <button class="entry-card" data-home-act="goto-components"><span class="entry-ico">⧉</span><div><b>组件中心</b><small>FFmpeg / yt-dlp 等本地组件</small></div></button>
        <button class="entry-card" data-home-act="goto-apps"><span class="entry-ico">🧭</span><div><b>应用中心</b><small>快捷入口与平台导航</small></div></button>
        <button class="entry-card" data-home-act="goto-tools"><span class="entry-ico">⚒</span><div><b>本地工具</b><small>JSON / Cookie / 哈希 等 10 个工具</small></div></button>
        <button class="entry-card" data-home-act="goto-downloads"><span class="entry-ico">↓</span><div><b>下载中心</b><small>统一管理下载任务</small></div></button>
        <button class="entry-card" data-home-act="goto-profile"><span class="entry-ico">👤</span><div><b>个人中心</b><small>本地账户 · 会员 · 邀请 · 宠物</small></div></button>
        <button class="entry-card" data-home-act="goto-chat"><span class="entry-ico">💬</span><div><b>社区聊天室</b><small>本地留言与交流</small></div></button>
      </div>

      <div class="section-head"><h3>精选插件</h3><button class="link-btn" data-home-act="goto-market">全部插件 ›</button></div>
      <div class="plugin-grid">
        ${featured.map((pl) => `
          <div class="plugin-card ${installedIds.has(pl.id) ? 'installed' : ''}" data-home-plugin="${esc(pl.id)}">
            <div class="plugin-top">
              ${SB.pluginIconHtml(pl)}
              <div class="plugin-head-text">
                <div class="plugin-name">${esc(pl.name)}</div>
                <div class="plugin-author">${esc(pl.author || '星匣工作室')} · v${esc(pl.version || '1.0.0')}</div>
              </div>
            </div>
            <div class="plugin-desc">${esc(pl.description || '')}</div>
            <div class="plugin-foot">
              <span class="plugin-meta">${installedIds.has(pl.id) ? '已下载插件包' : esc(pl.categoryName || '插件')}</span>
              <div class="plugin-actions">
                <button class="btn primary sm" data-home-plugin-act="download" data-id="${esc(pl.id)}">${installedIds.has(pl.id) ? '重新下载' : '下载'}</button>
                <button class="btn ghost sm" data-home-plugin-act="detail" data-id="${esc(pl.id)}">详情</button>
              </div>
            </div>
          </div>`).join('')}
      </div>

      <div class="section-head"><h3>常用工具</h3><button class="link-btn" data-home-act="goto-tools">全部工具 ›</button></div>
      <div class="quick-tools">
        ${core.TOOLS.slice(0, 5).map((t) => `<button class="quick-tool" data-home-tool="${esc(t.id)}"><span class="quick-tool-ico">${esc(t.icon)}</span><span><span class="quick-tool-name">${esc(t.name)}</span><br><span class="quick-tool-desc">${esc(t.desc)}</span></span></button>`).join('')}
      </div>`;
    SB.attachImgFallback(section);
  }

  function bindHome() {
    if (homeBound) return;
    homeBound = true;
    const section = $('.view[data-view="home"]');
    section.addEventListener('click', (ev) => {
      const pAct = ev.target.closest('[data-home-plugin-act]');
      if (pAct) {
        const act = pAct.dataset.homePluginAct;
        const id = pAct.dataset.id;
        if (act === 'detail') { if (SB.openPluginDetail) SB.openPluginDetail(id); return; }
        if (act === 'download') {
          const pl = state().plugins.find((x) => x.id === id);
          if (!pl) return;
          SB.downloads.start({
            url: `/market/${pl.package}`, filename: `${pl.id}-${pl.version}.zpk`, size: pl.size, sourceLabel: `插件：${pl.name}`,
            onComplete() {
              store.markPluginInstalled(pl.id, { name: pl.name, version: pl.version, author: pl.author, categoryName: pl.categoryName, icon: pl.icon || '', size: pl.size || 0 });
              SB.refreshPlugins();
              SB.toast(`插件「${pl.name}」插件包已下载完成并记录为已下载`, 'success', 4000);
            }
          });
          SB.switchView('downloads');
          SB.toast(`已开始下载插件包：${pl.name}`, 'info');
        }
        return;
      }
      const pluginCard = ev.target.closest('[data-home-plugin]');
      if (pluginCard) {
        if (SB.openPluginDetail) SB.openPluginDetail(pluginCard.dataset.homePlugin);
        return;
      }
      const toolBtn = ev.target.closest('[data-home-tool]');
      if (toolBtn) {
        state().tool = toolBtn.dataset.homeTool;
        SB.switchView('tools');
        return;
      }
      const actBtn = ev.target.closest('[data-home-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.homeAct;
      if (act === 'open-announcements') { openAnnouncementsModal(); return; }
      const map = { 'goto-accounts': 'accounts', 'goto-market': 'market', 'goto-components': 'components', 'goto-apps': 'apps', 'goto-tools': 'tools', 'goto-downloads': 'downloads', 'goto-profile': 'profile', 'goto-chat': 'chat' };
      if (map[act]) {
        if (act === 'goto-market') state().marketTab = 'market';
        SB.switchView(map[act]);
      }
    });
  }

  SB.views.home = {
    render() { renderHome(); },
    refresh() { const s = $('.view[data-view="home"]'); if (s && !s.hidden) renderHome(); }
  };

  // ---------------------------------------------------------------- 个人中心

  function renderProfile() {
    const section = $('.view[data-view="profile"]');
    if (!section) return;
    bindProfile();
    const st = state();
    const p = profile();
    if (!p.loggedIn) {
      section.innerHTML = `
        <div class="profile-auth-layout">
          <div class="profile-auth-intro">
            <span class="hero-tag">本地浏览器账户体系</span>
            <h2>星匣个人中心</h2>
            <p>与电脑端一致的本地账户、会员、卡密、邀请与订单能力：数据保存在当前浏览器，离线可用，无需联网。</p>
            <ul class="about-list">
              <li>本地注册 / 登录 / 修改密码，密码使用加盐 SHA-256 保存</li>
              <li>本地会员套餐免费开通，支持带校验的本地卡密兑换</li>
              <li>邀请码奖励：好友填写邀请码双方记录，被邀请人获得 7 天会员</li>
              <li>订单记录、已购授权、设备信息与宠物挂件</li>
            </ul>
          </div>
          <div class="panel profile-auth-card">
            <div class="tab-row">
              <button class="tab-btn ${authTab === 'login' ? 'active' : ''}" data-profile-act="auth-tab" data-tab="login">登录</button>
              <button class="tab-btn ${authTab === 'register' ? 'active' : ''}" data-profile-act="auth-tab" data-tab="register">注册本地账号</button>
            </div>
            ${authTab === 'login' ? `
              <label class="form-field"><span>用户名</span><input id="loginUsername" type="text" placeholder="请输入本地用户名" autocomplete="off" /></label>
              <label class="form-field"><span>密码</span><input id="loginPassword" type="password" placeholder="请输入密码" autocomplete="off" /></label>
              <button class="btn primary lg" style="width:100%;margin-top:8px" data-profile-act="login">登录</button>
            ` : `
              <label class="form-field"><span>用户名 *（2-24 位字母/数字/下划线/中文）</span><input id="regUsername" type="text" placeholder="例如：xingxia_user" autocomplete="off" /></label>
              <label class="form-field"><span>昵称</span><input id="regNickname" type="text" placeholder="显示名称（可选）" autocomplete="off" /></label>
              <label class="form-field"><span>密码 *（至少 6 位）</span><input id="regPassword" type="password" placeholder="请设置密码" autocomplete="off" /></label>
              <button class="btn primary lg" style="width:100%;margin-top:8px" data-profile-act="register">注册并登录</button>
            `}
          </div>
        </div>`;
      return;
    }
    const u = p.user;
    const tabs = [
      { id: 'member', label: '会员与卡密', icon: '👑' },
      { id: 'invite', label: '邀请好友', icon: '🎁' },
      { id: 'account', label: '账号与设备', icon: '🔐' },
      { id: 'pet', label: '桌宠 / 挂件', icon: '⭐' }
    ];
    const activeTab = tabs.some((t) => t.id === st.profileTab) ? st.profileTab : 'member';
    const avatar = (u.nickname || u.username || '星').trim()[0].toUpperCase();
    let body = '';
    if (activeTab === 'member') body = memberTabHtml(p);
    else if (activeTab === 'invite') body = inviteTabHtml(p);
    else if (activeTab === 'account') body = accountTabHtml(p);
    else body = petTabHtml(p);
    section.innerHTML = `
      <div class="profile-head">
        <div class="profile-avatar">${esc(avatar)}</div>
        <div class="profile-info">
          <div class="profile-name-row">
            <span class="profile-name">${esc(u.nickname || u.username)}</span>
            ${p.membership.active ? `<span class="badge success">${esc(p.membership.planName || '本地会员')} · 剩余 ${p.membership.daysLeft} 天</span>` : '<span class="badge">普通用户 · 本地功能全开</span>'}
          </div>
          <div class="profile-sub">用户名：${esc(u.username)} · 注册于 ${esc(SB.fmtTime(u.createdAt))}</div>
          <div class="profile-sub">到期时间：${p.membership.active ? esc(SB.fmtTime(p.membership.expiresAt)) : '未开通会员（可免费开通或使用卡密兑换）'}</div>
        </div>
        <div class="profile-head-actions">
          <button class="btn ghost sm" data-profile-act="logout">退出登录</button>
        </div>
      </div>
      <div class="tab-row">${SB.tabHtml(tabs, activeTab)}</div>
      <div id="profileTabBody">${body}</div>`;
  }

  function memberTabHtml(p) {
    return `
      <div class="section-head"><h3>会员套餐（本地离线版免费开通）</h3></div>
      <div class="plan-grid">
        ${(p.plans || core.PLANS).map((plan) => `
          <div class="plan-card ${p.membership.planId === plan.id && p.membership.active ? 'active' : ''}">
            <div class="plan-name">${esc(plan.name)}</div>
            <div class="plan-price">￥0<small> 本地版免费</small></div>
            <div class="plan-days">有效期 ${plan.days >= 36500 ? '长期' : `${plan.days} 天`}</div>
            <div class="plan-desc">${esc(plan.desc)}</div>
            <button class="btn primary sm" data-profile-act="purchase" data-plan="${esc(plan.id)}">立即开通</button>
          </div>`).join('')}
      </div>
      <div class="settings-grid" style="margin-top:16px">
        <div class="panel">
          <h3>🎟️ 卡密兑换</h3>
          <label class="form-field"><span>输入本地卡密（格式：SBX-XXXXX-XXXXX-XXX）</span><input id="cardInput" type="text" placeholder="SBX-XXXXX-XXXXX-XXX" autocomplete="off" /></label>
          <div class="panel-actions">
            <button class="btn primary sm" data-profile-act="redeem">立即兑换</button>
            <select id="cardPlanSelect" style="max-width:130px">${core.PLANS.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}（${x.days >= 36500 ? '长期' : x.days + '天'}）</option>`).join('')}</select>
            <button class="btn ghost sm" data-profile-act="generate-card">生成本地体验卡密</button>
          </div>
          <div class="hint-box">本地离线版没有在线充值服务器，卡密由内置算法生成并带校验，可用于演示与测试卡密兑换流程；兑换后会写入订单与授权记录。</div>
        </div>
        <div class="panel">
          <h3>🧾 我的订单（${(p.orders || []).length}）</h3>
          ${(p.orders || []).length ? `<div class="simple-list">${p.orders.slice(0, 20).map((o) => `<div class="simple-row"><div><b>${esc(o.title)}</b><small>${esc(SB.fmtTime(o.createdAt))}${o.note ? ` · ${esc(o.note)}` : ''}</small></div><div class="simple-right"><span class="badge success">${esc(o.status)}</span><span class="muted">￥${esc(o.amount)}</span></div></div>`).join('')}</div>` : '<p class="muted">暂无订单，开通套餐或兑换卡密后会记录在这里。</p>'}
        </div>
        <div class="panel wide">
          <h3>📜 已购授权 / 权益记录（${(p.entitlements || []).length}）</h3>
          ${(p.entitlements || []).length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>类型</th><th>套餐 / 权益</th><th>来源</th><th>天数</th><th>到期时间</th></tr></thead><tbody>${p.entitlements.map((e) => `<tr><td>${e.type === 'member' ? '会员权益' : esc(e.type)}</td><td>${esc(e.planName || e.planId || '')}</td><td>${e.source === 'card' ? '卡密兑换' : e.source === 'plan' ? '套餐开通' : e.source === 'invite' ? '邀请奖励' : esc(e.source || '')}</td><td>${esc(e.days)}</td><td>${esc(SB.fmtTime(e.expiresAt))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">暂无授权记录。</p>'}
        </div>
      </div>`;
  }

  function inviteTabHtml(p) {
    return `
      <div class="settings-grid">
        <div class="panel">
          <h3>🎁 我的邀请码</h3>
          <div class="invite-code-box"><code id="myInviteCode">${esc(p.inviteCode || '—')}</code><button class="btn ghost sm" data-profile-act="copy-invite">复制邀请码</button></div>
          <p class="about-text" style="margin-top:12px">邀请好友注册本地账号并填写你的邀请码后，会记录在右侧邀请列表中；被邀请人可获得 7 天本地会员奖励。</p>
          <div class="form-label-row"><span>填写好友邀请码</span></div>
          <div class="inline-add">
            <input id="inviteApplyInput" type="text" placeholder="输入好友的邀请码（如 SBXABC123）" ${p.invitedBy ? 'disabled' : ''} value="${esc(p.invitedBy || '')}" />
            <button class="btn primary sm" data-profile-act="apply-invite" ${p.invitedBy ? 'disabled' : ''}>${p.invitedBy ? '已绑定邀请' : '绑定邀请码'}</button>
          </div>
          ${p.invitedBy ? `<div class="hint-box">已绑定邀请码：${esc(p.invitedBy)}</div>` : ''}
        </div>
        <div class="panel">
          <h3>👥 已邀请好友（${(p.invites || []).length}）</h3>
          ${(p.invites || []).length ? `<div class="simple-list">${p.invites.map((i) => `<div class="simple-row"><div><b>${esc(i.nickname || i.username)}</b><small>${esc(SB.fmtTime(i.joinedAt))}</small></div><span class="badge accent">已加入</span></div>`).join('')}</div>` : '<p class="muted">还没有好友使用你的邀请码。可在同一浏览器注册第二个本地账号并填写你的邀请码来体验邀请流程。</p>'}
        </div>
      </div>`;
  }

  function accountTabHtml(p) {
    const dev = p.device || {};
    const info = store.storageInfo();
    return `
      <div class="settings-grid">
        <div class="panel">
          <h3>🔐 修改密码</h3>
          <label class="form-field"><span>当前密码</span><input id="pwdOld" type="password" autocomplete="off" /></label>
          <label class="form-field"><span>新密码（至少 6 位）</span><input id="pwdNew" type="password" autocomplete="off" /></label>
          <label class="form-field"><span>确认新密码</span><input id="pwdConfirm" type="password" autocomplete="off" /></label>
          <div class="panel-actions"><button class="btn primary sm" data-profile-act="change-password">保存新密码</button></div>
        </div>
        <div class="panel">
          <h3>💻 设备管理</h3>
          <div class="simple-list">
            <div class="simple-row">
              <div><b>${esc(dev.name || '浏览器设备')}</b><small>设备 ID：${esc(dev.id || '—')} · ${esc(dev.platform || 'web')}</small></div>
              <span class="badge success">当前设备</span>
            </div>
          </div>
          <p class="about-text" style="margin-top:12px">网页端数据保存在当前浏览器的 localStorage（${esc(info.localStorageKey)}，约 ${esc(SB.fmtBytes(info.localStorageBytes))}），不进行云同步；更换设备或浏览器可先在「账号工作台 → 备份/导入」导出备份。</p>
        </div>
        <div class="panel wide">
          <h3>📋 账号档案</h3>
          <div class="kv">
            <div class="kv-row"><span class="kv-key">用户名</span><span class="kv-val">${esc(p.user.username)}</span></div>
            <div class="kv-row"><span class="kv-key">昵称</span><span class="kv-val">${esc(p.user.nickname || '')}</span></div>
            <div class="kv-row"><span class="kv-key">注册时间</span><span class="kv-val">${esc(SB.fmtTime(p.user.createdAt))}</span></div>
            <div class="kv-row"><span class="kv-key">会员状态</span><span class="kv-val">${p.membership.active ? `${esc(p.membership.planName)}，到期 ${esc(SB.fmtTime(p.membership.expiresAt))}` : '未开通'}</span></div>
            <div class="kv-row"><span class="kv-key">存储说明</span><span class="kv-val">账户数据保存在浏览器 localStorage，密码为加盐哈希，不会上传网络</span></div>
          </div>
        </div>
      </div>`;
  }

  function petTabHtml(p) {
    const pet = p.pet || { enabled: false, style: 'star', name: '小星' };
    const styles = [
      { id: 'star', label: '小星星', emoji: '⭐' },
      { id: 'cat', label: '星喵', emoji: '🐱' },
      { id: 'robot', label: '星机', emoji: '🤖' }
    ];
    return `
      <div class="settings-grid">
        <div class="panel wide">
          <h3>⭐ 桌面宠物 / 挂件设置</h3>
          <p class="about-text">电脑端开启后会在桌面右下角显示一个置顶的透明宠物窗口；网页端与安卓端显示为页面内悬浮宠物挂件，可拖动、双击或点 ✕ 关闭。关闭后不会影响任何功能。</p>
          <label class="check-row pet-enable-row"><input id="petEnabled" type="checkbox" ${pet.enabled ? 'checked' : ''} /><span><b>启用页面宠物挂件</b></span></label>
          <div class="form-grid-2" style="margin-top:12px">
            <div class="form-field"><span>宠物形象</span>
              <div class="pet-style-row">
                ${styles.map((s) => `<label class="pet-style-card ${pet.style === s.id ? 'active' : ''}"><input type="radio" name="petStyle" value="${s.id}" ${pet.style === s.id ? 'checked' : ''} hidden /><span class="pet-emoji">${s.emoji}</span><span>${s.label}</span></label>`).join('')}
              </div>
            </div>
            <label class="form-field"><span>宠物名字（最多 12 个字）</span><input id="petName" type="text" maxlength="12" value="${esc(pet.name || '小星')}" /></label>
          </div>
          <div class="panel-actions"><button class="btn primary sm" data-profile-act="save-pet">保存设置</button></div>
        </div>
      </div>`;
  }

  function bindProfile() {
    if (profileBound) return;
    profileBound = true;
    const section = $('.view[data-view="profile"]');
    section.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-profile-act]');
      if (!btn) return;
      const act = btn.dataset.profileAct;
      try {
        if (act === 'auth-tab') { authTab = btn.dataset.tab; renderProfile(); return; }
        if (act === 'register') {
          const username = SB.field(section, '#regUsername');
          const nickname = SB.field(section, '#regNickname');
          const password = section.querySelector('#regPassword') ? section.querySelector('#regPassword').value : '';
          store.register({ username, nickname, password });
          syncProfile();
          renderProfile();
          SB.toast(`注册成功，欢迎 ${state().profile.user.nickname || username}！`, 'success');
          return;
        }
        if (act === 'login') {
          const username = SB.field(section, '#loginUsername');
          const password = section.querySelector('#loginPassword') ? section.querySelector('#loginPassword').value : '';
          store.login({ username, password });
          syncProfile();
          renderProfile();
          SB.toast('登录成功', 'success');
          return;
        }
        if (act === 'logout') {
          if (!(await SB.confirm('确定退出当前本地账号吗？账号数据会保留在本机浏览器。', { okText: '退出登录' }))) return;
          store.logout();
          syncProfile();
          authTab = 'login';
          renderProfile();
          SB.toast('已退出登录', 'success');
          return;
        }
        if (act === 'purchase') {
          const planId = btn.dataset.plan;
          store.purchasePlan(planId);
          syncProfile();
          renderProfile();
          SB.toast(`已开通本地会员，到期时间 ${SB.fmtTime(state().profile.membership.expiresAt)}`, 'success');
          return;
        }
        if (act === 'redeem') {
          const code = SB.field(section, '#cardInput');
          if (!code) { SB.toast('请输入卡密', 'error'); return; }
          store.redeemCard(code);
          syncProfile();
          renderProfile();
          SB.toast(`卡密兑换成功，会员有效期至 ${SB.fmtTime(state().profile.membership.expiresAt)}`, 'success', 4200);
          return;
        }
        if (act === 'generate-card') {
          const planId = SB.field(section, '#cardPlanSelect') || 'month';
          const res = store.generateLocalCard(planId);
          const input = section.querySelector('#cardInput');
          if (input) input.value = res.code;
          SB.toast(`已生成本地体验卡密（${res.planName} ${res.days} 天），点击「立即兑换」即可使用`, 'success', 4200);
          return;
        }
        if (act === 'copy-invite') { SB.copyText(profile().inviteCode, '已复制邀请码'); return; }
        if (act === 'apply-invite') {
          const code = SB.field(section, '#inviteApplyInput');
          if (!code) { SB.toast('请输入邀请码', 'error'); return; }
          store.applyInvite(code);
          syncProfile();
          renderProfile();
          SB.toast('邀请码已绑定，已获得 7 天本地会员奖励', 'success');
          return;
        }
        if (act === 'change-password') {
          const oldPassword = section.querySelector('#pwdOld') ? section.querySelector('#pwdOld').value : '';
          const newPassword = section.querySelector('#pwdNew') ? section.querySelector('#pwdNew').value : '';
          const confirmPwd = section.querySelector('#pwdConfirm') ? section.querySelector('#pwdConfirm').value : '';
          if (newPassword !== confirmPwd) { SB.toast('两次输入的新密码不一致', 'error'); return; }
          store.changePassword({ oldPassword, newPassword });
          syncProfile();
          renderProfile();
          SB.toast('密码修改成功', 'success');
          return;
        }
        if (act === 'save-pet') {
          const enabled = section.querySelector('#petEnabled') ? section.querySelector('#petEnabled').checked : false;
          const styleEl = section.querySelector('input[name="petStyle"]:checked');
          const style = styleEl ? styleEl.value : 'star';
          const name = SB.field(section, '#petName') || '小星';
          const pet = store.setPet({ enabled, style, name });
          if (state().profile) state().profile.pet = pet;
          if (SB.applyPet) SB.applyPet(pet);
          renderProfile();
          SB.toast(enabled ? '页面宠物挂件已启用' : '页面宠物挂件已关闭', 'success');
          return;
        }
      } catch (err) {
        SB.toast((err && err.message) || String(err), 'error');
      }
    });
    section.addEventListener('click', (ev) => {
      const tab = ev.target.closest('.tab-row .tab-btn[data-tab]');
      if (tab && !tab.dataset.profileAct) {
        const allowed = ['member', 'invite', 'account', 'pet'];
        if (allowed.includes(tab.dataset.tab)) {
          state().profileTab = tab.dataset.tab;
          renderProfile();
        }
      }
    });
  }

  SB.views.profile = {
    render() { syncProfile(); renderProfile(); },
    refresh() { const s = $('.view[data-view="profile"]'); if (s && !s.hidden) renderProfile(); }
  };

  // ---------------------------------------------------------------- 社区聊天室

  function renderChat() {
    const section = $('.view[data-view="chat"]');
    if (!section) return;
    bindChat();
    const messages = state().chat || [];
    section.innerHTML = `
      <div class="chat-shell">
        <div class="chat-head">
          <div>
            <div class="chat-title">💬 星匣社区 · 本地聊天室</div>
            <div class="chat-sub">本地离线版：消息保存在当前浏览器的聊天记录中，刷新或重启后仍可查看；用于交流使用心得与问题反馈。</div>
          </div>
          <button class="btn ghost sm" data-chat-act="clear">清空聊天记录</button>
        </div>
        <div class="chat-messages" id="chatMessages">
          ${messages.length ? messages.map((m) => `
            <div class="chat-msg ${m.self ? 'self' : ''}">
              <div class="chat-avatar">${esc((m.author || '星').trim()[0].toUpperCase())}</div>
              <div class="chat-bubble">
                <div class="chat-meta"><b>${esc(m.author || '本地访客')}</b><span>${esc(SB.fmtTime(m.createdAt))}</span></div>
                <div class="chat-text">${esc(m.content)}</div>
              </div>
            </div>`).join('') : SB.emptyHtml('💬', '还没有聊天消息', '发送第一条消息，开始本地社区交流（Enter 发送，Shift+Enter 换行）')}
        </div>
        <div class="chat-input-row">
          <textarea id="chatInput" class="chat-input" rows="2" maxlength="500" placeholder="输入消息内容…（Enter 发送，Shift+Enter 换行）"></textarea>
          <button class="btn primary" data-chat-act="send">发送</button>
        </div>
      </div>`;
    scrollChat();
  }

  function scrollChat() {
    const box = $('#chatMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  async function sendChat() {
    const input = $('#chatInput');
    if (!input) return;
    const content = input.value.trim();
    if (!content) { SB.toast('消息不能为空', 'error'); return; }
    try {
      state().chat = store.sendChat(content);
      renderChat();
    } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
  }

  function bindChat() {
    if (chatBound) return;
    chatBound = true;
    const section = $('.view[data-view="chat"]');
    section.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-chat-act]');
      if (!btn) return;
      const act = btn.dataset.chatAct;
      if (act === 'send') { await sendChat(); return; }
      if (act === 'clear') {
        if (!(await SB.confirm('确定清空本机全部聊天记录吗？', { danger: true, okText: '清空' }))) return;
        try {
          state().chat = store.clearChat();
          renderChat();
          SB.toast('聊天记录已清空', 'success');
        } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
      }
    });
    section.addEventListener('keydown', (ev) => {
      if (ev.target && ev.target.id === 'chatInput' && ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        sendChat();
      }
    });
  }

  SB.views.chat = { render() { state().chat = store.listChat(); renderChat(); } };

  // ---------------------------------------------------------------- 公告与需求 / 反馈

  function renderNotices() {
    const section = $('.view[data-view="notices"]');
    if (!section) return;
    bindNotices();
    const st = state();
    const tab = st.noticeTab || 'announcements';
    const tabs = [
      { id: 'announcements', label: '公告', icon: '📣', count: (st.announcements || []).length },
      { id: 'requests', label: '软件需求', icon: '💡', count: (st.requests || []).length },
      { id: 'feedback', label: '问题反馈', icon: '💬', count: (st.feedback || []).length }
    ];
    const installedIds = new Set((st.installedPlugins || []).map((x) => x.id));
    let body = '';
    if (tab === 'announcements') {
      body = `
        <div class="section-head"><h3>全部公告</h3><button class="btn ghost sm" data-notice-act="mark-all-read">全部标为已读</button></div>
        <div class="notice-list">
          ${(st.announcements || []).map((a) => `
            <div class="notice-card ${a.read ? 'read' : ''}">
              <div class="notice-head">
                <div class="notice-title-row"><span class="badge ${a.tag === '公告' ? 'accent' : 'warn'}">${esc(a.tag || '公告')}</span><span class="notice-title">${esc(a.title)}</span>${a.read ? '<span class="badge">已读</span>' : '<span class="badge accent">未读</span>'}</div>
                <span class="notice-date">${esc(a.date || '')}</span>
              </div>
              <div class="notice-body">${esc(a.body)}</div>
              ${a.read ? '' : `<button class="btn ghost sm" data-notice-act="read" data-id="${esc(a.id)}">标为已读</button>`}
            </div>`).join('') || SB.emptyHtml('📣', '暂无公告', '')}
        </div>`;
    } else if (tab === 'requests') {
      body = `
        <div class="settings-grid">
          <div class="panel">
            <h3>💡 提交软件需求</h3>
            <label class="form-field"><span>需求分类</span>
              <select id="reqCategory"><option>功能需求</option><option>插件适配</option><option>体验优化</option><option>问题修复</option><option>其他</option></select>
            </label>
            <label class="form-field"><span>需求标题 *</span><input id="reqTitle" type="text" maxlength="80" placeholder="简单描述你的需求" /></label>
            <label class="form-field"><span>详细描述 *</span><textarea id="reqDetail" rows="5" maxlength="3000" placeholder="说明使用场景、期望效果等"></textarea></label>
            <label class="form-field"><span>联系方式（可选）</span><input id="reqContact" type="text" placeholder="邮箱 / 微信等" /></label>
            <div class="panel-actions"><button class="btn primary sm" data-notice-act="submit-request">提交需求</button></div>
            <div class="hint-box">本地离线版会将需求保存在本机列表，不会上传到服务器；可在右侧查看与删除，或导出后反馈给维护者。</div>
          </div>
          <div class="panel">
            <h3>我的需求记录（${(st.requests || []).length}）</h3>
            ${(st.requests || []).length ? `<div class="simple-list">${st.requests.map((r) => `<div class="simple-row"><div><b>[${esc(r.category)}] ${esc(r.title)}</b><small>${esc(r.detail)} · ${esc(SB.fmtTime(r.createdAt))}${r.contact ? ` · 联系：${esc(r.contact)}` : ''}</small><span class="badge accent">${esc(r.status)}</span></div><button class="btn danger sm" data-notice-act="delete-request" data-id="${esc(r.id)}">删除</button></div>`).join('')}</div>` : '<p class="muted">暂无需求记录。</p>'}
          </div>
        </div>`;
    } else {
      body = `
        <div class="settings-grid">
          <div class="panel">
            <h3>💬 提交问题反馈</h3>
            <label class="form-field"><span>关联插件（可选）</span>
              <select id="fbPlugin"><option value="">通用 / 其他</option>${st.plugins.filter((p) => installedIds.has(p.id)).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}（${esc(p.id)}）</option>`).join('')}</select>
            </label>
            <label class="form-field"><span>反馈内容 *</span><textarea id="fbContent" rows="6" maxlength="2000" placeholder="请描述遇到的问题、复现步骤或改进建议"></textarea></label>
            <label class="form-field"><span>联系方式（可选）</span><input id="fbContact" type="text" placeholder="邮箱 / 微信等" /></label>
            <div class="panel-actions"><button class="btn primary sm" data-notice-act="submit-feedback">提交反馈</button></div>
            <div class="hint-box">本地离线版会将反馈保存在本机列表，可在右侧查看与删除。</div>
          </div>
          <div class="panel">
            <h3>反馈记录（${(st.feedback || []).length}）</h3>
            ${(st.feedback || []).length ? `<div class="simple-list">${st.feedback.map((f) => `<div class="simple-row"><div><b>${esc(f.pluginName || '通用反馈')}${f.pluginId ? ` · ${esc(f.pluginId)}` : ''}</b><small>${esc(f.content)} · ${esc(SB.fmtTime(f.createdAt))}</small><span class="badge accent">${esc(f.status)}</span></div><button class="btn danger sm" data-notice-act="delete-feedback" data-id="${esc(f.id)}">删除</button></div>`).join('')}</div>` : '<p class="muted">暂无反馈记录。</p>'}
          </div>
        </div>`;
    }
    section.innerHTML = `<div class="tab-row">${SB.tabHtml(tabs, tab)}</div><div id="noticeBody">${body}</div>`;
  }

  function refreshNoticeLists() {
    const misc = store.state().misc;
    state().requests = misc.requests.slice();
    state().feedback = misc.feedback.slice();
    state().announcements = store.announcements();
  }

  function bindNotices() {
    if (noticesBound) return;
    noticesBound = true;
    const section = $('.view[data-view="notices"]');
    section.addEventListener('click', async (ev) => {
      const tab = ev.target.closest('[data-tab]');
      if (tab && !ev.target.closest('[data-notice-act]')) { state().noticeTab = tab.dataset.tab; renderNotices(); return; }
      const btn = ev.target.closest('[data-notice-act]');
      if (!btn) return;
      const act = btn.dataset.noticeAct;
      const id = btn.dataset.id;
      try {
        if (act === 'read') { state().announcements = store.readAnnouncement(id); renderNotices(); SB.updateNavCounts(); SB.updateTopbar(); return; }
        if (act === 'mark-all-read') {
          let list = state().announcements;
          for (const a of list) { if (!a.read) list = store.readAnnouncement(a.id); }
          state().announcements = list;
          renderNotices();
          SB.updateNavCounts();
          SB.updateTopbar();
          SB.toast('全部公告已标为已读', 'success');
          return;
        }
        if (act === 'submit-request') {
          store.addRequest({
            category: SB.field(section, '#reqCategory'),
            title: SB.field(section, '#reqTitle'),
            detail: SB.field(section, '#reqDetail'),
            contact: SB.field(section, '#reqContact')
          });
          refreshNoticeLists();
          renderNotices();
          SB.updateNavCounts();
          SB.toast('需求已提交并保存在本地', 'success');
          return;
        }
        if (act === 'delete-request') {
          store.deleteRequest(id);
          refreshNoticeLists();
          renderNotices();
          SB.updateNavCounts();
          SB.toast('需求记录已删除', 'success');
          return;
        }
        if (act === 'submit-feedback') {
          const sel = section.querySelector('#fbPlugin');
          const pluginId = sel ? sel.value : '';
          const plugin = state().plugins.find((p) => p.id === pluginId);
          store.addFeedback({
            pluginId,
            pluginName: plugin ? plugin.name : '',
            content: SB.field(section, '#fbContent'),
            contact: SB.field(section, '#fbContact')
          });
          refreshNoticeLists();
          renderNotices();
          SB.updateNavCounts();
          SB.toast('反馈已提交并保存在本地', 'success');
          return;
        }
        if (act === 'delete-feedback') {
          store.deleteFeedback(id);
          refreshNoticeLists();
          renderNotices();
          SB.updateNavCounts();
          SB.toast('反馈记录已删除', 'success');
        }
      } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
    });
  }

  SB.views.notices = {
    render() { refreshNoticeLists(); renderNotices(); },
    refresh() { const s = $('.view[data-view="notices"]'); if (s && !s.hidden) renderNotices(); }
  };

  // ---------------------------------------------------------------- 弹窗：公告 / 需求 / 反馈

  function openAnnouncementsModal() {
    const renderBody = () => {
      const list = state().announcements || [];
      return `<div class="notice-list">${list.map((a) => `
        <div class="notice-card ${a.read ? 'read' : ''}">
          <div class="notice-head">
            <div class="notice-title-row"><span class="badge ${a.tag === '公告' ? 'accent' : 'warn'}">${esc(a.tag || '公告')}</span><span class="notice-title">${esc(a.title)}</span>${a.read ? '' : '<span class="badge accent">未读</span>'}</div>
            <span class="notice-date">${esc(a.date || '')}</span>
          </div>
          <div class="notice-body">${esc(a.body)}</div>
          ${a.read ? '' : `<button class="btn ghost sm" data-ann-read="${esc(a.id)}">标为已读</button>`}
        </div>`).join('') || '<p class="muted">暂无公告</p>'}</div>`;
    };
    SB.dialog.open({
      title: '📣 公告中心',
      size: 'md',
      html: renderBody(),
      actions: [
        { label: '关闭', cls: 'ghost' },
        { label: '全部标为已读', cls: 'primary', onClick: async () => {
          let list = state().announcements;
          for (const a of list) { if (!a.read) list = store.readAnnouncement(a.id); }
          state().announcements = list;
          SB.updateNavCounts();
          SB.updateTopbar();
          SB.dialog.close();
          if (state().view === 'notices') renderNotices();
          if (state().view === 'home') renderHome();
          SB.toast('全部公告已标为已读', 'success');
        } }
      ],
      onMount(card) {
        card.addEventListener('click', (ev) => {
          const btn = ev.target.closest('[data-ann-read]');
          if (!btn) return;
          try {
            state().announcements = store.readAnnouncement(btn.dataset.annRead);
            SB.updateNavCounts();
            SB.updateTopbar();
            const body = card.querySelector('#modalBody');
            if (body) body.innerHTML = renderBody();
            if (state().view === 'notices') renderNotices();
            if (state().view === 'home') renderHome();
          } catch (e) { SB.toast(e.message || String(e), 'error'); }
        });
      }
    });
  }

  function openRequestModal() {
    const html = `
      <label class="form-field"><span>需求分类</span>
        <select id="mReqCategory"><option>功能需求</option><option>插件适配</option><option>体验优化</option><option>问题修复</option><option>其他</option></select>
      </label>
      <label class="form-field"><span>需求标题 *</span><input id="mReqTitle" type="text" maxlength="80" placeholder="简单描述你的需求" /></label>
      <label class="form-field"><span>详细描述 *</span><textarea id="mReqDetail" rows="5" maxlength="3000" placeholder="说明使用场景、期望效果等"></textarea></label>
      <label class="form-field"><span>联系方式（可选）</span><input id="mReqContact" type="text" placeholder="邮箱 / 微信等" /></label>
      <div class="hint-box">本地离线版会保存在本机「公告与需求」列表中，可随时查看或删除。</div>`;
    SB.dialog.open({
      title: '💡 提交软件需求',
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '提交需求', cls: 'primary', onClick: async (close, card) => {
          store.addRequest({
            category: SB.field(card, '#mReqCategory'),
            title: SB.field(card, '#mReqTitle'),
            detail: SB.field(card, '#mReqDetail'),
            contact: SB.field(card, '#mReqContact')
          });
          refreshNoticeLists();
          SB.updateNavCounts();
          if (state().view === 'notices') renderNotices();
          SB.toast('需求已提交并保存在本地', 'success');
        } }
      ]
    });
  }

  function openFeedbackModal(prefill) {
    const pre = prefill || {};
    const installedIds = new Set((state().installedPlugins || []).map((x) => x.id));
    const html = `
      <label class="form-field"><span>关联插件</span>
        <select id="mFbPlugin"><option value="">通用 / 其他</option>${state().plugins.filter((p) => installedIds.has(p.id) || p.id === pre.pluginId).map((p) => `<option value="${esc(p.id)}" ${pre.pluginId === p.id ? 'selected' : ''}>${esc(p.name)}（${esc(p.id)}）</option>`).join('')}</select>
      </label>
      <label class="form-field"><span>反馈内容 *</span><textarea id="mFbContent" rows="6" maxlength="2000" placeholder="请描述遇到的问题、复现步骤或改进建议"></textarea></label>
      <label class="form-field"><span>联系方式（可选）</span><input id="mFbContact" type="text" placeholder="邮箱 / 微信等" /></label>
      <div class="hint-box">本地离线版会将反馈保存在本机「公告与需求 → 问题反馈」列表中。</div>`;
    SB.dialog.open({
      title: '💬 提交问题反馈' + (pre.pluginName ? ` · ${pre.pluginName}` : ''),
      size: 'md',
      html,
      actions: [
        { label: '取消', cls: 'ghost' },
        { label: '提交反馈', cls: 'primary', onClick: async (close, card) => {
          const sel = card.querySelector('#mFbPlugin');
          const pluginId = sel ? sel.value : (pre.pluginId || '');
          const plugin = state().plugins.find((p) => p.id === pluginId);
          store.addFeedback({
            pluginId,
            pluginName: plugin ? plugin.name : (pre.pluginName || ''),
            content: SB.field(card, '#mFbContent'),
            contact: SB.field(card, '#mFbContact')
          });
          refreshNoticeLists();
          SB.updateNavCounts();
          if (state().view === 'notices') renderNotices();
          SB.toast('反馈已提交并保存在本地', 'success');
        } }
      ]
    });
  }

  // ---------------------------------------------------------------- 设置与诊断

  function computeUpdates() {
    const st = state();
    const pluginUpdates = [];
    st.installedPlugins.forEach((rec) => {
      const p = st.plugins.find((x) => x.id === rec.id);
      if (p && rec.version && p.version && p.version !== rec.version) {
        pluginUpdates.push({ id: p.id, name: p.name, currentVersion: rec.version, latestVersion: p.version });
      }
    });
    const componentUpdates = [];
    st.downloadedComponents.forEach((rec) => {
      const c = st.components.find((x) => x.id === rec.id);
      if (!c) return;
      const latest = c.latest || ((c.versions || [])[(c.versions || []).length - 1] || {}).version;
      if (latest && rec.version && latest !== rec.version) {
        componentUpdates.push({ id: c.id, name: c.name, installedVersion: rec.version, latestVersion: latest });
      }
    });
    return { currentVersion: core.VERSION, pluginUpdates, componentUpdates, note: '本地离线检查：对比已下载插件/组件记录与本地目录版本' };
  }

  function renderSettings() {
    const section = $('.view[data-view="settings"]');
    if (!section) return;
    bindSettings();
    const st = state();
    const info = st.info || {};
    const settings = st.settings || {};
    const diag = st.diagnostics;
    if (!diag && !diagLoading) {
      diagLoading = true;
      SB.diagInfo().then((d) => {
        state().diagnostics = d;
        diagLoading = false;
        if (state().view === 'settings') renderSettings();
      }).catch(() => { diagLoading = false; });
    }
    const logsData = st.logsData;
    const mode = settings.mode === 'plugins' ? 'plugins' : 'keeper';
    const usage = store.storageInfo();
    section.innerHTML = `
      <div class="settings-grid">
        <div class="panel">
          <h3>📁 下载与存储</h3>
          <p class="about-text">网页端下载的文件由浏览器统一保存到其默认下载目录（可在浏览器设置 → 下载内容中修改）；本地数据保存在当前浏览器的 localStorage。</p>
          <div class="kv">
            <div class="kv-row"><span class="kv-key">本地存储键名</span><span class="kv-val">${esc(usage.localStorageKey)}</span></div>
            <div class="kv-row"><span class="kv-key">已用存储空间</span><span class="kv-val">${esc(SB.fmtBytes(usage.localStorageBytes))}</span></div>
            <div class="kv-row"><span class="kv-key">数据位置</span><span class="kv-val">浏览器 localStorage（仅本机当前浏览器可读）</span></div>
          </div>
          <div class="panel-actions">
            <button class="btn primary sm" data-settings-act="backup">数据备份 / 导入</button>
          </div>
        </div>

        <div class="panel">
          <h3>🧭 启动模式</h3>
          <p class="about-text">保持器模式侧重多账号工作台；插件市场模式隐藏账号工作台，聚焦插件、组件与本地工具。所有功能入口仍然保留。</p>
          <div class="mode-cards">
            <button class="mode-card ${mode === 'keeper' ? 'active' : ''}" data-settings-act="set-mode" data-mode="keeper"><b>🗂️ 保持器模式</b><small>显示账号工作台（默认）</small></button>
            <button class="mode-card ${mode === 'plugins' ? 'active' : ''}" data-settings-act="set-mode" data-mode="plugins"><b>🧩 插件市场模式</b><small>聚焦插件与资源</small></button>
          </div>
          <div class="panel-actions" style="margin-top:14px">
            <button class="btn ghost sm" data-settings-act="install-pwa" id="settingsInstallPwa">安装为桌面应用（PWA）</button>
          </div>
          <div class="hint-box">将星匣工具箱安装为桌面/移动应用后，可从桌面图标独立窗口打开并离线使用；具体可用性取决于当前浏览器与访问方式（需通过 http://127.0.0.1 或 https 访问）。</div>
        </div>

        <div class="panel">
          <h3>📦 数据备份与缓存</h3>
          <p class="about-text">备份包含全部账号、Cookie、分组、自定义平台与字段模板；缓存清理会清除所有账号保存在本地的 Cookie 副本。</p>
          <div class="panel-actions">
            <button class="btn primary sm" data-settings-act="backup">打开备份 / 导入</button>
            <button class="btn ghost sm" data-settings-act="clear-cache">清空全部 Cookie 缓存</button>
          </div>
          <div class="hint-box">如需只清理某个账号的 Cookie，可到「账号工作台 → 账号 → Cookie 助手 → 清空 Cookie」。账号资料与分组不会被删除。</div>
        </div>

        <div class="panel">
          <h3>🔄 检查更新</h3>
          <p class="about-text">本地离线版会自动检查插件中心与本地组件版本；若存在已下载插件的可更新版本，会列在下方。</p>
          <div class="panel-actions"><button class="btn primary sm" data-settings-act="check-updates">检查更新</button></div>
          ${st.updateInfo ? `
            <div class="kv">
              <div class="kv-row"><span class="kv-key">当前版本</span><span class="kv-val">V${esc(st.updateInfo.currentVersion)}</span></div>
              <div class="kv-row"><span class="kv-key">检查结果</span><span class="kv-val">${st.updateInfo.pluginUpdates.length || st.updateInfo.componentUpdates.length ? `发现 ${st.updateInfo.pluginUpdates.length} 个插件更新、${st.updateInfo.componentUpdates.length} 个组件更新` : '已是最新本地版本'}</span></div>
              <div class="kv-row"><span class="kv-key">插件更新</span><span class="kv-val">${st.updateInfo.pluginUpdates.length ? st.updateInfo.pluginUpdates.map((u) => `${esc(u.name)} ${esc(u.currentVersion)} → ${esc(u.latestVersion)}`).join('；') : '无'}</span></div>
              <div class="kv-row"><span class="kv-key">组件更新</span><span class="kv-val">${st.updateInfo.componentUpdates.length ? st.updateInfo.componentUpdates.map((u) => `${esc(u.name)} ${esc(u.installedVersion)} → ${esc(u.latestVersion)}`).join('；') : '无'}</span></div>
              <div class="kv-row"><span class="kv-key">备注</span><span class="kv-val">${esc(st.updateInfo.note || '')}</span></div>
            </div>` : ''}
        </div>

        <div class="panel wide">
          <h3>🩺 诊断与运维</h3>
          <div class="diag-grid">
            <div class="kv">
              <div class="kv-row"><span class="kv-key">星匣版本</span><span class="kv-val">V${esc(diag ? diag.version : core.VERSION)}</span></div>
              <div class="kv-row"><span class="kv-key">运行环境</span><span class="kv-val">${esc(diag ? diag.environment : info.environment || 'Web 浏览器')}</span></div>
              <div class="kv-row"><span class="kv-key">浏览器内核</span><span class="kv-val">${esc(diag ? diag.userAgent : (info.userAgent || navigator.userAgent))}</span></div>
              <div class="kv-row"><span class="kv-key">系统环境</span><span class="kv-val">${esc(diag ? diag.platform : navigator.platform)}</span></div>
              <div class="kv-row"><span class="kv-key">屏幕分辨率</span><span class="kv-val">${esc(diag ? diag.screen : (info.screen || ''))}</span></div>
            </div>
            <div class="kv">
              <div class="kv-row"><span class="kv-key">账号数量</span><span class="kv-val">${esc(diag && diag.accountCount !== undefined ? diag.accountCount : st.accounts.length)}</span></div>
              <div class="kv-row"><span class="kv-key">已下载插件</span><span class="kv-val">${esc(diag && diag.installedPluginCount !== undefined ? diag.installedPluginCount : st.installedPlugins.length)}</span></div>
              <div class="kv-row"><span class="kv-key">已下载组件</span><span class="kv-val">${esc(diag && diag.downloadedComponentCount !== undefined ? diag.downloadedComponentCount : st.downloadedComponents.length)}</span></div>
              <div class="kv-row"><span class="kv-key">本地存储占用</span><span class="kv-val">${esc(diag ? SB.fmtBytes(diag.storageBytes) : SB.fmtBytes(usage.localStorageBytes))}</span></div>
              <div class="kv-row"><span class="kv-key">运行模式</span><span class="kv-val">${diag && diag.standalone ? 'PWA 独立窗口' : '浏览器标签页'}</span></div>
            </div>
          </div>
          <div class="panel-actions">
            <button class="btn primary sm" data-settings-act="export-diagnostics">导出诊断包（脱敏 JSON）</button>
            <button class="btn ghost sm" data-settings-act="load-logs">刷新日志</button>
            <button class="btn ghost sm" data-settings-act="refresh-diag">刷新诊断信息</button>
          </div>
          ${logsData ? `
            <div class="form-section">
              <div class="form-label-row"><span>最近日志（最新 200 行）</span><span class="muted">共 ${logsData.logs.length} 行</span></div>
              <pre class="log-pre">${esc(logsData.logs.join('\n') || '暂无日志')}</pre>
            </div>` : ''}
          <div class="hint-box">网页端无本地插件进程，插件与组件运行在电脑端；日志与诊断信息保存在当前浏览器，可导出为脱敏 JSON 用于问题排查。</div>
        </div>

        <div class="panel wide">
          <h3>ℹ️ 关于星匣工具箱</h3>
          <p class="about-text">星匣工具箱（StarBox）是全新的三端统一本地工具平台，功能对标经典多账号工具箱：多账号保持、插件中心、组件中心、应用中心、下载中心、本地工具、个人中心与诊断运维。电脑端、网页端、安卓端共享同一套功能矩阵与本地核心库。</p>
          <ul class="about-list">
            <li>版本：V${esc(core.VERSION)}（网页端 PWA · 本地完整版）</li>
            <li>数据位置：浏览器 localStorage（键名 ${esc(usage.localStorageKey)}）</li>
            <li>所有账号 Cookie、本地账户密码哈希与备份都只保存在本机，请妥善保管并定期导出备份</li>
            <li>运行组件、插件包与工具全部为星匣品牌独立整理，不包含旧品牌信息</li>
            <li>浏览器安全限制说明：网页端无法内嵌第三方登录页自动读取 Cookie，也无法直接运行 Windows 插件/组件；请使用配套的 Cookie 助手与电脑端/安卓端完成这些操作</li>
          </ul>
        </div>
      </div>`;
  }

  function bindSettings() {
    if (settingsBound) return;
    settingsBound = true;
    const section = $('.view[data-view="settings"]');
    section.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-settings-act]');
      if (!btn) return;
      const act = btn.dataset.settingsAct;
      try {
        if (act === 'backup') {
          if (SB.openBackupModal) SB.openBackupModal();
          return;
        }
        if (act === 'set-mode') {
          const mode = btn.dataset.mode;
          store.setSettings({ mode });
          SB.state.settings = store.getSettings();
          SB.applyMode();
          renderSettings();
          SB.toast(mode === 'plugins' ? '已切换到插件市场模式' : '已切换到保持器模式', 'success');
          return;
        }
        if (act === 'install-pwa') {
          if (typeof SB.installPwa === 'function') await SB.installPwa();
          else SB.toast('当前浏览器不支持或暂未满足 PWA 安装条件（需通过本地服务器或 HTTPS 访问）', 'info', 4200);
          return;
        }
        if (act === 'clear-cache') {
          if (!(await SB.confirm('确定清空所有账号保存在本地的 Cookie 副本吗？（不会删除账号资料、分组与自定义字段）', { danger: true, okText: '清空缓存' }))) return;
          const ids = state().accounts.map((a) => a.id);
          store.clearAccountCache(ids);
          const d = store.accountsState();
          state().accounts = d.accounts; state().groups = d.groups; state().platforms = d.platforms;
          SB.views.accounts.refresh();
          SB.toast(`已清理 ${ids.length} 个账号的 Cookie 缓存`, 'success');
          return;
        }
        if (act === 'check-updates') {
          state().updateInfo = computeUpdates();
          renderSettings();
          const u = state().updateInfo;
          SB.toast(u.pluginUpdates.length || u.componentUpdates.length ? '检查完成，发现可用更新' : '检查完成：当前已是最新本地版本', 'success');
          return;
        }
        if (act === 'refresh-diag') {
          state().diagnostics = await SB.diagInfo();
          renderSettings();
          SB.toast('诊断信息已刷新', 'success');
          return;
        }
        if (act === 'load-logs') {
          state().logsData = { logs: store.getLogs(), crashes: [] };
          renderSettings();
          return;
        }
        if (act === 'export-diagnostics') {
          const diagData = await SB.diagInfo();
          const data = {
            app: core.APP_NAME, version: core.VERSION, exportedAt: new Date().toISOString(),
            diagnostics: diagData,
            storage: store.storageInfo(),
            logs: store.getLogs(),
            accounts: state().accounts.map((a) => ({ id: a.id, name: a.name, platform: a.platform, hasCookies: a.hasCookies, cookieCount: a.cookieCount })),
            installedPlugins: state().installedPlugins.map((p) => ({ id: p.id, version: p.version, installedAt: p.installedAt })),
            downloadedComponents: state().downloadedComponents.map((c) => ({ id: c.id, version: c.version, downloadedAt: c.downloadedAt }))
          };
          SB.saveText(`starbox-diagnostics-${Date.now()}.json`, JSON.stringify(data, null, 2), { title: '导出诊断包' });
          return;
        }
      } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
    });
  }

  SB.views.settings = {
    render() { state().settings = store.getSettings(); renderSettings(); },
    refresh() { const s = $('.view[data-view="settings"]'); if (s && !s.hidden) renderSettings(); }
  };

  // ---------------------------------------------------------------- 对外

  SB.openAnnouncementsModal = openAnnouncementsModal;
  SB.openRequestModal = openRequestModal;
  SB.openFeedbackModal = openFeedbackModal;
  SB.renderNotices = renderNotices;
  SB.renderHome = renderHome;
  SB.openSettingsLogs = null;
})();
