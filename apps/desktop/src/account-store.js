'use strict';

/**
 * 星匣工具箱 · 账号工作台数据层
 *
 * 负责账号、分组、自定义平台库、自定义字段模板的本地持久化，
 * 以及批量导入、批量移动、Cookie 存取、完整备份导出/导入。
 * 数据文件：<userData>/accounts.json
 */

const path = require('path');
const { EventEmitter } = require('events');
const { readJson, writeJson } = require('./store');
const core = require('./starbox-core.js');

const GROUP_COLORS = ['#7c6cff', '#22d3ee', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6'];
const PLATFORM_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6'];

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max || 200);
}

function cleanCustomFields(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of Object.keys(input).slice(0, 50)) {
    const k = cleanStr(key, 40);
    if (!k) continue;
    out[k] = String(input[key] == null ? '' : input[key]).slice(0, 500);
  }
  return out;
}

function validUrl(url) {
  return /^https?:\/\/[^\s]+$/i.test(String(url || ''));
}

class AccountStore extends EventEmitter {
  constructor({ userData }) {
    super();
    this.userData = userData;
    this.file = path.join(userData, 'accounts.json');
    this.state = core.normalizeAccountState(readJson(this.file, core.defaultAccountState()));
    this.ensureDefaults();
  }

  ensureDefaults() {
    const s = this.state;
    if (!Array.isArray(s.groups) || !s.groups.length) {
      s.groups = [Object.assign({}, core.DEFAULT_GROUP)];
    }
    if (!s.groups.some((g) => g.id === 'default')) {
      s.groups.unshift(Object.assign({}, core.DEFAULT_GROUP));
    }
    for (const acc of s.accounts) {
      if (!acc.id) acc.id = core.uid('acc');
      if (!acc.groupId || !s.groups.some((g) => g.id === acc.groupId)) acc.groupId = 'default';
      if (!Array.isArray(acc.cookies)) acc.cookies = [];
      if (!acc.cookieHeader && acc.cookies.length) acc.cookieHeader = core.cookieHeaderFrom(acc.cookies);
      if (!acc.cookieHeader) acc.cookieHeader = '';
      if (!Array.isArray(acc.pluginIds)) acc.pluginIds = [];
      if (!acc.customFields || typeof acc.customFields !== 'object') acc.customFields = {};
    }
  }

  save() {
    writeJson(this.file, this.state);
  }

  emitChange() {
    this.save();
    this.emit('change');
  }

  // ---------------------------------------------------------------- 账号

  metaOf(acc) {
    const copy = Object.assign({}, acc);
    copy.cookies = undefined;
    delete copy.cookies;
    copy.cookieHeader = undefined;
    delete copy.cookieHeader;
    copy.hasCookies = Array.isArray(acc.cookies) ? acc.cookies.length > 0 : !!acc.cookieHeader;
    copy.cookieCount = Array.isArray(acc.cookies) ? acc.cookies.length : (acc.cookieHeader ? core.parseCookieHeader(acc.cookieHeader).length : 0);
    copy.groupName = core.groupNameOf(this.state, acc.groupId);
    return copy;
  }

  listMeta() {
    return this.state.accounts.map((a) => this.metaOf(a));
  }

  getRaw(id) {
    return this.state.accounts.find((a) => a.id === id) || null;
  }

  getMeta(id) {
    const acc = this.getRaw(id);
    return acc ? this.metaOf(acc) : null;
  }

  getCookies(id) {
    const acc = this.getRaw(id);
    if (!acc) return { id, cookies: [], cookieHeader: '' };
    return { id, cookies: core.getAccountCookies(acc), cookieHeader: core.getAccountCookieHeader(acc) };
  }

  getCookiesBatch(ids) {
    const list = Array.isArray(ids) && ids.length ? ids : this.state.accounts.map((a) => a.id);
    return list.map((id) => this.getCookies(id));
  }

  createAccount(input, state) {
    const data = input || {};
    const platform = core.findPlatform(state, data.platform || 'custom');
    let groupId = data.groupId;
    if (!state.groups.some((g) => g.id === groupId)) groupId = 'default';
    let targetUrl = core.normalizeUrl(data.targetUrl || platform.url || '');
    if (!targetUrl) targetUrl = platform.url || 'https://www.baidu.com';
    if (!validUrl(targetUrl)) throw new Error('账号网址格式不正确');
    const loginUrl = core.normalizeUrl(data.loginUrl || data.targetUrl || platform.loginUrl || platform.url || targetUrl);
    let name = cleanStr(data.name, 80);
    if (!name) {
      const count = state.accounts.filter((a) => a.platform === platform.id).length + 1;
      name = `${platform.tag || '账号'}${String(count).padStart(2, '0')}`;
    }
    const ts = Date.now();
    const acc = {
      id: core.uid('acc'),
      name,
      platform: platform.id,
      platformName: platform.name,
      platformTag: platform.tag || '通用',
      targetUrl,
      loginUrl: validUrl(loginUrl) ? loginUrl : targetUrl,
      groupId,
      remark: cleanStr(data.remark, 300),
      phone: cleanStr(data.phone, 80),
      uid: cleanStr(data.uid, 120),
      customFields: cleanCustomFields(data.customFields),
      cookies: core.sanitizeCookies(data.cookies),
      cookieHeader: '',
      pluginIds: Array.isArray(data.pluginIds) ? data.pluginIds.map(String).slice(0, 100) : [],
      createdAt: ts,
      updatedAt: ts,
      lastLoginAt: Number(data.lastLoginAt) || 0
    };
    if (acc.cookies.length) acc.cookieHeader = core.cookieHeaderFrom(acc.cookies);
    return acc;
  }

  addAccount(input) {
    const acc = this.createAccount(input, this.state);
    this.state.accounts.unshift(acc);
    this.emitChange();
    return this.metaOf(acc);
  }

  updateAccount(id, patch) {
    const acc = this.getRaw(id);
    if (!acc) throw new Error('账号不存在');
    const p = patch || {};
    if (p.name !== undefined) acc.name = cleanStr(p.name, 80) || acc.name;
    if (p.platform !== undefined) {
      const platform = core.findPlatform(this.state, p.platform);
      acc.platform = platform.id;
      acc.platformName = platform.name;
      acc.platformTag = platform.tag || '通用';
    }
    if (p.targetUrl !== undefined) {
      const url = core.normalizeUrl(p.targetUrl);
      if (!validUrl(url)) throw new Error('账号网址格式不正确');
      acc.targetUrl = url;
    }
    if (p.loginUrl !== undefined) {
      const url = core.normalizeUrl(p.loginUrl);
      if (validUrl(url)) acc.loginUrl = url;
    }
    if (p.groupId !== undefined) {
      if (!this.state.groups.some((g) => g.id === p.groupId)) throw new Error('目标分组不存在');
      acc.groupId = p.groupId;
    }
    if (p.remark !== undefined) acc.remark = cleanStr(p.remark, 300);
    if (p.phone !== undefined) acc.phone = cleanStr(p.phone, 80);
    if (p.uid !== undefined) acc.uid = cleanStr(p.uid, 120);
    if (p.customFields !== undefined) acc.customFields = cleanCustomFields(p.customFields);
    if (p.pluginIds !== undefined) acc.pluginIds = Array.isArray(p.pluginIds) ? p.pluginIds.map(String).slice(0, 100) : [];
    if (p.cookieHeader !== undefined) {
      const cookies = core.parseCookieInput(p.cookieHeader);
      acc.cookies = cookies;
      acc.cookieHeader = core.cookieHeaderFrom(cookies);
      if (cookies.length) acc.lastLoginAt = Date.now();
    }
    acc.updatedAt = Date.now();
    this.emitChange();
    return this.metaOf(acc);
  }

  deleteAccount(id) {
    const idx = this.state.accounts.findIndex((a) => a.id === id);
    if (idx < 0) return false;
    this.state.accounts.splice(idx, 1);
    this.emitChange();
    return true;
  }

  deleteBatch(ids) {
    const set = new Set((ids || []).map(String));
    const before = this.state.accounts.length;
    this.state.accounts = this.state.accounts.filter((a) => !set.has(a.id));
    const removed = before - this.state.accounts.length;
    if (removed) this.emitChange();
    return removed;
  }

  moveToGroup(ids, groupId) {
    if (!this.state.groups.some((g) => g.id === groupId)) throw new Error('目标分组不存在');
    const set = new Set((ids || []).map(String));
    let count = 0;
    for (const acc of this.state.accounts) {
      if (set.has(acc.id) && acc.groupId !== groupId) {
        acc.groupId = groupId;
        acc.updatedAt = Date.now();
        count += 1;
      }
    }
    if (count) this.emitChange();
    return count;
  }

  setCookies(id, cookies) {
    const acc = this.getRaw(id);
    if (!acc) throw new Error('账号不存在');
    const list = core.sanitizeCookies(cookies);
    acc.cookies = list;
    acc.cookieHeader = core.cookieHeaderFrom(list);
    if (list.length) acc.lastLoginAt = Date.now();
    acc.updatedAt = Date.now();
    this.emitChange();
    return this.metaOf(acc);
  }

  setCookiesInput(id, input) {
    const cookies = typeof input === 'string' ? core.parseCookieInput(input) : core.sanitizeCookies(input);
    if (!cookies.length) throw new Error('没有解析到有效的 Cookie');
    return this.setCookies(id, cookies);
  }

  clearCookies(id) {
    return this.setCookies(id, []);
  }

  batchAdd(entries) {
    const list = Array.isArray(entries) ? entries : [];
    let imported = 0;
    const created = [];
    const skipped = [];
    const existing = new Set(this.state.accounts.map(core.accountKey));
    for (const raw of list) {
      try {
        const entry = raw || {};
        let groupId = 'default';
        const groupName = cleanStr(entry.groupName, 40);
        if (groupName) {
          let group = this.state.groups.find((g) => g.name === groupName);
          if (!group) {
            const color = GROUP_COLORS[this.state.groups.length % GROUP_COLORS.length];
            group = { id: core.uid('grp'), name: groupName, color, icon: '📁', createdAt: Date.now() };
            this.state.groups.push(group);
          }
          groupId = group.id;
        }
        const platform = core.findPlatform(this.state, entry.platform || 'custom');
        const payload = Object.assign({}, entry, { platform: platform.id, groupId });
        const acc = this.createAccount(payload, this.state);
        const key = core.accountKey(acc);
        if (existing.has(key)) { skipped.push({ name: acc.name, reason: '重复账号' }); continue; }
        existing.add(key);
        this.state.accounts.unshift(acc);
        created.push(this.metaOf(acc));
        imported += 1;
      } catch (err) {
        skipped.push({ name: cleanStr(raw && raw.name, 80), reason: err.message || String(err) });
      }
    }
    if (imported) this.emitChange();
    return { imported, skipped, accounts: created };
  }

  // ---------------------------------------------------------------- 分组

  listGroups() {
    return this.state.groups.map((g) => Object.assign({}, g, {
      count: this.state.accounts.filter((a) => a.groupId === g.id).length,
      isDefault: g.id === 'default'
    }));
  }

  addGroup(input) {
    const name = cleanStr(input && input.name, 40);
    if (!name) throw new Error('请输入分组名称');
    if (this.state.groups.some((g) => g.name === name)) throw new Error('分组名称已存在');
    const group = {
      id: core.uid('grp'),
      name,
      color: cleanStr(input && input.color, 20) || GROUP_COLORS[this.state.groups.length % GROUP_COLORS.length],
      icon: cleanStr(input && input.icon, 8) || '📁',
      createdAt: Date.now()
    };
    this.state.groups.push(group);
    this.emitChange();
    return Object.assign({}, group, { count: 0 });
  }

  updateGroup(id, patch) {
    const group = this.state.groups.find((g) => g.id === id);
    if (!group) throw new Error('分组不存在');
    const p = patch || {};
    if (p.name !== undefined) {
      const name = cleanStr(p.name, 40);
      if (!name) throw new Error('分组名称不能为空');
      if (this.state.groups.some((g) => g.id !== id && g.name === name)) throw new Error('分组名称已存在');
      group.name = name;
    }
    if (p.color !== undefined) group.color = cleanStr(p.color, 20) || group.color;
    if (p.icon !== undefined) group.icon = cleanStr(p.icon, 8) || group.icon;
    this.emitChange();
    return Object.assign({}, group);
  }

  deleteGroup(id) {
    if (id === 'default') throw new Error('默认分组不能删除');
    const idx = this.state.groups.findIndex((g) => g.id === id);
    if (idx < 0) throw new Error('分组不存在');
    const moved = this.state.accounts.filter((a) => a.groupId === id).length;
    this.state.groups.splice(idx, 1);
    for (const acc of this.state.accounts) {
      if (acc.groupId === id) acc.groupId = 'default';
    }
    this.emitChange();
    return { moved };
  }

  // ---------------------------------------------------------------- 平台库

  listPlatforms() {
    return core.allPlatforms(this.state);
  }

  addPlatform(input) {
    const name = cleanStr(input && input.name, 60);
    if (!name) throw new Error('请输入平台名称');
    const tag = cleanStr(input && input.tag, 20) || name.slice(0, 4);
    const url = core.normalizeUrl(input && input.url);
    if (!validUrl(url)) throw new Error('平台网址格式不正确');
    if (core.allPlatforms(this.state).some((p) => p.name === name || p.tag === tag)) throw new Error('平台名称或标签已存在');
    const platform = {
      id: core.uid('plat'),
      name,
      tag,
      url,
      loginUrl: url,
      domainKey: '',
      iconColor: cleanStr(input && input.iconColor, 20) || PLATFORM_COLORS[this.state.customPlatforms.length % PLATFORM_COLORS.length],
      iconEmoji: cleanStr(input && input.iconEmoji, 8) || '🌐',
      defaultCookies: [],
      isCustom: true,
      createdAt: Date.now()
    };
    this.state.customPlatforms.push(platform);
    this.emitChange();
    return platform;
  }

  deletePlatform(id) {
    const idx = this.state.customPlatforms.findIndex((p) => p.id === id);
    if (idx < 0) throw new Error('只能删除自定义平台');
    this.state.customPlatforms.splice(idx, 1);
    this.emitChange();
    return true;
  }

  // ---------------------------------------------------------------- 字段模板

  getFieldTemplates() {
    return this.state.fieldTemplates.slice();
  }

  saveFieldTemplates(list) {
    const out = [];
    for (const item of Array.isArray(list) ? list : []) {
      const k = cleanStr(item, 40);
      if (k && !out.includes(k)) out.push(k);
      if (out.length >= 50) break;
    }
    this.state.fieldTemplates = out;
    this.emitChange();
    return out;
  }

  // ---------------------------------------------------------------- 备份导入导出

  exportBackup() {
    return {
      app: core.APP_NAME,
      schema: 1,
      exportedAt: new Date().toISOString(),
      accounts: this.state.accounts.map((a) => Object.assign({}, a)),
      groups: this.state.groups.map((g) => Object.assign({}, g)),
      customPlatforms: this.state.customPlatforms.map((p) => Object.assign({}, p)),
      fieldTemplates: this.state.fieldTemplates.slice()
    };
  }

  importBackup(textOrObj) {
    let data = textOrObj;
    if (typeof data === 'string') {
      const parsed = core.tryParseJson(data);
      if (!parsed.ok) throw new Error('备份内容不是合法的 JSON');
      data = parsed.value;
    }
    if (!data || typeof data !== 'object') throw new Error('备份内容无效');
    if (Array.isArray(data)) data = { accounts: data };
    if (!Array.isArray(data.accounts)) throw new Error('备份中缺少账号列表');
    const next = core.normalizeAccountState({
      accounts: data.accounts,
      groups: Array.isArray(data.groups) ? data.groups : this.state.groups,
      customPlatforms: Array.isArray(data.customPlatforms) ? data.customPlatforms : this.state.customPlatforms,
      fieldTemplates: Array.isArray(data.fieldTemplates) ? data.fieldTemplates : this.state.fieldTemplates
    });
    // 规范化每条账号记录
    next.accounts = next.accounts.filter((a) => a && typeof a === 'object').map((a) => Object.assign({}, a));
    next.groups = next.groups.filter((g) => g && g.id && g.name).map((g) => Object.assign({ id: String(g.id), name: cleanStr(g.name, 40), color: cleanStr(g.color, 20) || '#7c6cff', icon: cleanStr(g.icon, 8) || '📁' }, g));
    next.customPlatforms = next.customPlatforms.filter((p) => p && p.id && p.name).map((p) => Object.assign({}, p, { isCustom: true }));
    this.state = core.normalizeAccountState(next);
    this.ensureDefaults();
    for (const acc of this.state.accounts) {
      if (!acc.groupId || !this.state.groups.some((g) => g.id === acc.groupId)) acc.groupId = 'default';
      if (!Array.isArray(acc.cookies)) acc.cookies = [];
      if (!acc.cookieHeader) acc.cookieHeader = acc.cookies.length ? core.cookieHeaderFrom(acc.cookies) : '';
      if (!Array.isArray(acc.pluginIds)) acc.pluginIds = [];
      if (!acc.customFields || typeof acc.customFields !== 'object') acc.customFields = {};
      if (!acc.createdAt) acc.createdAt = Date.now();
      if (!acc.updatedAt) acc.updatedAt = Date.now();
    }
    this.emitChange();
    return {
      accounts: this.state.accounts.length,
      groups: this.state.groups.length,
      customPlatforms: this.state.customPlatforms.length,
      fieldTemplates: this.state.fieldTemplates.length
    };
  }
}

module.exports = { AccountStore };
