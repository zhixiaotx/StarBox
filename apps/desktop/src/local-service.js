'use strict';

/**
 * 星匣工具箱 · 本地账户、会员、公告、需求反馈、社区、应用与诊断服务
 *
 * 原软件依赖在线服务器的能力（登录注册、会员套餐、卡密、邀请、订单、公告、
 * 聊天室、软件需求、诊断上报等）在这里全部提供本地离线等价实现：
 * 数据保存在 <userData>/profile.json 与 <userData>/misc.json，卡密使用带校验的本地算法。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { readJson, writeJson } = require('./store');
const core = require('./starbox-core.js');

const DAY = 24 * 60 * 60 * 1000;
const PET_STYLES = ['star', 'cat', 'robot'];

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max || 200);
}

class LocalService extends EventEmitter {
  constructor({ userData, infoProvider }) {
    super();
    this.userData = userData;
    this.infoProvider = typeof infoProvider === 'function' ? infoProvider : () => ({});
    this.profileFile = path.join(userData, 'profile.json');
    this.miscFile = path.join(userData, 'misc.json');
    this.logsDir = path.join(userData, 'logs');
    this.crashesDir = path.join(userData, 'crashes');
    this.logFile = path.join(this.logsDir, 'starbox.log');
    this.profile = this.loadProfile();
    this.misc = this.loadMisc();
    fs.mkdirSync(this.logsDir, { recursive: true });
    fs.mkdirSync(this.crashesDir, { recursive: true });
    this.log('应用启动');
  }

  // ---------------------------------------------------------------- 基础存取

  loadProfile() {
    const def = {
      schema: 1,
      users: [],
      currentUserId: '',
      pet: { enabled: false, style: 'star', name: '小星' },
      device: { id: core.uid('dev'), name: os.hostname() || '本机', platform: process.platform }
    };
    const saved = readJson(this.profileFile, def);
    const out = Object.assign({}, def, saved && typeof saved === 'object' ? saved : {});
    if (!Array.isArray(out.users)) out.users = [];
    if (!out.pet || typeof out.pet !== 'object') out.pet = def.pet;
    if (!out.device || typeof out.device !== 'object') out.device = def.device;
    if (!out.device.id) out.device.id = def.device.id;
    if (!PET_STYLES.includes(out.pet.style)) out.pet.style = 'star';
    return out;
  }

  saveProfile() {
    writeJson(this.profileFile, this.profile);
  }

  loadMisc() {
    const def = { schema: 1, readAnnouncements: [], requests: [], feedback: [], chat: [], apps: [] };
    const saved = readJson(this.miscFile, def);
    const out = Object.assign({}, def, saved && typeof saved === 'object' ? saved : {});
    for (const key of ['readAnnouncements', 'requests', 'feedback', 'chat', 'apps']) {
      if (!Array.isArray(out[key])) out[key] = [];
    }
    return out;
  }

  saveMisc() {
    writeJson(this.miscFile, this.misc);
  }

  currentUser() {
    if (!this.profile.currentUserId) return null;
    return this.profile.users.find((u) => u.id === this.profile.currentUserId) || null;
  }

  membershipOf(user) {
    const m = (user && user.membership) || { planId: '', planName: '', expiresAt: 0 };
    const active = Number(m.expiresAt) > Date.now();
    const daysLeft = active ? Math.ceil((Number(m.expiresAt) - Date.now()) / DAY) : 0;
    return { active, planId: m.planId || '', planName: m.planName || '', expiresAt: Number(m.expiresAt) || 0, daysLeft };
  }

  profilePublic() {
    const user = this.currentUser();
    const invites = user ? this.profile.users.filter((u) => u.invitedBy && u.invitedBy === user.inviteCode) : [];
    return {
      loggedIn: !!user,
      user: user ? {
        id: user.id,
        username: user.username,
        nickname: user.nickname || user.username,
        email: user.email || '',
        createdAt: user.createdAt
      } : null,
      membership: user ? this.membershipOf(user) : { active: false, planId: '', planName: '', expiresAt: 0, daysLeft: 0 },
      orders: user ? (user.orders || []).slice().reverse() : [],
      entitlements: user ? (user.entitlements || []).slice().reverse() : [],
      inviteCode: user ? user.inviteCode : '',
      invitedBy: user ? user.invitedBy || '' : '',
      invites: invites.map((u) => ({ id: u.id, username: u.username, nickname: u.nickname || u.username, joinedAt: u.createdAt })),
      device: {
        id: this.profile.device.id,
        name: this.profile.device.name,
        platform: this.profile.device.platform,
        current: true
      },
      pet: Object.assign({}, this.profile.pet),
      plans: core.PLANS
    };
  }

  // ---------------------------------------------------------------- 本地账户

  register(input) {
    const username = cleanStr(input && input.username, 32);
    const password = String((input && input.password) || '');
    const nickname = cleanStr(input && input.nickname, 32) || username;
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/.test(username)) throw new Error('用户名需为 2-24 位字母、数字、下划线或中文');
    if (password.length < 6) throw new Error('密码至少 6 位');
    if (this.profile.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new Error('该用户名已存在');
    const salt = core.randomHex(16);
    const user = {
      id: core.uid('usr'),
      username,
      nickname,
      email: cleanStr(input && input.email, 80),
      salt,
      passwordHash: core.hashPassword(password, salt),
      createdAt: Date.now(),
      inviteCode: core.makeInviteCode(),
      invitedBy: '',
      membership: { planId: '', planName: '', expiresAt: 0 },
      orders: [],
      entitlements: []
    };
    this.profile.users.push(user);
    this.profile.currentUserId = user.id;
    this.saveProfile();
    this.log(`本地账号注册并登录：${username}`);
    return this.profilePublic();
  }

  login(input) {
    const username = cleanStr(input && input.username, 32);
    const password = String((input && input.password) || '');
    const user = this.profile.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user) throw new Error('本地账号不存在，请先注册');
    if (core.hashPassword(password, user.salt) !== user.passwordHash) throw new Error('密码不正确');
    this.profile.currentUserId = user.id;
    this.saveProfile();
    this.log(`本地账号登录：${username}`);
    return this.profilePublic();
  }

  logout() {
    this.profile.currentUserId = '';
    this.saveProfile();
    return this.profilePublic();
  }

  changePassword(input) {
    const user = this.currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const oldPassword = String((input && input.oldPassword) || '');
    const newPassword = String((input && input.newPassword) || '');
    if (core.hashPassword(oldPassword, user.salt) !== user.passwordHash) throw new Error('当前密码不正确');
    if (newPassword.length < 6) throw new Error('新密码至少 6 位');
    user.salt = core.randomHex(16);
    user.passwordHash = core.hashPassword(newPassword, user.salt);
    this.saveProfile();
    return this.profilePublic();
  }

  // ---------------------------------------------------------------- 会员 / 卡密 / 邀请

  extendMembership(user, planId, planName, days) {
    const base = Math.max(Date.now(), Number(user.membership.expiresAt) || 0);
    user.membership = {
      planId: planId || user.membership.planId || 'month',
      planName: planName || user.membership.planName || '本地会员',
      expiresAt: base + Math.max(1, Number(days) || 30) * DAY
    };
    return user.membership;
  }

  purchasePlan(planId) {
    const user = this.currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const plan = core.PLANS.find((p) => p.id === planId);
    if (!plan) throw new Error('会员套餐不存在');
    const now = Date.now();
    const m = this.extendMembership(user, plan.id, plan.name, plan.days);
    const order = {
      id: core.uid('ord'),
      type: 'plan',
      title: `开通${plan.name}`,
      amount: 0,
      days: plan.days,
      status: '已开通',
      createdAt: now,
      note: '本地离线版免费开通'
    };
    user.orders.push(order);
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: plan.id, planName: plan.name, days: plan.days, source: 'plan', createdAt: now, expiresAt: m.expiresAt });
    this.saveProfile();
    this.log(`本地开通会员：${plan.name}（${plan.days} 天）`);
    return this.profilePublic();
  }

  generateLocalCard(planId) {
    const plan = core.PLANS.find((p) => p.id === planId) || core.PLANS[0];
    return { code: core.generateCardKey(plan.id, plan.days), planId: plan.id, planName: plan.name, days: plan.days };
  }

  redeemCard(rawCode) {
    const user = this.currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const parsed = core.parseCardKey(rawCode);
    if (!parsed.valid) throw new Error(parsed.error || '卡密无效');
    const now = Date.now();
    const m = this.extendMembership(user, parsed.planId, parsed.planName, parsed.days);
    user.orders.push({
      id: core.uid('ord'), type: 'card', title: `卡密兑换 · ${parsed.planName}`, amount: 0,
      days: parsed.days, status: '已开通', createdAt: now, note: parsed.code.replace(/^SBX-/, 'SBX-****-')
    });
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: parsed.planId, planName: parsed.planName, days: parsed.days, source: 'card', createdAt: now, expiresAt: m.expiresAt });
    this.saveProfile();
    this.log(`卡密兑换成功：${parsed.planName} +${parsed.days} 天`);
    return this.profilePublic();
  }

  applyInvite(rawCode) {
    const user = this.currentUser();
    if (!user) throw new Error('请先登录本地账号');
    const code = cleanStr(rawCode, 20).toUpperCase();
    if (!/^SBX[A-Z0-9]{6}$/.test(code)) throw new Error('邀请码格式不正确');
    if (code === user.inviteCode) throw new Error('不能填写自己的邀请码');
    if (user.invitedBy) throw new Error('已经使用过邀请码');
    const inviter = this.profile.users.find((u) => u.inviteCode === code);
    if (!inviter) throw new Error('邀请码不存在');
    user.invitedBy = code;
    const m = this.extendMembership(user, 'invite', '邀请奖励', 7);
    user.entitlements.push({ id: core.uid('ent'), type: 'member', planId: 'invite', planName: '邀请奖励', days: 7, source: 'invite', createdAt: Date.now(), expiresAt: m.expiresAt });
    this.saveProfile();
    return this.profilePublic();
  }

  licenseSession() {
    const p = this.profilePublic();
    return {
      loggedIn: p.loggedIn,
      user: p.user,
      membership: {
        active: p.membership.active,
        planId: p.membership.planId || null,
        planName: p.membership.planName || '',
        expiresAt: p.membership.expiresAt,
        deviceLimit: 1,
        features: []
      },
      device: p.device,
      offline: true,
      serverTime: Date.now(),
      graceDays: 7
    };
  }

  licenseEntitlements() {
    const p = this.profilePublic();
    return {
      apps: [],
      plugins: p.entitlements.filter((e) => e.type === 'plugin'),
      signedToken: '',
      tokenExpiresAt: 0,
      serverTime: Date.now(),
      graceDays: 7
    };
  }

  // ---------------------------------------------------------------- 宠物

  setPet(patch) {
    const p = patch || {};
    if (p.enabled !== undefined) this.profile.pet.enabled = !!p.enabled;
    if (p.style !== undefined && PET_STYLES.includes(p.style)) this.profile.pet.style = p.style;
    if (p.name !== undefined) this.profile.pet.name = cleanStr(p.name, 12) || '小星';
    this.saveProfile();
    this.emit('pet', this.profile.pet);
    return Object.assign({}, this.profile.pet);
  }

  // ---------------------------------------------------------------- 公告

  announcements() {
    const read = new Set(this.misc.readAnnouncements);
    return core.LOCAL_ANNOUNCEMENTS.map((a) => Object.assign({}, a, { read: read.has(a.id) }));
  }

  markAnnouncementRead(id) {
    if (!this.misc.readAnnouncements.includes(id)) {
      this.misc.readAnnouncements.push(id);
      this.saveMisc();
    }
    return this.announcements();
  }

  // ---------------------------------------------------------------- 软件需求 / 反馈

  addRequest(input) {
    const title = cleanStr(input && input.title, 80);
    const detail = cleanStr(input && input.detail, 3000);
    if (title.length < 2) throw new Error('需求标题至少 2 个字');
    if (detail.length < 5) throw new Error('需求描述至少 5 个字');
    const item = {
      id: core.uid('req'),
      category: cleanStr(input && input.category, 30) || '其他',
      title,
      detail,
      contact: cleanStr(input && input.contact, 120),
      status: '已记录（本地离线）',
      createdAt: Date.now()
    };
    this.misc.requests.unshift(item);
    this.saveMisc();
    return item;
  }

  listRequests() { return this.misc.requests.slice(); }

  deleteRequest(id) {
    this.misc.requests = this.misc.requests.filter((r) => r.id !== id);
    this.saveMisc();
    return true;
  }

  addFeedback(input) {
    const content = cleanStr(input && input.content, 2000);
    if (content.length < 5) throw new Error('反馈内容至少 5 个字');
    const item = {
      id: core.uid('fb'),
      pluginId: cleanStr(input && input.pluginId, 80),
      pluginName: cleanStr(input && input.pluginName, 80),
      content,
      contact: cleanStr(input && input.contact, 120),
      status: '已记录（本地离线）',
      createdAt: Date.now()
    };
    this.misc.feedback.unshift(item);
    this.saveMisc();
    return item;
  }

  listFeedback() { return this.misc.feedback.slice(); }

  deleteFeedback(id) {
    this.misc.feedback = this.misc.feedback.filter((r) => r.id !== id);
    this.saveMisc();
    return true;
  }

  // ---------------------------------------------------------------- 本地社区（聊天室）

  listChat() {
    return this.misc.chat.slice(-200);
  }

  sendChat(input) {
    const content = cleanStr(typeof input === 'string' ? input : input && input.content, 500);
    if (!content) throw new Error('消息不能为空');
    const user = this.currentUser();
    const msg = {
      id: core.uid('msg'),
      author: (user && (user.nickname || user.username)) || '本地访客',
      content,
      createdAt: Date.now(),
      self: !!user
    };
    this.misc.chat.push(msg);
    if (this.misc.chat.length > 200) this.misc.chat = this.misc.chat.slice(-200);
    this.saveMisc();
    return this.misc.chat.slice(-200);
  }

  clearChat() {
    this.misc.chat = [];
    this.saveMisc();
    return [];
  }

  // ---------------------------------------------------------------- 应用中心（独立程序 / 快捷入口）

  listApps() { return this.misc.apps.slice(); }

  addApp(input) {
    const name = cleanStr(input && input.name, 60);
    const type = input && input.type === 'url' ? 'url' : 'file';
    if (!name) throw new Error('请输入应用名称');
    if (type === 'url') {
      const url = String((input && input.url) || '').trim();
      if (!/^https?:\/\//i.test(url)) throw new Error('请输入 http/https 网址');
      const entry = { id: core.uid('app'), name, type, url, path: '', addedAt: Date.now() };
      this.misc.apps.unshift(entry);
      this.saveMisc();
      return entry;
    }
    const filePath = String((input && input.path) || '').trim();
    if (!filePath || !fs.existsSync(filePath)) throw new Error('选择的程序文件不存在');
    const entry = { id: core.uid('app'), name, type: 'file', path: filePath, url: '', addedAt: Date.now() };
    this.misc.apps.unshift(entry);
    this.saveMisc();
    return entry;
  }

  removeApp(id) {
    this.misc.apps = this.misc.apps.filter((a) => a.id !== id);
    this.saveMisc();
    return true;
  }

  // ---------------------------------------------------------------- 日志与诊断

  log(message, level) {
    try {
      fs.mkdirSync(this.logsDir, { recursive: true });
      const line = `[${new Date().toISOString()}] [${level || 'INFO'}] ${String(message)}`;
      try {
        const stat = fs.statSync(this.logFile);
        if (stat.size > 2 * 1024 * 1024) fs.writeFileSync(this.logFile, '', 'utf8');
      } catch (e) { /* 日志文件尚未创建 */ }
      fs.appendFileSync(this.logFile, line + '\n', 'utf8');
    } catch (e) { /* 日志失败不影响主流程 */ }
  }

  getRecentLogs(limit) {
    try {
      const raw = fs.readFileSync(this.logFile, 'utf8');
      const lines = raw.split(/\r?\n/).filter(Boolean);
      return lines.slice(-(limit || 200));
    } catch (e) {
      return [];
    }
  }

  recordCrash(err) {
    try {
      fs.mkdirSync(this.crashesDir, { recursive: true });
      const file = path.join(this.crashesDir, `crash-${Date.now()}.log`);
      const text = `时间: ${new Date().toISOString()}\n版本: ${core.VERSION}\n平台: ${process.platform}\n进程: ${process.pid}\n信息: ${(err && (err.stack || err.message)) || String(err)}\n`;
      fs.writeFileSync(file, text, 'utf8');
      this.log(`捕获异常并记录崩溃日志：${(err && err.message) || err}`, 'ERROR');
    } catch (e) { /* ignore */ }
  }

  crashCount() {
    try {
      return fs.readdirSync(this.crashesDir).filter((f) => /^crash-.*\.log$/.test(f)).length;
    } catch (e) {
      return 0;
    }
  }

  clearCrashes() {
    try {
      for (const f of fs.readdirSync(this.crashesDir)) {
        if (/^crash-.*\.log$/.test(f)) fs.rmSync(path.join(this.crashesDir, f), { force: true });
      }
    } catch (e) { /* ignore */ }
    return true;
  }

  diagnosticsInfo() {
    const extra = this.infoProvider() || {};
    const mem = process.memoryUsage();
    return {
      version: core.VERSION,
      electron: process.versions.electron || '',
      chrome: process.versions.chrome || '',
      node: process.versions.node || '',
      platform: process.platform,
      arch: process.arch,
      os: `${os.type()} ${os.release()}`,
      hostname: os.hostname(),
      uptimeSeconds: Math.round(process.uptime()),
      memoryMB: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      logDir: this.logsDir,
      logFile: this.logFile,
      crashesDir: this.crashesDir,
      crashCount: this.crashCount(),
      userData: this.userData,
      ...extra
    };
  }

  exportDiagnostics() {
    const info = this.diagnosticsInfo();
    const p = this.profilePublic();
    const logs = this.getRecentLogs(120);
    let pluginProcesses = [];
    try {
      pluginProcesses = this.infoProvider().pluginProcesses || [];
    } catch (e) { pluginProcesses = []; }
    return {
      app: core.APP_NAME,
      exportedAt: new Date().toISOString(),
      info,
      accountSummary: { total: info.accountCount || 0, cookiesStripped: true },
      profile: {
        loggedIn: p.loggedIn,
        user: p.user ? { username: p.user.username, nickname: p.user.nickname, createdAt: p.user.createdAt } : null,
        membership: p.membership
      },
      pluginProcesses,
      logs,
      note: '诊断包已脱敏：不包含账号 Cookie、密码哈希与任何密钥。'
    };
  }

  // ---------------------------------------------------------------- 杂项读取

  readMisc() {
    return this.misc;
  }
}

module.exports = { LocalService, PET_STYLES };
