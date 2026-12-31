'use strict';

/**
 * 星匣工具箱 · 网页端本地数据层
 *
 * 所有数据保存在浏览器 localStorage（键名 starbox.web.v1），
 * 提供与电脑端一致的账号、分组、平台库、字段模板、本地账户、会员卡密、
 * 公告、需求、反馈、社区、应用、插件库、组件记录与日志能力。
 */
(function () {
  const core = window.StarBoxCore;
  const KEY = 'starbox.web.v1';
  const DAY = 24 * 60 * 60 * 1000;
  const PET_STYLES = ['star', 'cat', 'robot'];

  function cleanStr(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
  function validUrl(u) { return /^https?:\/\/[^\s]+$/i.test(String(u || '')); }
  function cleanCustomFields(input) {
    const out = {};
    if (!input || typeof input !== 'object') return out;
    Object.keys(input).slice(0, 50).forEach((key) => {
      const k = cleanStr(key, 40);
      if (k) out[k] = String(input[key] == null ? '' : input[key]).slice(0, 500);
    });
    return out;
  }

  function defaultState() {
    return {
      schema: 1,
      accounts: [],
      groups: [Object.assign({}, core.DEFAULT_GROUP)],
      customPlatforms: [],
      fieldTemplates: [],
      users: [],
      currentUserId: '',
      pet: { enabled: false, style: 'star', name: '小星' },
      device: { id: core.uid('dev'), name: '浏览器设备', platform: 'web' },
      misc: { readAnnouncements: [], requests: [], feedback: [], chat: [], apps: [] },
      settings: { mode: 'keeper' },
      installedPlugins: [],
      downloadedComponents: [],
      logs: [],
      downloads: []
    };
  }

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const saved = JSON.parse(raw);
      const def = defaultState();
      const out = Object.assign({}, def, saved && typeof saved === 'object' ? saved : {});
      out.misc = Object.assign({}, def.misc, out.misc && typeof out.misc === 'object' ? out.misc : {});
      ['readAnnouncements', 'requests', 'feedback', 'chat', 'apps'].forEach((k) => { if (!Array.isArray(out.misc[k])) out.misc[k] = []; });
      out.settings = Object.assign({}, def.settings, out.settings && typeof out.settings === 'object' ? out.settings : {});
      if (!out.settings.mode || !['keeper', 'plugins'].includes(out.settings.mode)) out.settings.mode = 'keeper';
      if (!out.pet || typeof out.pet !== 'object') out.pet = def.pet;
      if (!PET_STYLES.includes(out.pet.style)) out.pet.style = 'star';
      if (!out.device || typeof out.device !== 'object') out.device = def.device;
      if (!out.device.id) out.device.id = def.device.id;
      if (!Array.isArray(out.accounts)) out.accounts = [];
      if (!Array.isArray(out.groups) || !out.groups.length) out.groups = [Object.assign({}, core.DEFAULT_GROUP)];
      if (!out.groups.some((g) => g.id === 'default')) out.groups.unshift(Object.assign({}, core.DEFAULT_GROUP));
      if (!Array.isArray(out.customPlatforms)) out.customPlatforms = [];
      if (!Array.isArray(out.fieldTemplates)) out.fieldTemplates = [];
      if (!Array.isArray(out.users)) out.users = [];
      if (!Array.isArray(out.installedPlugins)) out.installedPlugins = [];
      if (!Array.isArray(out.downloadedComponents)) out.downloadedComponents = [];
      if (!Array.isArray(out.logs)) out.logs = [];
      if (!Array.isArray(out.downloads)) out.downloads = [];
      out.accounts.forEach((a) => {
        if (!a.id) a.id = core.uid('acc');
        if (!a.groupId || !out.groups.some((g) => g.id === a.groupId)) a.groupId = 'default';
        if (!Array.isArray(a.cookies)) a.cookies = [];
        if (!Array.isArray(a.pluginIds)) a.pluginIds = [];
        if (!a.customFields || typeof a.customFields !== 'object') a.customFields = {};
      });
      return out;
    } catch (e) {
      return defaultState();
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { /* 存储空间不足时由上层提示 */ throw new Error('浏览器本地存储空间不足，无法保存数据'); }
  }
  function log(message, level) {
    try {
      state.logs.push(`[${new Date().toISOString()}] [${level || 'INFO'}] ${message}`);
      if (state.logs.length > 500) state.logs = state.logs.slice(-500);
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- 账号

  function metaOf(acc) {
    const copy = Object.assign({}, acc);
    delete copy.cookies;
    delete copy.cookieHeader;
    copy.hasCookies = Array.isArray(acc.cookies) && acc.cookies.length > 0;
    copy.cookieCount = copy.hasCookies ? acc.cookies.length : 0;
    copy.groupName = core.groupNameOf(state, acc.groupId);
    return copy;
  }
  function accountsState() {
    return {
      accounts: state.accounts.map(metaOf),
      groups: state.groups.map((g) => Object.assign({}, g, { count: state.accounts.filter((a) => a.groupId === g.id).length, isDefault: g.id === 'default' })),
      platforms: core.allPlatforms(state),
      fieldTemplates: state.fieldTemplates.slice(),
      suggestedFields: core.SUGGESTED_FIELDS
    };
  }
  function getAccount(id) { return state.accounts.find((a) => a.id === id) || null; }
  function createAccount(input, st) {
    const data = input || {};
    const platform = core.findPlatform(st, data.platform || 'custom');
    let groupId = data.groupId;
    if (!st.groups.some((g) => g.id === groupId)) groupId = 'default';
    let targetUrl = core.normalizeUrl(data.targetUrl || platform.url || '');
    if (!targetUrl) targetUrl = platform.url || 'https://www.baidu.com';
    if (!validUrl(targetUrl)) throw new Error('账号网址格式不正确');
    const loginUrl = core.normalizeUrl(data.loginUrl || data.targetUrl || platform.loginUrl || platform.url || targetUrl);
    let name = cleanStr(data.name, 80);
    if (!name) name = `${platform.tag || '账号'}${String(st.accounts.filter((a) => a.platform === platform.id).length + 1).padStart(2, '0')}`;
    const ts = Date.now();
    const acc = {
      id: core.uid('acc'), name, platform: platform.id, platformName: platform.name, platformTag: platform.tag || '通用',
      targetUrl, loginUrl: validUrl(loginUrl) ? loginUrl : targetUrl, groupId,
      remark: cleanStr(data.remark, 300), phone: cleanStr(data.phone, 80), uid: cleanStr(data.uid, 120),
      customFields: cleanCustomFields(data.customFields), cookies: core.sanitizeCookies(data.cookies), cookieHeader: '',
      pluginIds: Array.isArray(data.pluginIds) ? data.pluginIds.map(String).slice(0, 100) : [],
      createdAt: ts, updatedAt: ts, lastLoginAt: Number(data.lastLoginAt) || 0
    };
    if (acc.cookies.length) acc.cookieHeader = core.cookieHeaderFrom(acc.cookies);
    return acc;
  }
  function addAccount(input) {
    const acc = createAccount(input, state);
    state.accounts.unshift(acc);
    log(`添加账号：${acc.name}`);
    save();
    return metaOf(acc);
  }
  function updateAccount(id, patch) {
    const acc = getAccount(id);
    if (!acc) throw new Error('账号不存在');
    const p = patch || {};
    if (p.name !== undefined) acc.name = cleanStr(p.name, 80) || acc.name;
    if (p.platform !== undefined) {
      const platform = core.findPlatform(state, p.platform);
      acc.platform = platform.id; acc.platformName = platform.name; acc.platformTag = platform.tag || '通用';
    }
    if (p.targetUrl !== undefined) {
      const url = core.normalizeUrl(p.targetUrl);
      if (!validUrl(url)) throw new Error('账号网址格式不正确');
      acc.targetUrl = url;
    }
    if (p.loginUrl !== undefined) { const u = core.normalizeUrl(p.loginUrl); if (validUrl(u)) acc.loginUrl = u; }
    if (p.groupId !== undefined) {
      if (!state.groups.some((g) => g.id === p.groupId)) throw new Error('目标分组不存在');
      acc.groupId = p.groupId;
    }
    if (p.remark !== undefined) acc.remark = cleanStr(p.remark, 300);
    if (p.phone !== undefined) acc.phone = cleanStr(p.phone, 80);
    if (p.uid !== undefined) acc.uid = cleanStr(p.uid, 120);
    if (p.customFields !== undefined) acc.customFields = cleanCustomFields(p.customFields);
    if (p.pluginIds !== undefined) acc.pluginIds = Array.isArray(p.pluginIds) ? p.pluginIds.map(String).slice(0, 100) : [];
    acc.updatedAt = Date.now();
    save();
    return metaOf(acc);
  }
  function deleteAccount(id) {
    const i = state.accounts.findIndex((a) => a.id === id);
    if (i < 0) return false;
    state.accounts.splice(i, 1);
    save();
    return true;
  }
  function deleteAccounts(ids) {
    const set = new Set((ids || []).map(String));
    const before = state.accounts.length;
    state.accounts = state.accounts.filter((a) => !set.has(a.id));
    save();
    return before - state.accounts.length;
  }
  function moveAccountsToGroup(ids, groupId) {
    if (!state.groups.some((g) => g.id === groupId)) throw new Error('目标分组不存在');
    const set = new Set((ids || []).map(String));
    let n = 0;
    state.accounts.forEach((a) => { if (set.has(a.id) && a.groupId !== groupId) { a.groupId = groupId; a.updatedAt = Date.now(); n += 1; } });
    save();
    return n;
  }
  function getCookiesBatch(ids) {
    const list = Array.isArray(ids) && ids.length ? ids : state.accounts.map((a) => a.id);
    return list.map((id) => {
      const acc = getAccount(id);
      return { id, cookies: acc ? core.getAccountCookies(acc) : [], cookieHeader: acc ? core.getAccountCookieHeader(acc) : '' };
    });
  }
  function setCookiesInput(id, text) {
    const acc = getAccount(id);
    if (!acc) throw new Error('账号不存在');
    const cookies = core.parseCookieInput(text);
    if (!cookies.length) throw new Error('没有解析到有效的 Cookie');
    acc.cookies = cookies;
    acc.cookieHeader = core.cookieHeaderFrom(cookies);
    acc.lastLoginAt = Date.now();
    acc.updatedAt = Date.now();
    save();
    return metaOf(acc);
  }
  function clearCookies(id) {
    const acc = getAccount(id);
    if (!acc) throw new Error('账号不存在');
    acc.cookies = []; acc.cookieHeader = ''; acc.updatedAt = Date.now();
    save();
    return metaOf(acc);
  }
  function clearAccountCache(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    list.forEach((id) => {
      const acc = getAccount(id);
      if (acc) { acc.cookies = []; acc.cookieHeader = ''; acc.updatedAt = Date.now(); }
    });
    save();
    return list.length;
  }
  function batchAddAccounts(entries) {
    const existing = new Set(state.accounts.map(core.accountKey));
    let imported = 0;
    const skipped = [];
    const colors = ['#7c6cff', '#22d3ee', '#f59e0b', '#10b981', '#ef4444', '#ec4899'];
    for (const raw of entries || []) {
      try {
        const entry = raw || {};
        let groupId = 'default';
        const groupName = cleanStr(entry.groupName, 40);
        if (groupName) {
          let g = state.groups.find((x) => x.name === groupName);
          if (!g) { g = { id: core.uid('grp'), name: groupName, color: colors[state.groups.length % colors.length], icon: '📁', createdAt: Date.now() }; state.groups.push(g); }
          groupId = g.id;
        }
        const platform = core.findPlatform(state, entry.platform || 'custom');
        const acc = createAccount(Object.assign({}, entry, { platform: platform.id, groupId }), state);
        const key = core.accountKey(acc);
        if (existing.has(key)) { skipped.push({ name: acc.name, reason: '重复账号' }); continue; }
        existing.add(key);
        state.accounts.unshift(acc);
        imported += 1;
      } catch (e) { skipped.push({ name: cleanStr(raw && raw.name, 80), reason: e.message || String(e) }); }
    }
    if (imported) { log(`批量导入账号：成功 ${imported} 个`); save(); }
    return { imported, skipped };
  }

  // ---------------------------------------------------------------- 分组 / 平台 / 字段模板

  function addGroup(input) {
    const name = cleanStr(input && input.name, 40);
    if (!name) throw new Error('请输入分组名称');
    if (state.groups.some((g) => g.name === name)) throw new Error('分组名称已存在');
    const colors = ['#7c6cff', '#22d3ee', '#f59e0b', '#10b981', '#ef4444', '#ec4899'];
    const g = { id: core.uid('grp'), name, color: cleanStr(input && input.color, 20) || colors[state.groups.length % colors.length], icon: cleanStr(input && input.icon, 8) || '📁', createdAt: Date.now() };
    state.groups.push(g);
    save();
    return g;
  }
  function updateGroup(id, patch) {
    const g = state.groups.find((x) => x.id === id);
    if (!g) throw new Error('分组不存在');
    const p = patch || {};
    if (p.name !== undefined) {
      const name = cleanStr(p.name, 40);
      if (!name) throw new Error('分组名称不能为空');
      if (state.groups.some((x) => x.id !== id && x.name === name)) throw new Error('分组名称已存在');
      g.name = name;
    }
    if (p.color !== undefined) g.color = cleanStr(p.color, 20) || g.color;
    if (p.icon !== undefined) g.icon = cleanStr(p.icon, 8) || g.icon;
    save();
    return g;
  }
  function deleteGroup(id) {
    if (id === 'default') throw new Error('默认分组不能删除');
    const i = state.groups.findIndex((g) => g.id === id);
    if (i < 0) throw new Error('分组不存在');
    state.groups.splice(i, 1);
    state.accounts.forEach((a) => { if (a.groupId === id) a.groupId = 'default'; });
    save();
    return true;
  }
  function addPlatform(input) {
    const name = cleanStr(input && input.name, 60);
    if (!name) throw new Error('请输入平台名称');
    const tag = cleanStr(input && input.tag, 20) || name.slice(0, 4);
    const url = core.normalizeUrl(input && input.url);
    if (!validUrl(url)) throw new Error('平台网址格式不正确');
    if (core.allPlatforms(state).some((p) => p.name === name || p.tag === tag)) throw new Error('平台名称或标签已存在');
    const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899'];
    const p = {
      id: core.uid('plat'), name, tag, url, loginUrl: url, domainKey: '',
      iconColor: cleanStr(input && input.iconColor, 20) || colors[state.customPlatforms.length % colors.length],
      iconEmoji: cleanStr(input && input.iconEmoji, 8) || '🌐', defaultCookies: [], isCustom: true, createdAt: Date.now()
    };
    state.customPlatforms.push(p);
    save();
    return p;
  }
  function deletePlatform(id) {
    const i = state.customPlatforms.findIndex((p) => p.id === id);
    if (i < 0) throw new Error('只能删除自定义平台');
    state.customPlatforms.splice(i, 1);
    save();
    return true;
  }
  function saveFieldTemplates(list) {
    const out = [];
    for (const item of Array.isArray(list) ? list : []) {
      const k = cleanStr(item, 40);
      if (k && !out.includes(k)) out.push(k);
      if (out.length >= 50) break;
    }
    state.fieldTemplates = out;
    save();
    return out;
  }

  // ---------------------------------------------------------------- 备份

  function exportBackup() {
    return {
      app: core.APP_NAME, schema: 1, exportedAt: new Date().toISOString(),
      accounts: state.accounts.map((a) => Object.assign({}, a)),
      groups: state.groups.map((g) => Object.assign({}, g)),
      customPlatforms: state.customPlatforms.map((p) => Object.assign({}, p)),
      fieldTemplates: state.fieldTemplates.slice()
    };
  }
  function importBackup(textOrObj) {
    let data = textOrObj;
    if (typeof data === 'string') {
      const parsed = core.tryParseJson(data);
      if (!parsed.ok) throw new Error('备份内容不是合法的 JSON');
      data = parsed.value;
    }
    if (!data || typeof data !== 'object') throw new Error('备份内容无效');
    if (Array.isArray(data)) data = { accounts: data };
    if (!Array.isArray(data.accounts)) throw new Error('备份中缺少账号列表');
    state.accounts = data.accounts.filter((a) => a && typeof a === 'object').map((a) => Object.assign({}, a));
    if (Array.isArray(data.groups)) state.groups = data.groups.filter((g) => g && g.id && g.name).map((g) => Object.assign({ id: String(g.id), name: cleanStr(g.name, 40), color: cleanStr(g.color, 20) || '#7c6cff', icon: cleanStr(g.icon, 8) || '📁' }, g));
    if (!state.groups.some((g) => g.id === 'default')) state.groups.unshift(Object.assign({}, core.DEFAULT_GROUP));
    if (Array.isArray(data.customPlatforms)) state.customPlatforms = data.customPlatforms.filter((p) => p && p.id && p.name).map((p) => Object.assign({}, p, { isCustom: true }));
    if (Array.isArray(data.fieldTemplates)) state.fieldTemplates = data.fieldTemplates.map((k) => cleanStr(k, 40)).filter(Boolean);
    state.accounts.forEach((a) => {
      if (!a.id) a.id = core.uid('acc');
      if (!a.groupId || !state.groups.some((g) => g.id === a.groupId)) a.groupId = 'default';
      if (!Array.isArray(a.cookies)) a.cookies = [];
      if (!a.cookieHeader) a.cookieHeader = a.cookies.length ? core.cookieHeaderFrom(a.cookies) : '';
      if (!Array.isArray(a.pluginIds)) a.pluginIds = [];
      if (!a.customFields || typeof a.customFields !== 'object') a.customFields = {};
      if (!a.createdAt) a.createdAt = Date.now();
      if (!a.updatedAt) a.updatedAt = Date.now();
    });
    save();
    return { accounts: state.accounts.length, groups: state.groups.length, customPlatforms: state.customPlatforms.length, fieldTemplates: state.fieldTemplates.length };
  }

  // ---------------------------------------------------------------- 本地账户 / 会员

  function currentUser() { return state.currentUserId ? (state.users.find((u) => u.id === state.currentUserId) || null) : null; }
  function membershipOf(user) {
    const m = (user && user.membership) || { planId: '', planName: '', expiresAt: 0 };
    const active = Number(m.expiresAt) > Date.now();
    return { active, planId: m.planId || '', planName: m.planName || '', expiresAt: Number(m.expiresAt) || 0, daysLeft: active ? Math.ceil((Number(m.expiresAt) - Date.now()) / DAY) : 0 };
  }
  function getProfile() {
    const user = currentUser();
    const invites = user ? state.users.filter((u) => u.invitedBy && u.invitedBy === user.inviteCode) : [];
    return {
      loggedIn: !!user,
      user: user ? { id: user.id, username: user.username, nickname: user.nickname || user.username, email: user.email || '', createdAt: user.createdAt } : null,
      membership: user ? membershipOf(user) : { active: false, planId: '', planName: '', expiresAt: 0, daysLeft: 0 },
      orders: user ? (user.orders || []).slice().reverse() : [],
      entitlements: user ? (user.entitlements || []).slice().reverse() : [],
      inviteCode: user ? user.inviteCode : '',
      invitedBy: user ? user.invitedBy || '' : '',
      invites: invites.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || u.username, joinedAt: u.createdAt })),
      device: { id: state.device.id, name: state.device.name || '浏览器设备', platform: 'web', current: true },
      pet: Object.assign({}, state.pet),
      plans: core.PLANS
    };
  }
  function register(input) {
    const username = cleanStr(input && input.username, 32);
    const password = String((input && input.password) || '');
    const nickname = cleanStr(input && input.nickname, 32) || username;
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/.test(username)) throw new Error('用户名需为 2-24 位字母、数字、下划线或中文');
    if (password.length < 6) throw new Error('密码至少 6 位');
    if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new Error('该用户名已存在');
    const salt = core.randomHex(16);
    const user = {
      id: core.uid('usr'), username, nickname, email: cleanStr(input && input.email, 80), salt,
      passwordHash: core.hashPassword(password, salt), createdAt: Date.now(), inviteCode: core.makeInviteCode(),
      invitedBy: '', membership: { planId: '', planName: '', expiresAt: 0 }, orders: [], entitlements: []
    };
    state.users.push(user);
    state.currentUserId = user.id;
    log(`本地账号注册并登录：${username}`);
    save();
    return getProfile();
  }
  function login(input) {
    const username = cleanStr(input && input.username, 32);
    const password = String((input && input.password) || '');
    const user = state.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user) throw new Error('本地账号不存在，请先注册');
    if (core.hashPassword(password, user.salt) !== user.passwordHash) throw new Error('密码不正确');
    state.currentUserId = user.id;
    log(`本地账号登录：${username}`);
    save();
    return getProfile();
  }
  function logout() { state.currentUserId = ''; save(); return getProfile(); }
  function changePassword(input) {
    const user = currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const oldPassword = String((input && input.oldPassword) || '');
    const newPassword = String((input && input.newPassword) || '');
    if (core.hashPassword(oldPassword, user.salt) !== user.passwordHash) throw new Error('当前密码不正确');
    if (newPassword.length < 6) throw new Error('新密码至少 6 位');
    user.salt = core.randomHex(16);
    user.passwordHash = core.hashPassword(newPassword, user.salt);
    save();
    return getProfile();
  }
  function extendMembership(user, planId, planName, days) {
    const base = Math.max(Date.now(), Number(user.membership.expiresAt) || 0);
    user.membership = { planId: planId || user.membership.planId || 'month', planName: planName || user.membership.planName || '本地会员', expiresAt: base + Math.max(1, Number(days) || 30) * DAY };
  }
  function purchasePlan(planId) {
    const user = currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const plan = core.PLANS.find((p) => p.id === planId);
    if (!plan) throw new Error('会员套餐不存在');
    const now = Date.now();
    extendMembership(user, plan.id, plan.name, plan.days);
    user.orders.push({ id: core.uid('ord'), type: 'plan', title: `开通${plan.name}`, amount: 0, days: plan.days, status: '已开通', createdAt: now, note: '本地离线版免费开通' });
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: plan.id, planName: plan.name, days: plan.days, source: 'plan', createdAt: now, expiresAt: user.membership.expiresAt });
    save();
    return getProfile();
  }
  function generateLocalCard(planId) {
    const plan = core.PLANS.find((p) => p.id === planId) || core.PLANS[0];
    return { code: core.generateCardKey(plan.id, plan.days), planId: plan.id, planName: plan.name, days: plan.days };
  }
  function redeemCard(rawCode) {
    const user = currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const parsed = core.parseCardKey(rawCode);
    if (!parsed.valid) throw new Error(parsed.error || '卡密无效');
    const now = Date.now();
    extendMembership(user, parsed.planId, parsed.planName, parsed.days);
    user.orders.push({ id: core.uid('ord'), type: 'card', title: `卡密兑换 · ${parsed.planName}`, amount: 0, days: parsed.days, status: '已开通', createdAt: now, note: parsed.code.replace(/^SBX-/, 'SBX-****-') });
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: parsed.planId, planName: parsed.planName, days: parsed.days, source: 'card', createdAt: now, expiresAt: user.membership.expiresAt });
    save();
    return getProfile();
  }
  function applyInvite(rawCode) {
    const user = currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const code = cleanStr(rawCode, 20).toUpperCase();
    if (!/^SBX[A-Z0-9]{6}$/.test(code)) throw new Error('邀请码格式不正确');
    if (code === user.inviteCode) throw new Error('不能填写自己的邀请码');
    if (user.invitedBy) throw new Error('已经使用过邀请码');
    if (!state.users.some((u) => u.inviteCode === code)) throw new Error('邀请码不存在');
    user.invitedBy = code;
    extendMembership(user, 'invite', '邀请奖励', 7);
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: 'invite', planName: '邀请奖励', days: 7, source: 'invite', createdAt: Date.now(), expiresAt: user.membership.expiresAt });
    save();
    return getProfile();
  }
  function setPet(patch) {
    const p = patch || {};
    if (p.enabled !== undefined) state.pet.enabled = !!p.enabled;
    if (p.style !== undefined && PET_STYLES.includes(p.style)) state.pet.style = p.style;
    if (p.name !== undefined) state.pet.name = cleanStr(p.name, 12) || '小星';
    save();
    return Object.assign({}, state.pet);
  }

  // ---------------------------------------------------------------- 公告 / 需求 / 反馈 / 社区 / 应用

  function announcements() {
    const read = new Set(state.misc.readAnnouncements);
    return core.LOCAL_ANNOUNCEMENTS.map((a) => Object.assign({}, a, { read: read.has(a.id) }));
  }
  function readAnnouncement(id) {
    if (!state.misc.readAnnouncements.includes(id)) { state.misc.readAnnouncements.push(id); save(); }
    return announcements();
  }
  function addRequest(input) {
    const title = cleanStr(input && input.title, 80);
    const detail = cleanStr(input && input.detail, 3000);
    if (title.length < 2) throw new Error('需求标题至少 2 个字');
    if (detail.length < 5) throw new Error('需求描述至少 5 个字');
    const item = { id: core.uid('req'), category: cleanStr(input && input.category, 30) || '其他', title, detail, contact: cleanStr(input && input.contact, 120), status: '已记录（本地离线）', createdAt: Date.now() };
    state.misc.requests.unshift(item);
    save();
    return item;
  }
  function deleteRequest(id) { state.misc.requests = state.misc.requests.filter((r) => r.id !== id); save(); return true; }
  function addFeedback(input) {
    const content = cleanStr(input && input.content, 2000);
    if (content.length < 5) throw new Error('反馈内容至少 5 个字');
    const item = { id: core.uid('fb'), pluginId: cleanStr(input && input.pluginId, 80), pluginName: cleanStr(input && input.pluginName, 80), content, contact: cleanStr(input && input.contact, 120), status: '已记录（本地离线）', createdAt: Date.now() };
    state.misc.feedback.unshift(item);
    save();
    return item;
  }
  function deleteFeedback(id) { state.misc.feedback = state.misc.feedback.filter((r) => r.id !== id); save(); return true; }
  function listChat() { return state.misc.chat.slice(-200); }
  function sendChat(content) {
    const text = cleanStr(content, 500);
    if (!text) throw new Error('消息不能为空');
    const u = currentUser();
    state.misc.chat.push({ id: core.uid('msg'), author: (u && (u.nickname || u.username)) || '本地访客', content: text, createdAt: Date.now(), self: !!u });
    if (state.misc.chat.length > 200) state.misc.chat = state.misc.chat.slice(-200);
    save();
    return listChat();
  }
  function clearChat() { state.misc.chat = []; save(); return []; }
  function listApps() { return state.misc.apps.slice(); }
  function addApp(input) {
    const name = cleanStr(input && input.name, 60);
    if (!name) throw new Error('请输入应用名称');
    const type = input && input.type === 'file' ? 'file' : 'url';
    if (type === 'url') {
      const url = String((input && input.url) || '').trim();
      if (!/^https?:\/\//i.test(url)) throw new Error('请输入 http/https 网址');
      const entry = { id: core.uid('app'), name, type: 'url', url, path: '', addedAt: Date.now() };
      state.misc.apps.unshift(entry);
      save();
      return entry;
    }
    throw new Error('网页端不支持直接添加本机程序，请使用网址快捷入口，或使用电脑端添加本机程序');
  }
  function removeApp(id) { state.misc.apps = state.misc.apps.filter((a) => a.id !== id); save(); return true; }

  // ---------------------------------------------------------------- 插件库 / 组件记录 / 设置

  function listInstalledPlugins() { return state.installedPlugins.slice(); }
  function markPluginInstalled(id, data) {
    const info = data || {};
    const existing = state.installedPlugins.find((p) => p.id === id);
    if (existing) {
      existing.installedAt = Date.now();
      if (info.version) existing.version = info.version;
    } else {
      state.installedPlugins.unshift({
        id, name: info.name || id, version: info.version || '', author: info.author || '星匣工作室',
        categoryName: info.categoryName || '插件', description: info.description || '', size: Number(info.size) || 0,
        packageUrl: info.packageUrl || '', icon: info.icon || '', installedAt: Date.now()
      });
    }
    log(`下载并收藏插件：${info.name || id}`);
    save();
    return listInstalledPlugins();
  }
  function uninstallPlugin(id) {
    state.installedPlugins = state.installedPlugins.filter((p) => p.id !== id);
    save();
    return true;
  }
  function listDownloadedComponents() { return state.downloadedComponents.slice(); }
  function markComponentDownloaded(id, data) {
    const info = data || {};
    const existing = state.downloadedComponents.find((c) => c.id === id);
    if (existing) {
      existing.downloadedAt = Date.now();
      if (info.version) existing.version = info.version;
    } else {
      state.downloadedComponents.unshift({ id, name: info.name || id, version: info.version || '', size: Number(info.size) || 0, downloadedAt: Date.now() });
    }
    log(`下载组件包：${info.name || id}`);
    save();
    return listDownloadedComponents();
  }
  function removeComponentRecord(id) {
    state.downloadedComponents = state.downloadedComponents.filter((c) => c.id !== id);
    save();
    return listDownloadedComponents();
  }
  function getSettings() { return Object.assign({ mode: 'keeper' }, state.settings); }
  function setSettings(patch) {
    const p = patch || {};
    if (p.mode === 'keeper' || p.mode === 'plugins') state.settings.mode = p.mode;
    save();
    return getSettings();
  }
  function getLogs() { return state.logs.slice(-200); }
  function storageInfo() {
    let bytes = 0;
    try { bytes = new Blob([localStorage.getItem(KEY) || '']).size; } catch (e) { bytes = 0; }
    return { localStorageBytes: bytes, localStorageKey: KEY };
  }
  function addDownloadRecord(task) {
    state.downloads.unshift(task);
    if (state.downloads.length > 50) state.downloads = state.downloads.slice(0, 50);
    save();
  }
  function removeDownloadRecord(id) {
    state.downloads = state.downloads.filter((d) => d.id !== id);
    save();
  }
  function clearDownloadRecords() { state.downloads = []; save(); }

  window.WebStore = {
    core, state: () => state, save,
    accountsState, addAccount, updateAccount, deleteAccount, deleteAccounts, moveAccountsToGroup,
    getCookiesBatch, setCookiesInput, clearCookies, clearAccountCache, batchAddAccounts,
    addGroup, updateGroup, deleteGroup, addPlatform, deletePlatform, saveFieldTemplates,
    exportBackup, importBackup,
    getProfile, register, login, logout, changePassword, purchasePlan, generateLocalCard, redeemCard, applyInvite, setPet,
    announcements, readAnnouncement, addRequest, deleteRequest, addFeedback, deleteFeedback,
    listChat, sendChat, clearChat, listApps, addApp, removeApp,
    listInstalledPlugins, markPluginInstalled, uninstallPlugin,
    listDownloadedComponents, markComponentDownloaded, removeComponentRecord,
    getSettings, setSettings, log, getLogs, storageInfo,
    addDownloadRecord, removeDownloadRecord, clearDownloadRecords
  };
})();
