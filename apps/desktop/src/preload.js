'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (res && res.ok === false) throw new Error(res.error || '操作失败');
  return res ? res.data : null;
}

function subscribe(channel, cb) {
  const handler = (_event, payload) => {
    try { cb(payload); } catch (e) { console.error(e); }
  };
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('starbox', {
  // 基础信息
  info: () => call('app:info'),

  // 插件中心
  catalog: () => call('catalog:list'),
  installed: () => call('plugins:installed'),
  install: (id) => call('plugins:install', id),
  installFile: () => call('plugins:installFile'),
  open: (id) => call('plugins:open', id),
  close: (id) => call('plugins:close', id),
  uninstall: (id) => call('plugins:uninstall', id),
  reveal: (id) => call('plugins:reveal', id),
  logs: (id) => call('plugins:logs', id),

  // 组件中心
  components: () => call('components:list'),
  installComponent: (id) => call('components:install', id),
  uninstallComponent: (id) => call('components:uninstall', id),
  revealComponent: (id) => call('components:reveal', id),
  openComponentsDir: () => call('components:openDir'),

  // 下载中心
  downloads: () => call('downloads:list'),
  pauseDownload: (id) => call('downloads:pause', id),
  resumeDownload: (id) => call('downloads:resume', id),
  retryDownload: (id) => call('downloads:retry', id),
  cancelDownload: (id) => call('downloads:cancel', id),
  removeDownload: (id) => call('downloads:remove', id),
  openDownload: (id) => call('downloads:open', id),
  revealDownload: (id) => call('downloads:reveal', id),
  clearDownloads: () => call('downloads:clear'),
  clearAllDownloads: () => call('downloads:clearAll'),
  openDownloadDir: () => call('downloads:openDir'),
  chooseDownloadDir: () => call('downloads:chooseDir'),

  // 设置与文件
  getSettings: () => call('settings:get'),
  setSettings: (patch) => call('settings:set', patch),
  pickDir: () => call('settings:pickDir'),
  openConfigDir: () => call('app:openConfigDir'),
  openExternal: (url) => call('shell:openExternal', url),
  saveTextFile: (defaultName, content, title, filters) => call('files:saveText', { defaultName, content, title, filters }),
  openTextFile: (opts) => call('files:openText', opts || {}),

  // 账号工作台
  accountsState: () => call('accounts:state'),
  addAccount: (input) => call('accounts:add', input),
  updateAccount: (id, patch) => call('accounts:update', id, patch),
  deleteAccount: (id) => call('accounts:delete', id),
  deleteAccounts: (ids) => call('accounts:deleteBatch', ids),
  moveAccountsToGroup: (ids, groupId) => call('accounts:moveToGroup', ids, groupId),
  getCookies: (ids) => call('accounts:getCookies', ids),
  setCookiesInput: (id, text) => call('accounts:setCookiesInput', id, text),
  clearCookies: (id) => call('accounts:clearCookies', id),
  batchAddAccounts: (entries) => call('accounts:batchAdd', entries),
  accountCacheSize: (id) => call('accounts:cacheSize', id),
  clearAccountCache: (ids) => call('accounts:clearCache', ids),
  clearAllCache: () => call('cache:clearAll'),

  // 内嵌浏览器
  browserApplyCookies: (id) => call('browser:applyCookies', id),
  browserCapture: (id) => call('browser:capture', id),
  browserClear: (id) => call('browser:clear', id),
  browserOpenWindow: (id) => call('browser:openWindow', id),

  // 分组 / 平台 / 字段模板
  addGroup: (data) => call('groups:add', data),
  updateGroup: (id, patch) => call('groups:update', id, patch),
  deleteGroup: (id) => call('groups:delete', id),
  addPlatform: (data) => call('platforms:add', data),
  deletePlatform: (id) => call('platforms:delete', id),
  saveFieldTemplates: (list) => call('fields:save', list),

  // 备份
  exportBackup: () => call('backup:export'),
  importBackup: (text) => call('backup:import', text),

  // 本地账户 / 会员
  getProfile: () => call('profile:get'),
  register: (data) => call('auth:register', data),
  login: (data) => call('auth:login', data),
  logout: () => call('auth:logout'),
  changePassword: (data) => call('auth:changePassword', data),
  purchasePlan: (planId) => call('member:purchase', planId),
  redeemCard: (code) => call('member:redeem', code),
  generateLocalCard: (planId) => call('member:generateCard', planId),
  applyInvite: (code) => call('invite:apply', code),
  setPet: (patch) => call('pet:set', patch),

  // 公告 / 需求 / 反馈 / 社区
  listAnnouncements: () => call('announcements:list'),
  readAnnouncement: (id) => call('announcements:read', id),
  listRequests: () => call('requests:list'),
  addRequest: (data) => call('requests:add', data),
  deleteRequest: (id) => call('requests:delete', id),
  listFeedback: () => call('feedback:list'),
  addFeedback: (data) => call('feedback:add', data),
  deleteFeedback: (id) => call('feedback:delete', id),
  listChat: () => call('chat:list'),
  sendChat: (content) => call('chat:send', content),
  clearChat: () => call('chat:clear'),

  // 应用中心
  listApps: () => call('apps:list'),
  addAppFile: (name) => call('apps:addFile', name),
  addAppUrl: (data) => call('apps:addUrl', data),
  removeApp: (id) => call('apps:remove', id),
  openApp: (id) => call('apps:open', id),

  // 诊断 / 更新 / 快捷方式
  diagInfo: () => call('diag:info'),
  diagLogs: (limit) => call('diag:logs', limit),
  openLogs: () => call('diag:openLogs'),
  exportDiagnostics: () => call('diag:export'),
  clearCrashes: () => call('diag:clearCrashes'),
  reportError: (payload) => call('diag:reportError', payload),
  createShortcut: () => call('shortcut:create'),
  checkUpdates: () => call('update:check'),

  // 事件
  onPlugins: (cb) => subscribe('starbox:plugins', cb),
  onDownloads: (cb) => subscribe('starbox:downloads', cb),
  onComponents: (cb) => subscribe('starbox:components', cb),
  onComponentProgress: (cb) => subscribe('starbox:component-progress', cb),
  onAccountsChanged: (cb) => subscribe('starbox:accounts-changed', cb),
  onProfileChanged: (cb) => subscribe('starbox:profile-changed', cb)
});
