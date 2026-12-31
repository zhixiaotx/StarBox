/**
 * 星匣工具箱（StarBox）共享核心库
 *
 * 纯函数实现：平台预设、账号/分组数据、Cookie 解析与导出、批量导入、卡密校验、
 * 本地账户密码哈希、离线工具箱计算等。电脑端 / 网页端 / 安卓离线工具页共用同一份实现，
 * 由 scripts/sync-shared.mjs 同步到 apps/desktop/renderer/core.js、apps/web/core.js、apps/android/assets/web/core.js。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StarBoxCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_NAME = '星匣工具箱';
  const VERSION = '1.0.0';

  // ---------------------------------------------------------------- 平台预设

  const PLATFORMS = [
    { id: 'custom', name: '自定义任意网站', tag: '自定义', url: 'https://www.baidu.com', loginUrl: 'https://www.baidu.com', domainKey: '', iconColor: '#6366f1', iconEmoji: '🌐', defaultCookies: [], isCustom: false },
    { id: 'fanqievideo', name: '番茄短剧/视频创作者中心', tag: '番茄短剧', url: 'https://pugc.yueduwuxian.com/fqvideo/home', loginUrl: 'https://pugc.yueduwuxian.com/fqvideo/home', domainKey: 'yueduwuxian.com', iconColor: '#ef4444', iconEmoji: '🍅', defaultCookies: ['sessionid', 'passport_csrf_token', 'uid_tt', 'sid_guard'], isCustom: false },
    { id: 'douyin_creator', name: '抖音创作者服务平台', tag: '抖音', url: 'https://creator.douyin.com/', loginUrl: 'https://creator.douyin.com/', domainKey: 'douyin.com', iconColor: '#10b981', iconEmoji: '🎵', defaultCookies: ['sessionid', 'sessionid_ss', 'passport_csrf_token'], isCustom: false },
    { id: 'kuaishou_creator', name: '快手创作者服务平台', tag: '快手', url: 'https://cp.kuaishou.com/profile', loginUrl: 'https://cp.kuaishou.com/', domainKey: 'kuaishou.com', iconColor: '#f59e0b', iconEmoji: '⚡', defaultCookies: ['kuaishou.server.web_st', 'userId'], isCustom: false },
    { id: 'channels_weixin', name: '微信视频号助手', tag: '视频号', url: 'https://channels.weixin.qq.com/', loginUrl: 'https://channels.weixin.qq.com/', domainKey: 'weixin.qq.com', iconColor: '#07c160', iconEmoji: '💬', defaultCookies: ['sessionid', 'token'], isCustom: false },
    { id: 'xiaohongshu_creator', name: '小红书创作者服务平台', tag: '小红书', url: 'https://creator.xiaohongshu.com/login', loginUrl: 'https://creator.xiaohongshu.com/login', domainKey: 'xiaohongshu.com', iconColor: '#ff2442', iconEmoji: '📕', defaultCookies: ['web_session', 'a1'], isCustom: false },
    { id: 'bilibili_creator', name: 'Bilibili 创作中心', tag: 'B站', url: 'https://member.bilibili.com/platform/home', loginUrl: 'https://passport.bilibili.com/login', domainKey: 'bilibili.com', iconColor: '#00aeec', iconEmoji: '📺', defaultCookies: ['SESSDATA', 'bili_jct', 'DedeUserID'], isCustom: false },
    { id: 'wechat_mp', name: '微信公众平台', tag: '公众号', url: 'https://mp.weixin.qq.com/', loginUrl: 'https://mp.weixin.qq.com/', domainKey: 'weixin.qq.com', iconColor: '#07c160', iconEmoji: '🟢', defaultCookies: ['slave_sid', 'slave_user', 'bizuin'], isCustom: false },
    { id: 'zhihu_creator', name: '知乎创作者平台', tag: '知乎', url: 'https://www.zhihu.com/creator', loginUrl: 'https://www.zhihu.com/signin', domainKey: 'zhihu.com', iconColor: '#0066ff', iconEmoji: '💡', defaultCookies: ['z_c0', '_xsrf'], isCustom: false },
    { id: 'baijiahao', name: '百度百家号创作者中心', tag: '百家号', url: 'https://baijiahao.baidu.com/builder/rc/home', loginUrl: 'https://baijiahao.baidu.com/', domainKey: 'baidu.com', iconColor: '#2932e1', iconEmoji: '🔷', defaultCookies: ['BDUSS', 'BAIDUID'], isCustom: false },
    { id: 'taobao_seller', name: '淘宝千牛/商家后台', tag: '千牛淘宝', url: 'https://myseller.taobao.com/', loginUrl: 'https://login.taobao.com/', domainKey: 'taobao.com', iconColor: '#ff5000', iconEmoji: '🛍️', defaultCookies: ['_tb_token_', 'cookie2'], isCustom: false }
  ];

  const SUGGESTED_FIELDS = [
    '负责人', '账号密码', '粉丝数量', '账号等级', '提现支付宝', '收益状态',
    '备用邮箱', '实名信息', '代理IP/节点', '二次验证码(2FA)', '签约主体'
  ];

  const DEFAULT_GROUP = { id: 'default', name: '默认分组', color: '#7c6cff', icon: '📁' };

  const COOKIE_FORMATS = [
    { id: 'cookie-phone', name: 'Cookie---手机号', desc: '每行 cookie---手机号，适合批量导入脚本' },
    { id: 'header', name: 'Cookie Header', desc: '带账号名的标准 Cookie 请求头' },
    { id: 'python', name: 'Python 字典', desc: '每账号输出 cookies = {...}' },
    { id: 'json', name: 'JSON（含完整字段）', desc: '账号名、分组与 Cookie 数组' },
    { id: 'custom', name: '自定义模板', desc: '支持 {cookie} {name} {phone} {uid} {platform} {group} {remark}' }
  ];

  const TOOLS = [
    { id: 'json', name: 'JSON 格式化', icon: '{ }', desc: '格式化 / 压缩 / 校验 JSON' },
    { id: 'base64', name: 'Base64 编解码', icon: 'B64', desc: '支持中文与 Emoji 的 Base64 转换' },
    { id: 'url', name: 'URL 编解码', icon: '%', desc: 'URL 组件编码与解码' },
    { id: 'time', name: '时间戳转换', icon: '⏱', desc: '秒 / 毫秒与日期时间互转' },
    { id: 'hash', name: '哈希计算', icon: '#', desc: 'SHA-256 / SHA-1 / SHA-512' },
    { id: 'text', name: '文本统计', icon: '文', desc: '字数、行数、字节与阅读时长' },
    { id: 'regex', name: '正则测试', icon: '.*', desc: '实时匹配与结果列表' },
    { id: 'cookie', name: 'Cookie 解析', icon: '🍪', desc: 'Cookie 头与 JSON 互转、字段整理' },
    { id: 'uuid', name: 'UUID / 密码', icon: '🔑', desc: '生成 UUID 与随机强密码' },
    { id: 'encoding', name: '编码转换', icon: '⇄', desc: 'Hex / Unicode 转义 编解码' }
  ];

  const PLANS = [
    { id: 'month', name: '月度会员', days: 30, price: 0, desc: '本地离线版全部功能，有效期 30 天' },
    { id: 'quarter', name: '季度会员', days: 90, price: 0, desc: '本地离线版全部功能，有效期 90 天' },
    { id: 'year', name: '年度会员', days: 365, price: 0, desc: '本地离线版全部功能，有效期 365 天' },
    { id: 'lifetime', name: '永久会员', days: 36500, price: 0, desc: '本地离线版全部功能，长期有效' }
  ];

  const LOCAL_ANNOUNCEMENTS = [
    { id: 'ann-001', tag: '公告', date: '2026-12-31', title: '星匣工具箱本地完整版上线', body: '多账号工作台、插件中心、组件中心、应用中心、下载中心、本地工具箱与个人中心已全部内置，三端功能一致，本地离线可用。' },
    { id: 'ann-002', tag: '提示', date: '2026-12-31', title: '账号工作台使用指引', body: '添加账号后点开账号即可在内嵌浏览器中登录，登录完成会自动捕获 Cookie 并保存；也可以使用 Cookie 工具箱批量导出。' },
    { id: 'ann-003', tag: '组件', date: '2026-12-31', title: '运行组件已提前下载到本地', body: 'FFmpeg、yt-dlp、QuickJS 等组件随软件打包，在组件中心一键安装后，音视频下载类插件即可直接调用。' }
  ];

  // ---------------------------------------------------------------- 基础函数

  function uid(prefix) {
    const rnd = randomHex(8);
    return `${prefix || 'id'}_${Date.now().toString(36)}_${rnd}`;
  }

  function now() { return Date.now(); }

  function safeStr(v) {
    if (v === undefined || v === null) return '';
    return String(v);
  }

  function tryParseJson(text) {
    try { return { ok: true, value: JSON.parse(text) }; } catch (e) { return { ok: false, error: e.message }; }
  }

  function randomHex(len) {
    const chars = '0123456789abcdef';
    let out = '';
    const bytes = randomBytes(len);
    for (let i = 0; i < len; i += 1) out += chars[bytes[i] % 16];
    return out;
  }

  function randomBytes(len) {
    const arr = new Uint8Array(len);
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(arr);
    else for (let i = 0; i < len; i += 1) arr[i] = Math.floor(Math.random() * 256);
    return arr;
  }

  function randomChars(len, alphabet) {
    const chars = alphabet || 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i += 1) out += chars[bytes[i] % chars.length];
    return out;
  }

  function utf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(text));
    const str = unescape(encodeURIComponent(String(text)));
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i += 1) out[i] = str.charCodeAt(i);
    return out;
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  // ---------------------------------------------------------------- 纯 JS 哈希（用于卡密校验/离线环境回退）

  const K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256HexBytes(bytes) {
    const len = bytes.length;
    const padded = new Uint8Array((((len + 9 + 63) >> 6) << 6));
    padded.set(bytes);
    padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(len / 0x20000000));
    dv.setUint32(padded.length - 4, (len << 3) >>> 0);
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Uint32Array(64);
    for (let off = 0; off < padded.length; off += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i += 1) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let i = 0; i < 64; i += 1) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ ((~e) & g);
        const t1 = (hh + S1 + ch + K256[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return h.map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  function sha1HexBytes(bytes) {
    const len = bytes.length;
    const padded = new Uint8Array((((len + 9 + 63) >> 6) << 6));
    padded.set(bytes);
    padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, Math.floor(len / 0x20000000));
    dv.setUint32(padded.length - 4, (len << 3) >>> 0);
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80);
    for (let off = 0; off < padded.length; off += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 80; i += 1) w[i] = (rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1)) >>> 0;
      let a = h0, b = h1, c = h2, d = h3, e = h4;
      for (let i = 0; i < 80; i += 1) {
        let f, k;
        if (i < 20) { f = (b & c) | ((~b) & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        const t = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rotl(b, 30) >>> 0; b = a; a = t;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  function rotl(x, n) { return ((x << n) | (x >>> (32 - n))) >>> 0; }

  function sha256Hex(text) { return sha256HexBytes(utf8Bytes(text)); }

  async function hashText(algo, text) {
    const name = String(algo || 'SHA-256').toUpperCase();
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && c.subtle && typeof c.subtle.digest === 'function') {
      try {
        const buf = await c.subtle.digest(name, utf8Bytes(text));
        return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* 回退到纯 JS 实现 */ }
    }
    if (name === 'SHA-256') return sha256HexBytes(utf8Bytes(text));
    if (name === 'SHA-1') return sha1HexBytes(utf8Bytes(text));
    throw new Error('当前环境不支持该哈希算法，请改用 SHA-256 或 SHA-1');
  }

  function fnv1a(str) {
    let h = 0x811c9dc5;
    const s = String(str);
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // ---------------------------------------------------------------- 本地卡密

  const CARD_SALT = 'starbox-local-card-v1';
  const CARD_PLAN_CODES = { month: 'M', quarter: 'Q', year: 'Y', lifetime: 'L' };
  const CARD_CODE_PLANS = { M: 'month', Q: 'quarter', Y: 'year', L: 'lifetime' };

  function cardChecksum(body) {
    return (sha256Hex(`${CARD_SALT}:${body}`).slice(0, 4) + fnv1a(`${CARD_SALT}#${body}`).toString(36)).toUpperCase().slice(0, 4);
  }

  function padBase36(num, width) {
    return Number(num).toString(36).toUpperCase().padStart(width, '0').slice(-width);
  }

  function generateCardKey(planId, days) {
    const plan = PLANS.find((p) => p.id === planId) || PLANS[0];
    const totalDays = Number(days) > 0 ? Number(days) : plan.days;
    const code = CARD_PLAN_CODES[plan.id] || 'M';
    const body = `${code}${padBase36(totalDays, 3)}${randomChars(5)}`;
    const full = `${body}${cardChecksum(body)}`;
    return `SBX-${full.slice(0, 5)}-${full.slice(5, 10)}-${full.slice(10, 13)}`;
  }

  function parseCardKey(raw) {
    const text = String(raw || '').toUpperCase().replace(/\s+/g, '');
    const m = /^SBX-([A-Z0-9]{5})-([A-Z0-9]{5})-([A-Z0-9]{3})$/.exec(text);
    if (!m) return { valid: false, error: '卡密格式不正确（示例：SBX-XXXXX-XXXXX-XXX）' };
    const full = m[1] + m[2] + m[3];
    const body = full.slice(0, 9);
    const check = full.slice(9);
    if (cardChecksum(body) !== check) return { valid: false, error: '卡密校验失败，请检查是否输入完整' };
    const planId = CARD_CODE_PLANS[body[0]] || 'month';
    const days = parseInt(body.slice(1, 4), 36);
    if (!Number.isFinite(days) || days <= 0 || days > 36500) return { valid: false, error: '卡密有效期数据无效' };
    const plan = PLANS.find((p) => p.id === planId) || PLANS[0];
    return { valid: true, planId, planName: plan.name, days, code: text };
  }

  function hashPassword(password, salt) {
    return sha256Hex(`${salt}:${password}`);
  }

  function makeInviteCode() {
    return `SBX${randomChars(6)}`;
  }

  // ---------------------------------------------------------------- 账号与导入/导出

  function defaultAccountState() {
    return {
      schema: 1,
      accounts: [],
      groups: [Object.assign({}, DEFAULT_GROUP)],
      customPlatforms: [],
      fieldTemplates: []
    };
  }

  function normalizeAccountState(state) {
    const out = Object.assign(defaultAccountState(), state && typeof state === 'object' ? state : {});
    if (!Array.isArray(out.accounts)) out.accounts = [];
    if (!Array.isArray(out.groups) || !out.groups.length) out.groups = [Object.assign({}, DEFAULT_GROUP)];
    if (!out.groups.some((g) => g.id === 'default')) out.groups.unshift(Object.assign({}, DEFAULT_GROUP));
    if (!Array.isArray(out.customPlatforms)) out.customPlatforms = [];
    if (!Array.isArray(out.fieldTemplates)) out.fieldTemplates = [];
    return out;
  }

  function allPlatforms(state) {
    const custom = (state && state.customPlatforms) || [];
    return PLATFORMS.concat(custom.map((p) => Object.assign({}, p, { isCustom: true })));
  }

  function findPlatform(state, key) {
    const list = allPlatforms(state);
    const k = String(key || '').trim().toLowerCase();
    if (!k) return list[0];
    return list.find((p) => String(p.id).toLowerCase() === k)
      || list.find((p) => String(p.tag || '').toLowerCase() === k)
      || list.find((p) => String(p.name || '').toLowerCase() === k)
      || list.find((p) => String(p.tag || '').toLowerCase() === k.replace(/平台|创作者|助手/g, ''))
      || list[0];
  }

  function groupNameOf(state, groupId) {
    const groups = (state && state.groups) || [];
    const g = groups.find((x) => x.id === groupId);
    return g ? g.name : '默认分组';
  }

  function groupIdByName(state, name) {
    const target = String(name || '').trim();
    if (!target) return 'default';
    const g = ((state && state.groups) || []).find((x) => x.name === target);
    return g ? g.id : '';
  }

  function sanitizeCookies(cookies) {
    const FIELDS = ['name', 'value', 'domain', 'path', 'secure', 'httpOnly', 'sameSite', 'session', 'expirationDate'];
    if (!Array.isArray(cookies)) return [];
    const out = [];
    for (const c of cookies) {
      if (!c || !c.name) continue;
      const item = {};
      for (const key of FIELDS) {
        if (c[key] !== undefined && c[key] !== null) item[key] = c[key];
      }
      item.name = String(item.name);
      item.value = item.value === undefined ? '' : String(item.value);
      out.push(item);
    }
    return out;
  }

  function normalizeSameSite(v) {
    const s = String(v || '').toLowerCase();
    if (s === 'lax') return 'lax';
    if (s === 'strict') return 'strict';
    if (s === 'no_restriction' || s === 'none') return 'no_restriction';
    return '';
  }

  function getAccountCookies(acc) {
    if (!acc) return [];
    if (Array.isArray(acc.cookies) && acc.cookies.length) return sanitizeCookies(acc.cookies);
    if (acc.cookieHeader) return parseCookieHeader(acc.cookieHeader);
    return [];
  }

  function cookieHeaderFrom(cookies) {
    return sanitizeCookies(cookies).map((c) => `${c.name}=${c.value}`).join('; ');
  }

  function getAccountCookieHeader(acc) {
    const cookies = getAccountCookies(acc);
    if (cookies.length) return cookieHeaderFrom(cookies);
    return acc && acc.cookieHeader ? String(acc.cookieHeader) : '';
  }

  function parseCookieHeader(text) {
    const out = [];
    String(text || '').split(';').forEach((part) => {
      const idx = part.indexOf('=');
      if (idx <= 0) return;
      const name = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (!name) return;
      out.push({ name, value });
    });
    return out;
  }

  /** 解析用户粘贴的 Cookie：支持 Cookie 请求头、JSON 数组、JSON 对象、Netscape 制表符格式 */
  function parseCookieInput(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    if (raw.startsWith('[') || raw.startsWith('{')) {
      const parsed = tryParseJson(raw);
      if (parsed.ok) {
        const v = parsed.value;
        if (Array.isArray(v)) return sanitizeCookies(v);
        if (v && Array.isArray(v.cookies)) return sanitizeCookies(v.cookies);
        if (v && typeof v === 'object') {
          return Object.keys(v).map((name) => ({ name, value: safeStr(v[name]) }));
        }
      }
    }
    if (raw.includes('\n') && /\t/.test(raw)) {
      const lines = raw.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
      const out = [];
      for (const line of lines) {
        const parts = line.split('\t');
        if (parts.length >= 7) {
          out.push({
            name: parts[5], value: parts[6], domain: parts[0], path: parts[2],
            secure: String(parts[3]).toUpperCase() === 'TRUE',
            expirationDate: Number(parts[4]) || undefined
          });
        }
      }
      if (out.length) return sanitizeCookies(out);
    }
    const looksHeader = !raw.startsWith('{') && raw.includes('=');
    if (looksHeader) {
      const header = raw.replace(/^cookie:\s*/i, '').replace(/\r?\n/g, '; ');
      return parseCookieHeader(header);
    }
    return [];
  }

  function formatCookieOutput(accounts, format, opts) {
    const list = Array.isArray(accounts) ? accounts : [];
    const options = opts || {};
    const groupOf = options.groupNameOf || (() => '');
    const headerOf = (a) => getAccountCookieHeader(a);
    const cookiesOf = (a) => getAccountCookies(a);
    if (format === 'cookie-phone') {
      return list.map((a) => `${headerOf(a)}---${a.phone || ''}`).join('\n');
    }
    if (format === 'header') {
      return list.map((a) => `# [${a.name || ''}]\nCookie: ${headerOf(a)}`).join('\n\n');
    }
    if (format === 'python') {
      return list.map((a) => {
        const dict = {};
        cookiesOf(a).forEach((c) => { dict[c.name] = c.value; });
        return `# ${a.name || ''}\ncookies = ${JSON.stringify(dict, null, 2)}`;
      }).join('\n\n');
    }
    if (format === 'json') {
      const all = list.map((a) => ({
        accountName: a.name || '',
        groupName: groupOf(a),
        cookies: cookiesOf(a)
      }));
      return JSON.stringify(all, null, 2);
    }
    const tmpl = options.template || '{cookie}---{phone}';
    return list.map((a) => formatTemplateAccount(a, tmpl, headerOf(a), groupOf(a))).join('\n');
  }

  function formatTemplateAccount(a, tmpl, cookieHeader, groupName) {
    return String(tmpl || '').replace(/\{(\w+)\}/g, (m, key) => {
      if (key === 'cookie') return safeStr(cookieHeader);
      if (key === 'name') return safeStr(a.name);
      if (key === 'phone') return safeStr(a.phone);
      if (key === 'uid') return safeStr(a.uid);
      if (key === 'platform') return safeStr(a.platformName || a.platformTag || a.platform);
      if (key === 'group') return safeStr(groupName || a.groupName || '');
      if (key === 'remark') return safeStr(a.remark);
      return m;
    });
  }

  function csvEscape(value) {
    let text = safeStr(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function parseCsvLine(line, delimiter) {
    const out = [];
    let cur = '';
    let inQuote = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuote) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i += 1; } else inQuote = false;
        } else cur += ch;
      } else if (ch === '"') inQuote = true;
      else if (ch === delimiter) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /** 解析粘贴的表格 / CSV 文本为二维数组 */
  function parseTable(text) {
    const raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return [];
    const lines = raw.split('\n').filter((l) => l.trim());
    const first = lines[0];
    const tabs = (first.match(/\t/g) || []).length;
    const commas = (first.match(/,/g) || []).length;
    const delimiter = tabs >= commas && tabs > 0 ? '\t' : (commas > 0 ? ',' : null);
    if (!delimiter) {
      return lines.map((l) => l.split(/\s{2,}|\s+/).map((x) => x.trim())).filter((r) => r.some(Boolean));
    }
    return lines.map((l) => parseCsvLine(l, delimiter).map((x) => x.trim()));
  }

  function normalizeUrl(url) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    return u;
  }

  const IMPORT_HEADERS = {
    name: ['账号名', '账号名称', '名称', '昵称', 'name', 'account', '账号', '备注名'],
    platform: ['平台', '平台名称', 'platform', '类型', 'tag'],
    targetUrl: ['网址', '链接', '地址', 'url', 'targeturl', '网站', '登录网址', '登录入口'],
    groupName: ['分组', '分组名称', 'group', 'groupname', '组'],
    remark: ['备注', '说明', 'remark', 'note', 'notes'],
    phone: ['手机', '手机号', '登录账号', '账号', 'phone', 'mobile', '账号/手机'],
    uid: ['uid', '用户id', '用户ID', 'uid/用户id', '平台uid']
  };

  function detectHeaderKey(cell) {
    const c = String(cell || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!c) return '';
    for (const key of Object.keys(IMPORT_HEADERS)) {
      if (IMPORT_HEADERS[key].some((h) => {
        const n = String(h).toLowerCase().replace(/\s+/g, '');
        return c === n || (c.length <= 6 && n.includes(c)) || (n.length <= 6 && c.includes(n));
      })) return key;
    }
    return '';
  }

  function accountKey(a) {
    return `${safeStr(a.name).trim().toLowerCase()}|${safeStr(a.platform).trim().toLowerCase()}|${safeStr(a.phone || a.uid || a.targetUrl).trim().toLowerCase()}`;
  }

  /**
   * 把粘贴的表格解析成可导入的账号列表。
   * 返回值：{ rows, headers, mapped, entries: [{ ...normalized, valid, reason, duplicate }], validCount, duplicateCount, invalidCount }
   */
  function buildImportPreview(textOrRows, state) {
    const rows = typeof textOrRows === 'string' ? parseTable(textOrRows) : (Array.isArray(textOrRows) ? textOrRows : []);
    const existing = new Set(((state && state.accounts) || []).map(accountKey));
    if (!rows.length) return { rows: [], headers: [], mapped: {}, entries: [], validCount: 0, duplicateCount: 0, invalidCount: 0 };

    let headers = rows[0];
    let mapped = headers.map((h) => detectHeaderKey(h));
    let dataRows = rows.slice(1);
    const anyKnown = mapped.some(Boolean);
    if (!anyKnown) {
      // 没有可识别表头：按「账号名, 网址」或「账号名, 平台, 网址」两种常见顺序猜测
      const firstRow = rows[0];
      const hasUrl = firstRow.some((c) => /^https?:\/\//i.test(c));
      if (hasUrl || firstRow.length >= 2) {
        headers = firstRow.map((_, i) => `列${i + 1}`);
        mapped = headers.map((_, i) => {
          if (i === 0) return 'name';
          if (i === 1) return /^https?:\/\//i.test(firstRow[1]) ? 'targetUrl' : 'platform';
          if (i === 2) return 'targetUrl';
          return '';
        });
        dataRows = rows;
      } else {
        dataRows = [];
      }
    }
    const entries = [];
    const seen = new Set();
    for (const row of dataRows) {
      const entry = { name: '', platform: 'custom', platformName: '', targetUrl: '', loginUrl: '', groupName: '', remark: '', phone: '', uid: '', customFields: {} };
      headers.forEach((h, i) => {
        const cell = safeStr(row[i]).trim();
        if (!cell) return;
        const key = mapped[i];
        if (key) entry[key] = cell;
        else if (!/^列\d+$/.test(h)) entry.customFields[h] = cell;
      });
      if (!entry.name && !entry.targetUrl && !entry.phone && !entry.uid) continue;
      const platform = findPlatform(state, entry.platform || 'custom');
      entry.platform = platform.id;
      entry.platformName = platform.name;
      entry.platformTag = platform.tag;
      entry.targetUrl = normalizeUrl(entry.targetUrl || platform.url || '');
      entry.loginUrl = entry.targetUrl;
      if (!entry.name) entry.name = `${platform.tag || '账号'}${String(entries.length + 1).padStart(2, '0')}`;
      let valid = true;
      let reason = '';
      if (!entry.targetUrl || !/^https?:\/\//i.test(entry.targetUrl)) { valid = false; reason = '缺少有效网址'; }
      const key = accountKey(entry);
      let duplicate = false;
      if (existing.has(key) || seen.has(key)) { duplicate = true; valid = false; reason = '重复账号（已存在或本次导入重复）'; }
      seen.add(key);
      entries.push(Object.assign(entry, { valid, reason, duplicate }));
    }
    return {
      rows, headers, mapped, entries,
      validCount: entries.filter((e) => e.valid).length,
      duplicateCount: entries.filter((e) => e.duplicate).length,
      invalidCount: entries.filter((e) => !e.valid).length
    };
  }

  function buildAccountsCsv(accounts, groupOf) {
    const headers = ['账号名', '平台', '登录账号', 'UID', '分组', '备注', '最后使用时间'];
    const fmt = (ts) => {
      const n = Number(ts);
      if (!Number.isFinite(n) || n <= 0) return '';
      const d = new Date(n);
      const p = (x) => String(x).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    };
    const lines = [headers.map(csvEscape).join(',')];
    for (const a of accounts || []) {
      const login = safeStr(a.phone).trim() || (a.uid && a.uid !== '未获取' ? safeStr(a.uid).trim() : '');
      const last = Number(a.lastLoginAt) > 0 ? a.lastLoginAt : a.lastCheckedAt;
      lines.push([
        a.name, a.platformName || a.platform, login, a.uid, typeof groupOf === 'function' ? groupOf(a) : (a.groupName || ''),
        a.remark, last ? fmt(last) : ''
      ].map(csvEscape).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  function buildAccountsJson(accounts, groupOf, nowTs) {
    const rows = (accounts || []).map((a) => ({
      id: safeStr(a.id),
      name: safeStr(a.name),
      platform: safeStr(a.platform),
      platformName: safeStr(a.platformName || a.platformTag || a.platform),
      loginAccount: safeStr(a.phone).trim() || (a.uid && a.uid !== '未获取' ? safeStr(a.uid).trim() : ''),
      phone: safeStr(a.phone),
      uid: safeStr(a.uid),
      targetUrl: safeStr(a.targetUrl),
      groupId: safeStr(a.groupId),
      groupName: typeof groupOf === 'function' ? groupOf(a) : safeStr(a.groupName),
      remark: safeStr(a.remark),
      lastUsedAt: a.lastLoginAt ? new Date(a.lastLoginAt).toISOString() : ''
    }));
    return JSON.stringify({ app: APP_NAME, exportedAt: new Date(nowTs || Date.now()).toISOString(), count: rows.length, accounts: rows }, null, 2);
  }

  function buildCookieJsonExport(accounts, groupOf) {
    return JSON.stringify((accounts || []).map((a) => ({
      accountName: a.name || '',
      groupName: typeof groupOf === 'function' ? groupOf(a) : (a.groupName || ''),
      cookies: getAccountCookies(a)
    })), null, 2);
  }

  function buildCookieTxtExport(accounts) {
    return (accounts || []).map((a) => `${getAccountCookieHeader(a)}---${a.phone || ''}`).join('\n');
  }

  function exportAccountsText(accounts, format, groupOf) {
    if (format === 'csv') return buildAccountsCsv(accounts, groupOf);
    if (format === 'json') return buildAccountsJson(accounts, groupOf);
    if (format === 'cookie-json') return buildCookieJsonExport(accounts, groupOf);
    if (format === 'cookie-txt') return buildCookieTxtExport(accounts);
    return buildAccountsJson(accounts, groupOf);
  }

  // ---------------------------------------------------------------- 离线工具函数

  function toolJson(input, mode) {
    const raw = String(input || '').trim();
    if (!raw) return { ok: false, error: '请先输入 JSON 文本' };
    const parsed = tryParseJson(raw);
    if (!parsed.ok) return { ok: false, error: `JSON 语法错误：${parsed.error}` };
    return { ok: true, text: mode === 'minify' ? JSON.stringify(parsed.value) : JSON.stringify(parsed.value, null, 2) };
  }

  function base64EncodeText(text) {
    const bytes = utf8Bytes(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    if (typeof btoa === 'function') return btoa(bin);
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    throw new Error('当前环境不支持 Base64 编码');
  }

  function base64DecodeText(text) {
    const raw = String(text || '').replace(/\s+/g, '');
    if (!raw) throw new Error('请输入 Base64 文本');
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(raw)) throw new Error('不是有效的 Base64 字符串，请检查输入内容');
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    let bytes;
    if (typeof atob === 'function') {
      const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
      const bin = atob(padded);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    } else if (typeof Buffer !== 'undefined') {
      bytes = new Uint8Array(Buffer.from(normalized, 'base64'));
    } else {
      throw new Error('当前环境不支持 Base64 解码');
    }
    return utf8Decode(bytes);
  }

  function toolBase64(input, mode) {
    try {
      if (mode === 'decode') return { ok: true, text: base64DecodeText(input) };
      return { ok: true, text: base64EncodeText(input) };
    } catch (e) {
      return { ok: false, error: `处理失败：${e.message}` };
    }
  }

  function toolUrl(input, mode) {
    try {
      return { ok: true, text: mode === 'decode' ? decodeURIComponent(String(input || '').trim()) : encodeURIComponent(String(input || '')) };
    } catch (e) {
      return { ok: false, error: `处理失败：${e.message}` };
    }
  }

  function toolTimestamp(raw) {
    const text = String(raw || '').trim();
    if (!text) return { ok: false, error: '请输入时间戳' };
    const num = Number(text);
    if (!Number.isFinite(num)) return { ok: false, error: '请输入数字时间戳' };
    const ms = Math.abs(num) < 1e12 ? num * 1000 : num;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return { ok: false, error: '时间戳超出范围' };
    return {
      ok: true,
      text: `本地时间：${d.toLocaleString('zh-CN', { hour12: false })}\nISO 8601：${d.toISOString()}\nUTC 时间：${d.toUTCString()}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}`
    };
  }

  function toolDatetimeToTs(val) {
    const text = String(val || '').trim();
    if (!text) return { ok: false, error: '请先选择日期时间' };
    const ms = new Date(text).getTime();
    if (!Number.isFinite(ms)) return { ok: false, error: '日期时间无效' };
    return { ok: true, text: `日期时间：${text.replace('T', ' ')}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}` };
  }

  function textStats(text) {
    const t = String(text || '');
    const chars = [...t].length;
    const noSpace = [...t.replace(/\s+/g, '')].length;
    const cjk = (t.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    const words = (t.match(/[A-Za-z0-9_'-]+/g) || []).length + cjk;
    const lines = t ? t.split(/\r\n|\r|\n/).length : 0;
    const bytes = utf8Bytes(t).length;
    const minutes = Math.max(0, Math.ceil((cjk + words * 0.5) / 300));
    return { chars, noSpace, words, lines, bytes, cjk, minutes };
  }

  function toolRegex(pattern, flags, text) {
    if (!pattern) return { ok: false, error: '请输入正则表达式' };
    try {
      const safeFlags = String(flags || '').includes('g') ? String(flags) : `${flags || ''}g`;
      const re = new RegExp(pattern, safeFlags);
      const matches = [...String(text || '').matchAll(re)].slice(0, 200);
      if (!matches.length) return { ok: true, text: '没有匹配到内容', count: 0 };
      return {
        ok: true,
        count: matches.length,
        text: `共匹配到 ${matches.length} 处：\n` + matches.map((m, i) => `${i + 1}. [${m.index}] ${JSON.stringify(m[0])}`).join('\n')
      };
    } catch (e) {
      return { ok: false, error: `正则表达式错误：${e.message}` };
    }
  }

  function toolCookie(text, mode) {
    const raw = String(text || '').trim();
    if (!raw) return { ok: false, error: '请输入 Cookie 文本' };
    if (mode === 'to-json') {
      const cookies = parseCookieInput(raw);
      if (!cookies.length) return { ok: false, error: '没有解析到有效的 Cookie' };
      return { ok: true, text: JSON.stringify(cookies, null, 2), count: cookies.length };
    }
    if (mode === 'header') {
      const cookies = parseCookieInput(raw);
      if (!cookies.length) return { ok: false, error: '没有解析到有效的 Cookie' };
      return { ok: true, text: cookies.map((c) => `${c.name}=${c.value}`).join('; '), count: cookies.length };
    }
    const cookies = parseCookieInput(raw);
    if (!cookies.length) return { ok: false, error: '没有解析到有效的 Cookie' };
    return {
      ok: true,
      text: cookies.map((c, i) => `${String(i + 1).padStart(2, '0')}. ${c.name} = ${c.value}`).join('\n'),
      count: cookies.length
    };
  }

  function toolUuid() {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function generatePassword(length, opts) {
    const o = Object.assign({ upper: true, lower: true, digits: true, symbols: false }, opts || {});
    let pool = '';
    if (o.lower) pool += 'abcdefghijkmnopqrstuvwxyz';
    if (o.upper) pool += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    if (o.digits) pool += '23456789';
    if (o.symbols) pool += '!@#$%^&*()-_=+[]{}';
    if (!pool) pool = 'abcdefghijkmnopqrstuvwxyz23456789';
    const len = Math.max(4, Math.min(128, Number(length) || 16));
    return randomChars(len, pool);
  }

  function toolEncoding(input, mode) {
    const text = String(input || '');
    try {
      if (mode === 'hex-encode') {
        return { ok: true, text: [...utf8Bytes(text)].map((b) => b.toString(16).padStart(2, '0')).join(' ') };
      }
      if (mode === 'hex-decode') {
        const clean = text.replace(/[^0-9a-fA-F]/g, '');
        if (clean.length % 2) throw new Error('Hex 长度必须为偶数');
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
        return { ok: true, text: utf8Decode(bytes) };
      }
      if (mode === 'unicode-encode') {
        return { ok: true, text: [...text].map((ch) => (ch.codePointAt(0) > 127 ? `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}` : ch)).join('') };
      }
      if (mode === 'unicode-decode') {
        return { ok: true, text: text.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (m, a, b) => String.fromCodePoint(parseInt(a || b, 16))) };
      }
      return { ok: false, error: '未知的编码转换模式' };
    } catch (e) {
      return { ok: false, error: `处理失败：${e.message}` };
    }
  }

  // ---------------------------------------------------------------- 其他

  function timeAgo(ts) {
    const n = Number(ts) || 0;
    if (!n) return '';
    const diff = Date.now() - n;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
    if (diff < 86400000 * 30) return `${Math.floor(diff / 86400000)} 天前`;
    const d = new Date(n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatDateTime(ts) {
    const n = Number(ts) || 0;
    if (!n) return '';
    const d = new Date(n);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  return {
    APP_NAME, VERSION, PLATFORMS, SUGGESTED_FIELDS, DEFAULT_GROUP, COOKIE_FORMATS, TOOLS, PLANS,
    LOCAL_ANNOUNCEMENTS, CARD_SALT,
    uid, now, safeStr, tryParseJson, randomHex, randomChars, utf8Bytes, utf8Decode,
    sha256Hex, hashText, fnv1a,
    cardChecksum, generateCardKey, parseCardKey, hashPassword, makeInviteCode,
    defaultAccountState, normalizeAccountState, allPlatforms, findPlatform, groupNameOf, groupIdByName,
    sanitizeCookies, normalizeSameSite, getAccountCookies, cookieHeaderFrom, getAccountCookieHeader,
    parseCookieHeader, parseCookieInput, formatCookieOutput, formatTemplateAccount,
    csvEscape, parseTable, normalizeUrl, buildImportPreview, accountKey,
    buildAccountsCsv, buildAccountsJson, buildCookieJsonExport, buildCookieTxtExport, exportAccountsText,
    toolJson, base64EncodeText, base64DecodeText, toolBase64, toolUrl, toolTimestamp, toolDatetimeToTs,
    textStats, toolRegex, toolCookie, toolUuid, generatePassword, toolEncoding,
    timeAgo, formatDateTime, formatBytes
  };
});
