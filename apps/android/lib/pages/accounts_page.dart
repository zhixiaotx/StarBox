import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/ui_kit.dart';

/// 账号工作台：多平台账号保持、分组、平台库、自定义字段模板、Cookie 助手、批量导入导出、备份恢复。
class AccountsPage extends StatefulWidget {
  const AccountsPage({super.key});

  @override
  State<AccountsPage> createState() => _AccountsPageState();
}

class _AccountsPageState extends State<AccountsPage> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _searchCtrl = TextEditingController();
  String _group = 'all';
  String _query = '';
  bool _batchMode = false;
  final Set<String> _selected = {};

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> _filtered() {
    final q = _query.trim().toLowerCase();
    return _store.accounts.where((a) {
      if (_group != 'all' && a['groupId'] != _group) return false;
      if (q.isEmpty) return true;
      final cf = (a['customFields'] is Map) ? (a['customFields'] as Map).values.join(' ') : '';
      final hay = '${a['name']} ${a['remark']} ${a['uid']} ${a['phone']} ${a['platformName']} ${a['platformTag']} ${a['targetUrl']} $cf'.toLowerCase();
      return q.split(RegExp(r'\s+')).every(hay.contains);
    }).toList();
  }

  Future<void> _openMenu(String action) async {
    if (action == 'add') {
      await showAddEditAccountSheet(context);
    } else if (action == 'import') {
      await showImportSheet(context);
    } else if (action == 'groups') {
      await showGroupsSheet(context);
    } else if (action == 'platforms') {
      await showPlatformsSheet(context);
    } else if (action == 'fields') {
      await showFieldTemplatesSheet(context);
    } else if (action == 'backup') {
      await showBackupSheet(context);
    } else if (action == 'cookieToolbox') {
      await showCookieToolboxSheet(context, groupId: _group);
    } else if (action == 'export') {
      await showExportAccountsSheet(context, groupId: _group, visible: _filtered());
    } else if (action == 'exportCookie') {
      final list = _filtered();
      if (list.isEmpty) {
        showSnack(context, '当前分组没有账号');
        return;
      }
      final text = _store.formatCookieOutput(list, 'cookie-phone');
      if (text.trim().isEmpty || list.every((a) => StoreService.accountCookieHeader(a).isEmpty)) {
        showSnack(context, '这些账号还没有保存 Cookie');
        return;
      }
      await copyText(context, text, '已复制当前分组 ${list.length} 个账号的 Cookie');
    } else if (action == 'refresh') {
      setState(() {});
    } else if (action == 'batch') {
      setState(() {
        _batchMode = !_batchMode;
        _selected.clear();
      });
    }
  }

  Future<void> _batchAction(String action) async {
    final ids = _selected.toList();
    if (ids.isEmpty) {
      showSnack(context, '请先勾选账号');
      return;
    }
    if (action == 'move') {
      await showMoveGroupSheet(context, ids);
      setState(() => _selected.clear());
    } else if (action == 'cookie') {
      final list = _store.accounts.where((a) => ids.contains(a['id'])).toList();
      final text = list.map((a) => '${StoreService.accountCookieHeader(a)}---${a['phone'] ?? ''}').join('\n');
      await copyText(context, text, '已复制 ${list.length} 个账号的 Cookie');
    } else if (action == 'export') {
      final list = _store.accounts.where((a) => ids.contains(a['id'])).toList();
      final text = _store.exportAccountsText(list, 'cookie-json');
      final path = await _store.saveExport('cookies-${DateTime.now().millisecondsSinceEpoch}.json', text);
      if (context.mounted) showSnack(context, '已导出 ${list.length} 个账号到：$path');
    } else if (action == 'plugin') {
      await showBatchPluginSheet(context, ids);
      setState(() => _selected.clear());
    } else if (action == 'cache') {
      _store.clearAccountCache(ids);
      if (context.mounted) showSnack(context, '已清理 ${ids.length} 个账号的 Cookie 缓存');
      setState(() => _selected.clear());
    } else if (action == 'delete') {
      final ok = await showConfirm(context, '删除账号', '确定要删除所选 ${ids.length} 个账号吗？删除后不可恢复。', okText: '删除', danger: true);
      if (!ok) return;
      final n = _store.deleteAccounts(ids);
      setState(() {
        _selected.clear();
        _batchMode = false;
      });
      if (context.mounted) showSnack(context, '已删除 $n 个账号');
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final groups = _store.groups;
        final list = _filtered();
        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _openMenu('add'),
                      style: FilledButton.styleFrom(
                        backgroundColor: StarBoxColors.accent,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.add_rounded, size: 19),
                      label: const Text('添加账号', style: TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton.icon(
                    onPressed: () => _openMenu('import'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: StarBoxColors.text,
                      side: const BorderSide(color: StarBoxColors.border),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    icon: const Icon(Icons.playlist_add_rounded, size: 18),
                    label: const Text('批量导入'),
                  ),
                  const SizedBox(width: 4),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz_rounded, color: StarBoxColors.muted),
                    color: StarBoxColors.panel,
                    onSelected: _openMenu,
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'groups', child: Text('📁 分组管理')),
                      PopupMenuItem(value: 'platforms', child: Text('🌐 平台库管理')),
                      PopupMenuItem(value: 'fields', child: Text('🏷️ 自定义字段模板')),
                      PopupMenuItem(value: 'cookieToolbox', child: Text('🧰 Cookie 工具箱')),
                      PopupMenuItem(value: 'exportCookie', child: Text('📋 复制本组 Cookie')),
                      PopupMenuItem(value: 'export', child: Text('📤 导出账号清单')),
                      PopupMenuItem(value: 'backup', child: Text('📦 备份 / 导入恢复')),
                      PopupMenuItem(value: 'batch', child: Text('☑️ 批量管理')),
                    ],
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 42,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text('全部 ${_store.accounts.length}'),
                      selected: _group == 'all',
                      onSelected: (_) => setState(() => _group = 'all'),
                      showCheckmark: false,
                      selectedColor: const Color(0x337C6CFF),
                      backgroundColor: StarBoxColors.panel,
                      side: BorderSide(color: _group == 'all' ? const Color(0x807C6CFF) : StarBoxColors.border),
                      labelStyle: TextStyle(fontSize: 12.5, color: _group == 'all' ? const Color(0xFFDDD8FF) : StarBoxColors.muted),
                    ),
                  ),
                  ...groups.map((g) {
                    final active = _group == g['id'];
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text('${g['icon'] ?? '📁'} ${g['name']} ${_store.groupCount('${g['id']}')}'),
                        selected: active,
                        onSelected: (_) => setState(() => _group = '${g['id']}'),
                        showCheckmark: false,
                        selectedColor: const Color(0x337C6CFF),
                        backgroundColor: StarBoxColors.panel,
                        side: BorderSide(color: active ? const Color(0x807C6CFF) : StarBoxColors.border),
                        labelStyle: TextStyle(fontSize: 12.5, color: active ? const Color(0xFFDDD8FF) : StarBoxColors.muted),
                      ),
                    );
                  }),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
              child: TextField(
                controller: _searchCtrl,
                onChanged: (v) => setState(() => _query = v),
                decoration: InputDecoration(
                  hintText: '搜索名称 / 备注 / UID / 手机 / 自定义字段…',
                  prefixIcon: const Icon(Icons.search, size: 19, color: StarBoxColors.faint),
                  suffixIcon: _query.isEmpty
                      ? null
                      : IconButton(
                          icon: const Icon(Icons.close, size: 17, color: StarBoxColors.faint),
                          onPressed: () {
                            _searchCtrl.clear();
                            setState(() => _query = '');
                          },
                        ),
                ),
              ),
            ),
            if (_batchMode) _buildBatchBar(),
            Expanded(
              child: list.isEmpty
                  ? ListView(
                      children: [
                        const SizedBox(height: 30),
                        starEmpty(
                          _store.accounts.isEmpty ? '还没有账号' : '没有符合条件的账号',
                          _store.accounts.isEmpty ? '点击「添加账号」或「批量导入」，开始管理多平台登录态' : '换个分组或搜索关键词试试',
                          icon: Icons.account_circle_outlined,
                        ),
                      ],
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) => _buildAccountCard(list[index]),
                    ),
            ),
          ],
        );
      },
    );
  }

  Widget _buildBatchBar() {
    final count = _selected.length;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 2, 16, 4),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: const Color(0x1F7C6CFF), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0x557C6CFF))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text('批量模式 · 已选 $count 个', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700))),
              TextButton(onPressed: () => setState(() => _selected.addAll(_filtered().map((a) => '${a['id']}'))), child: const Text('全选', style: TextStyle(fontSize: 12))),
              TextButton(onPressed: () => setState(() => _selected.clear()), child: const Text('清空', style: TextStyle(fontSize: 12))),
              TextButton(
                onPressed: () => setState(() {
                  _batchMode = false;
                  _selected.clear();
                }),
                child: const Text('退出', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
              ),
            ],
          ),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _batchBtn('换分组', 'move'),
              _batchBtn('导出Cookie', 'cookie'),
              _batchBtn('导出账号', 'export'),
              _batchBtn('绑定插件', 'plugin'),
              _batchBtn('清缓存', 'cache'),
              _batchBtn('删除', 'delete', danger: true),
            ],
          ),
        ],
      ),
    );
  }

  Widget _batchBtn(String label, String action, {bool danger = false}) {
    return OutlinedButton(
      onPressed: () => _batchAction(action),
      style: OutlinedButton.styleFrom(
        foregroundColor: danger ? const Color(0xFFFCA5A5) : StarBoxColors.text,
        side: BorderSide(color: danger ? const Color(0x55F87171) : StarBoxColors.border),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
        minimumSize: const Size(0, 32),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
      ),
      child: Text(label, style: const TextStyle(fontSize: 12)),
    );
  }

  Widget _buildAccountCard(Map<String, dynamic> acc) {
    final platform = _store.platformOf(acc);
    final color = _parseColor('${platform['iconColor'] ?? '#6366f1'}');
    final id = '${acc['id']}';
    final selected = _selected.contains(id);
    final sub = [
      if ('${acc['phone'] ?? ''}'.isNotEmpty) '${acc['phone']}',
      if ('${acc['uid'] ?? ''}'.isNotEmpty) 'UID ${acc['uid']}',
      _store.groupNameOf(acc)
    ].join(' · ');
    return StarCard(
      padding: const EdgeInsets.all(12),
      onTap: () {
        if (_batchMode) {
          setState(() {
            if (selected) {
              _selected.remove(id);
            } else {
              _selected.add(id);
            }
          });
        } else {
          Navigator.push(context, MaterialPageRoute(builder: (_) => AccountDetailPage(accountId: id))).then((_) => setState(() {}));
        }
      },
      child: Row(
        children: [
          if (_batchMode)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Icon(selected ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, color: selected ? StarBoxColors.accent : StarBoxColors.faint, size: 22),
            ),
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(color: color.withOpacity(0.16), borderRadius: BorderRadius.circular(12), border: Border.all(color: color.withOpacity(0.35))),
            alignment: Alignment.center,
            child: Text('${platform['iconEmoji'] ?? '🌐'}', style: const TextStyle(fontSize: 19)),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(child: Text('${acc['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700))),
                    const SizedBox(width: 6),
                    starPill('${platform['tag'] ?? '自定义'}', color: color, bg: color.withOpacity(0.14)),
                  ],
                ),
                const SizedBox(height: 3),
                Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: StarBoxColors.muted)),
              ],
            ),
          ),
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: _store.accountHasCookies(acc) ? const Color(0xFF34D399) : const Color(0xFF3A4258),
            ),
          ),
          const SizedBox(width: 4),
          const Icon(Icons.chevron_right_rounded, color: StarBoxColors.faint, size: 20),
        ],
      ),
    );
  }

  Color _parseColor(String hex) {
    var text = hex.replaceAll('#', '').trim();
    if (text.length == 6) text = 'FF$text';
    final value = int.tryParse(text, radix: 16);
    return value == null ? StarBoxColors.accent : Color(value);
  }
}

// ================================================================ 账号详情

class AccountDetailPage extends StatefulWidget {
  final String accountId;

  const AccountDetailPage({super.key, required this.accountId});

  @override
  State<AccountDetailPage> createState() => _AccountDetailPageState();
}

class _AccountDetailPageState extends State<AccountDetailPage> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _cookieCtrl = TextEditingController();
  bool _loaded = false;
  List<Map<String, dynamic>> _preview = [];
  bool _showPlugins = false;

  @override
  void initState() {
    super.initState();
    _loadCookie();
  }

  void _loadCookie() {
    final acc = _store.accountById(widget.accountId);
    if (acc != null) {
      _cookieCtrl.text = StoreService.accountCookieHeader(acc);
      _preview = StoreService.parseCookieInput(_cookieCtrl.text);
    }
    _loaded = true;
  }

  @override
  void dispose() {
    _cookieCtrl.dispose();
    super.dispose();
  }

  Future<void> _openLogin(Map<String, dynamic> acc) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => AccountLoginPage(accountId: widget.accountId)));
    if (!mounted) return;
    _loadCookie();
    setState(() {});
  }

  Future<void> _saveCookie() async {
    try {
      _store.setCookiesInput(widget.accountId, _cookieCtrl.text);
      final acc = _store.accountById(widget.accountId);
      setState(() {
        _preview = StoreService.parseCookieInput(_cookieCtrl.text);
      });
      if (mounted) showSnack(context, 'Cookie 已保存（${_preview.length} 条）');
      if (acc == null) Navigator.pop(context);
    } catch (e) {
      if (mounted) showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final acc = _store.accountById(widget.accountId);
        if (acc == null) {
          return Scaffold(
            appBar: AppBar(title: const Text('账号详情')),
            body: starEmpty('账号不存在', '该账号可能已经被删除', icon: Icons.person_off_outlined),
          );
        }
        final platform = _store.platformOf(acc);
        final platformColor = _colorOf('${platform['iconColor'] ?? '#6366f1'}');
        final cookieCount = StoreService.accountCookies(acc).length;
        final customFields = (acc['customFields'] is Map) ? Map<String, dynamic>.from(acc['customFields'] as Map) : <String, dynamic>{};
        final pluginIds = ((acc['pluginIds'] as List?) ?? []).map((e) => '$e').toSet();
        final installed = _store.installedPlugins;
        return Scaffold(
          appBar: AppBar(
            title: Text('${acc['name']}', overflow: TextOverflow.ellipsis),
            actions: [
              IconButton(
                tooltip: '编辑账号',
                icon: const Icon(Icons.edit_outlined, color: StarBoxColors.muted),
                onPressed: () => showAddEditAccountSheet(context, accountId: widget.accountId),
              ),
              IconButton(
                tooltip: '删除账号',
                icon: const Icon(Icons.delete_outline_rounded, color: Color(0xFFFCA5A5)),
                onPressed: () async {
                  final ok = await showConfirm(context, '删除账号', '确定删除账号「${acc['name']}」吗？', okText: '删除', danger: true);
                  if (!ok) return;
                  _store.deleteAccount(widget.accountId);
                  if (context.mounted) Navigator.pop(context);
                },
              ),
            ],
          ),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 30),
            children: [
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 46,
                          height: 46,
                          decoration: BoxDecoration(color: platformColor.withOpacity(0.16), borderRadius: BorderRadius.circular(13), border: Border.all(color: platformColor.withOpacity(0.35))),
                          alignment: Alignment.center,
                          child: Text('${platform['iconEmoji'] ?? '🌐'}', style: const TextStyle(fontSize: 21)),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: [
                                  starPill('${platform['tag'] ?? '自定义'}', color: platformColor, bg: platformColor.withOpacity(0.14)),
                                  starPill(cookieCount > 0 ? 'Cookie $cookieCount 条' : '暂无 Cookie', color: cookieCount > 0 ? const Color(0xFF6EE7B7) : StarBoxColors.muted, bg: cookieCount > 0 ? const Color(0x1F34D399) : const Color(0x0FFFFFFF)),
                                ],
                              ),
                              const SizedBox(height: 5),
                              Text('${acc['targetUrl'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    _kv('分组', _store.groupNameOf(acc)),
                    if ('${acc['phone'] ?? ''}'.isNotEmpty) _kv('登录账号', '${acc['phone']}'),
                    if ('${acc['uid'] ?? ''}'.isNotEmpty) _kv('UID', '${acc['uid']}'),
                    if ('${acc['remark'] ?? ''}'.isNotEmpty) _kv('备注', '${acc['remark']}'),
                    _kv('最近登录', _fmtTime(acc['lastLoginAt'] as int?)),
                    ...customFields.entries.map((e) => _kv('${e.key}', '${e.value}')),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () => _openLogin(acc),
                            style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
                            icon: const Icon(Icons.public_rounded, size: 18),
                            label: const Text('打开登录并捕获'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: () {
                            final header = StoreService.accountCookieHeader(acc);
                            copyText(context, header, '已复制该账号 Cookie');
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: StarBoxColors.text,
                            side: const BorderSide(color: StarBoxColors.border),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          child: const Text('复制Cookie'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Expanded(child: Text('🍪 Cookie 助手', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
                        TextButton(
                          onPressed: () async {
                            final text = await readClipboardText();
                            if (text == null) return;
                            setState(() {
                              _cookieCtrl.text = text;
                              _preview = StoreService.parseCookieInput(text);
                            });
                          },
                          child: const Text('从剪贴板粘贴', style: TextStyle(fontSize: 12.5)),
                        ),
                      ],
                    ),
                    const Text(
                      '点击「打开登录并捕获」在内嵌浏览器中登录；页面加载完成后会尝试读取 document.cookie，点击底部按钮合并保存。若站点使用 HttpOnly Cookie，请在浏览器中手动复制请求头 Cookie 值粘贴到下方文本框保存。',
                      style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _cookieCtrl,
                      maxLines: 5,
                      minLines: 3,
                      style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                      onChanged: (v) => setState(() => _preview = StoreService.parseCookieInput(v)),
                      decoration: const InputDecoration(hintText: '粘贴 Cookie 请求头（a=1; b=2）、JSON 或 Netscape 格式…'),
                    ),
                    const SizedBox(height: 8),
                    if (_preview.isNotEmpty)
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          starPill('解析到 ${_preview.length} 条', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                          starPill('保存后可用于批量导出', color: StarBoxColors.muted),
                        ],
                      )
                    else
                      const Text('未解析到 Cookie', style: TextStyle(fontSize: 12, color: StarBoxColors.faint)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton(
                            onPressed: _saveCookie,
                            style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
                            child: const Text('保存并注入'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: () async {
                            final ok = await showConfirm(context, '清空 Cookie', '确定清空账号「${acc['name']}」保存的 Cookie 吗？', okText: '清空', danger: true);
                            if (!ok) return;
                            _store.clearCookies(widget.accountId);
                            if (!mounted) return;
                            setState(() {
                              _cookieCtrl.clear();
                              _preview = [];
                            });
                            showSnack(context, '已清空该账号 Cookie');
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFFFCA5A5),
                            side: const BorderSide(color: Color(0x55F87171)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          child: const Text('清空'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Expanded(child: Text('🧩 窗口插件绑定', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
                        TextButton(
                          onPressed: () => setState(() => _showPlugins = !_showPlugins),
                          child: Text(_showPlugins ? '收起' : '选择插件', style: const TextStyle(fontSize: 12.5)),
                        ),
                      ],
                    ),
                    if (!_showPlugins)
                      Text(
                        pluginIds.isEmpty ? '未绑定插件；可绑定已下载插件记录，随备份导出（实际运行需在电脑端宿主）。' : '已绑定 ${pluginIds.length} 个插件：${pluginIds.join('、')}',
                        style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6),
                      )
                    else if (installed.isEmpty)
                      const Text('还没有下载任何插件，请先到「插件中心」下载插件包。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted))
                    else ...[
                      ...installed.map((p) {
                        final pid = '${p['id']}';
                        final checked = pluginIds.contains(pid);
                        return CheckboxListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          controlAffinity: ListTileControlAffinity.leading,
                          value: checked,
                          activeColor: StarBoxColors.accent,
                          title: Text('${p['name']}', style: const TextStyle(fontSize: 13)),
                          subtitle: Text(pid, style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                          onChanged: (v) => setState(() {
                            if (v == true) {
                              pluginIds.add(pid);
                            } else {
                              pluginIds.remove(pid);
                            }
                            _store.updateAccount(widget.accountId, {'pluginIds': pluginIds.toList()});
                          }),
                        );
                      }),
                      const SizedBox(height: 4),
                      Text('已绑定 ${pluginIds.length} 个插件（修改自动保存）', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(12), border: Border.all(color: StarBoxColors.border)),
                child: const Text(
                  '说明：安卓端内嵌 WebView 登录与电脑端浏览器相互独立；Cookie 数据仅保存于本机应用数据中，可用于导出备份。若需重开登录状态，可再次进入登录页并使用保存的账号信息登录。',
                  style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _kv(String key, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 74, child: Text(key, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.faint))),
          Expanded(child: Text(value.isEmpty ? '—' : value, style: const TextStyle(fontSize: 12.5, height: 1.5))),
        ],
      ),
    );
  }

  Color _colorOf(String hex) {
    var text = hex.replaceAll('#', '').trim();
    if (text.length == 6) text = 'FF$text';
    return Color(int.tryParse(text, radix: 16) ?? 0xFF6366F1);
  }

  String _fmtTime(int? ts) {
    if (ts == null || ts <= 0) return '—';
    final d = DateTime.fromMillisecondsSinceEpoch(ts);
    String p(int x) => x.toString().padLeft(2, '0');
    return '${d.year}-${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}';
  }
}

// ================================================================ 内嵌登录页

class AccountLoginPage extends StatefulWidget {
  final String accountId;

  const AccountLoginPage({super.key, required this.accountId});

  @override
  State<AccountLoginPage> createState() => _AccountLoginPageState();
}

class _AccountLoginPageState extends State<AccountLoginPage> {
  late final WebViewController _controller;
  List<Map<String, dynamic>> _captured = [];
  String _status = '正在加载登录页…';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    final acc = StoreService.instance.accountById(widget.accountId);
    final url = '${acc?['loginUrl'] ?? acc?['targetUrl'] ?? 'https://www.baidu.com'}';
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(StarBoxColors.bg)
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) {
          if (mounted) {
            setState(() {
              _loading = true;
              _status = '正在加载登录页…';
            });
          }
        },
        onPageFinished: (_) async {
          if (mounted) setState(() => _loading = false);
          await _captureCookies(silent: true);
        },
        onWebResourceError: (err) {
          if (mounted) setState(() => _status = '页面加载失败：${err.description}（可返回检查网址或网络）');
        },
      ))
      ..loadRequest(Uri.parse(url));
  }

  Future<void> _captureCookies({bool silent = false}) async {
    try {
      final result = await _controller.runJavaScriptReturningResult('document.cookie');
      var raw = '$result';
      if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
        try {
          raw = jsonDecode(raw) as String;
        } catch (_) {
          raw = raw.substring(1, raw.length - 1);
        }
      }
      final cookies = StoreService.parseCookieHeader(raw);
      if (!mounted) return;
      setState(() {
        _captured = cookies;
        _status = cookies.isEmpty ? '当前页面未读取到可访问 Cookie（可能为 HttpOnly），可返回账号页手动粘贴 Cookie' : '已捕获 ${cookies.length} 条页面 Cookie';
      });
      if (!silent && cookies.isEmpty) showSnack(context, '未读取到 Cookie，请确认已完成登录，或使用手动粘贴');
    } catch (_) {
      if (mounted) setState(() => _status = '读取 Cookie 失败，可返回账号页手动粘贴 Cookie');
    }
  }

  void _mergeCapture() {
    if (_captured.isEmpty) {
      showSnack(context, '暂无可合并的 Cookie，可尝试刷新页面或手动粘贴');
      return;
    }
    StoreService.instance.setCookiesList(widget.accountId, _captured);
    showSnack(context, '已合并保存 ${_captured.length} 条 Cookie');
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('登录并捕获 Cookie'),
        actions: [
          IconButton(tooltip: '重新读取 Cookie', icon: const Icon(Icons.refresh_rounded, color: StarBoxColors.muted), onPressed: () => _captureCookies()),
        ],
      ),
      body: Column(
        children: [
          if (_loading) const LinearProgressIndicator(minHeight: 2, backgroundColor: Color(0x14FFFFFF)),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
            color: const Color(0xFF10131D),
            child: Text(_status, style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
          ),
          Expanded(child: WebViewWidget(controller: _controller)),
          SafeArea(
            top: false,
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(14, 8, 14, 10),
              decoration: const BoxDecoration(color: StarBoxColors.panel, border: Border(top: BorderSide(color: StarBoxColors.border))),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _captured.isEmpty ? '登录完成后点击右侧按钮读取 Cookie' : '已捕获 ${_captured.length} 条：${_captured.take(4).map((c) => '${c['name']}').join('、')}${_captured.length > 4 ? '…' : ''}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(onPressed: () => _captureCookies(), style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border)), child: const Text('读取')),
                  const SizedBox(width: 6),
                  FilledButton(onPressed: _mergeCapture, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('合并保存')),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ================================================================ 添加 / 编辑账号表单

Future<void> showAddEditAccountSheet(BuildContext context, {String? accountId}) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => _AccountFormSheet(accountId: accountId),
  );
}

class _CustomFieldDraft {
  final TextEditingController key;
  final TextEditingController value;

  _CustomFieldDraft(String k, String v)
      : key = TextEditingController(text: k),
        value = TextEditingController(text: v);

  void dispose() {
    key.dispose();
    value.dispose();
  }
}

class _AccountFormSheet extends StatefulWidget {
  final String? accountId;

  const _AccountFormSheet({this.accountId});

  @override
  State<_AccountFormSheet> createState() => _AccountFormSheetState();
}

class _AccountFormSheetState extends State<_AccountFormSheet> {
  final StoreService _store = StoreService.instance;
  final _nameCtrl = TextEditingController();
  final _urlCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _uidCtrl = TextEditingController();
  final _remarkCtrl = TextEditingController();
  final List<_CustomFieldDraft> _fields = [];
  String _platformId = 'douyin_creator';
  String _groupId = 'default';
  String? _editingId;

  @override
  void initState() {
    super.initState();
    _editingId = widget.accountId;
    if (_editingId != null) {
      final acc = _store.accountById(_editingId!);
      if (acc != null) {
        _platformId = '${acc['platform']}';
        _groupId = '${acc['groupId']}';
        _nameCtrl.text = '${acc['name'] ?? ''}';
        _urlCtrl.text = '${acc['targetUrl'] ?? ''}';
        _phoneCtrl.text = '${acc['phone'] ?? ''}';
        _uidCtrl.text = '${acc['uid'] ?? ''}';
        _remarkCtrl.text = '${acc['remark'] ?? ''}';
        final cf = acc['customFields'];
        if (cf is Map) {
          cf.forEach((k, v) => _fields.add(_CustomFieldDraft('$k', '$v')));
        }
      }
    } else {
      final firstPlatform = _store.platforms.firstWhere((p) => p['id'] == 'douyin_creator', orElse: () => _store.platforms.first);
      _platformId = '${firstPlatform['id']}';
      _urlCtrl.text = '${firstPlatform['url'] ?? ''}';
      for (final key in _store.fieldTemplates) {
        _fields.add(_CustomFieldDraft(key, ''));
      }
      if (_fields.isEmpty) _fields.add(_CustomFieldDraft('', ''));
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _urlCtrl.dispose();
    _phoneCtrl.dispose();
    _uidCtrl.dispose();
    _remarkCtrl.dispose();
    for (final f in _fields) {
      f.dispose();
    }
    super.dispose();
  }

  void _save() {
    try {
      final customFields = <String, String>{};
      for (final f in _fields) {
        final k = f.key.text.trim();
        if (k.isNotEmpty) customFields[k] = f.value.text;
      }
      final payload = {
        'platform': _platformId,
        'name': _nameCtrl.text,
        'targetUrl': _urlCtrl.text,
        'groupId': _groupId,
        'phone': _phoneCtrl.text,
        'uid': _uidCtrl.text,
        'remark': _remarkCtrl.text,
        'customFields': customFields,
      };
      if (_editingId != null) {
        _store.updateAccount(_editingId!, payload);
        showSnack(context, '账号已更新');
      } else {
        _store.addAccount(payload);
        showSnack(context, '账号已添加，可进入详情维护 Cookie');
      }
      Navigator.pop(context);
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final platforms = _store.platforms;
    final groups = _store.groups;
    final editing = _editingId != null;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.9),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                const SizedBox(height: 14),
                Text(editing ? '编辑账号档案' : '添加网页账号', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text('账号资料保存在本机；可在详情页通过内嵌登录或 Cookie 助手维护登录态。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                const SizedBox(height: 14),
                const _FormLabel('选择目标平台或预设'),
                DropdownButtonFormField<String>(
                  value: platforms.any((p) => p['id'] == _platformId) ? _platformId : platforms.first['id'] as String,
                  dropdownColor: StarBoxColors.panel,
                  isExpanded: true,
                  items: platforms.map((p) => DropdownMenuItem(value: '${p['id']}', child: Text('${p['iconEmoji'] ?? '🌐'} ${p['name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)))).toList(),
                  onChanged: (v) {
                    if (v == null) return;
                    final old = _store.platforms.firstWhere((p) => p['id'] == _platformId, orElse: () => _store.platforms.first);
                    final next = _store.platforms.firstWhere((p) => p['id'] == v, orElse: () => _store.platforms.first);
                    setState(() {
                      _platformId = v;
                      if (!editing && '${next['url'] ?? ''}'.isNotEmpty) _urlCtrl.text = '${next['url']}';
                      if (editing && (_urlCtrl.text.isEmpty || _urlCtrl.text == '${old['url'] ?? ''}')) _urlCtrl.text = '${next['url'] ?? ''}';
                    });
                  },
                  decoration: const InputDecoration(),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(child: _field('账号名称', _nameCtrl, hint: '留空自动生成')),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const _FormLabel('所属分组'),
                          DropdownButtonFormField<String>(
                            value: groups.any((g) => g['id'] == _groupId) ? _groupId : 'default',
                            dropdownColor: StarBoxColors.panel,
                            isExpanded: true,
                            items: groups.map((g) => DropdownMenuItem(value: '${g['id']}', child: Text('${g['icon'] ?? '📁'} ${g['name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)))).toList(),
                            onChanged: (v) => setState(() => _groupId = v ?? 'default'),
                            decoration: const InputDecoration(),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                _field('目标网址 / 登录入口 *', _urlCtrl, hint: 'https://...'),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(child: _field('登录账号 / 手机号', _phoneCtrl, hint: '用于导出与搜索')),
                    const SizedBox(width: 10),
                    Expanded(child: _field('UID', _uidCtrl, hint: '平台 UID（可选）')),
                  ],
                ),
                const SizedBox(height: 10),
                _field('备注', _remarkCtrl, hint: '账号用途、负责人等备注'),
                const SizedBox(height: 14),
                Row(
                  children: [
                    const Expanded(child: _FormLabel('自定义字段')),
                    TextButton.icon(
                      onPressed: () => setState(() => _fields.add(_CustomFieldDraft('', ''))),
                      icon: const Icon(Icons.add_rounded, size: 17),
                      label: const Text('添加字段', style: TextStyle(fontSize: 12.5)),
                    ),
                  ],
                ),
                ..._fields.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final f = entry.value;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      children: [
                        Expanded(child: TextField(controller: f.key, style: const TextStyle(fontSize: 13), decoration: const InputDecoration(hintText: '字段名'))),
                        const SizedBox(width: 8),
                        Expanded(child: TextField(controller: f.value, style: const TextStyle(fontSize: 13), decoration: const InputDecoration(hintText: '字段值'))),
                        IconButton(
                          icon: const Icon(Icons.close_rounded, size: 18, color: StarBoxColors.faint),
                          onPressed: () => setState(() {
                            _fields.removeAt(idx).dispose();
                          }),
                        ),
                      ],
                    ),
                  );
                }),
                if (_store.suggestedFields.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _store.suggestedFields
                        .where((s) => !_fields.any((f) => f.key.text.trim() == s))
                        .take(8)
                        .map((s) => ActionChip(
                              label: Text('＋ $s', style: const TextStyle(fontSize: 11.5)),
                              backgroundColor: StarBoxColors.panel,
                              side: const BorderSide(color: StarBoxColors.border),
                              onPressed: () => setState(() => _fields.add(_CustomFieldDraft(s, ''))),
                            ))
                        .toList(),
                  ),
                ],
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(context),
                        style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border), padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                        child: const Text('取消'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      flex: 2,
                      child: FilledButton(
                        onPressed: _save,
                        style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                        child: Text(editing ? '保存修改' : '添加账号', style: const TextStyle(fontWeight: FontWeight.w700)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _field(String label, TextEditingController ctrl, {String hint = ''}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _FormLabel(label),
        TextField(controller: ctrl, style: const TextStyle(fontSize: 13), decoration: InputDecoration(hintText: hint)),
      ],
    );
  }
}

class _FormLabel extends StatelessWidget {
  final String text;

  const _FormLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Text(text, style: const TextStyle(fontSize: 12, color: StarBoxColors.muted)),
    );
  }
}

// ================================================================ 分组 / 平台 / 字段模板

Future<void> showGroupsSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => const _GroupsSheet(),
  );
}

class _GroupsSheet extends StatefulWidget {
  const _GroupsSheet();

  @override
  State<_GroupsSheet> createState() => _GroupsSheetState();
}

class _GroupsSheetState extends State<_GroupsSheet> {
  final StoreService _store = StoreService.instance;
  final _nameCtrl = TextEditingController();
  final _iconCtrl = TextEditingController(text: '📁');

  @override
  void dispose() {
    _nameCtrl.dispose();
    _iconCtrl.dispose();
    super.dispose();
  }

  Future<void> _add() async {
    try {
      _store.addGroup({'name': _nameCtrl.text, 'icon': _iconCtrl.text.trim().isEmpty ? '📁' : _iconCtrl.text.trim(), 'color': '#22d3ee'});
      _nameCtrl.clear();
      setState(() {});
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _edit(Map<String, dynamic> g) async {
    final nameCtrl = TextEditingController(text: '${g['name']}');
    final iconCtrl = TextEditingController(text: '${g['icon'] ?? '📁'}');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: StarBoxColors.panel,
        title: const Text('编辑分组', style: TextStyle(fontSize: 16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: iconCtrl, decoration: const InputDecoration(labelText: '图标（Emoji）')),
            const SizedBox(height: 10),
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: '分组名称')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('保存')),
        ],
      ),
    );
    if (ok == true) {
      try {
        _store.updateGroup('${g['id']}', {'name': nameCtrl.text, 'icon': iconCtrl.text});
        setState(() {});
      } catch (e) {
        if (mounted) showSnack(context, '$e'.replaceFirst('Exception: ', ''));
      }
    }
    nameCtrl.dispose();
    iconCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final groups = _store.groups;
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.82),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                    const SizedBox(height: 14),
                    const Text('📁 分组管理', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('删除分组后，组内账号会自动移入「默认分组」，账号本身不会被删除。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                    const SizedBox(height: 12),
                    ...groups.map((g) {
                      final isDefault = g['id'] == 'default';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: StarCard(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          child: Row(
                            children: [
                              Text('${g['icon'] ?? '📁'}', style: const TextStyle(fontSize: 18)),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${g['name']}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                                    Text('${_store.groupCount('${g['id']}')} 个账号', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                                  ],
                                ),
                              ),
                              if (!isDefault) ...[
                                IconButton(icon: const Icon(Icons.edit_outlined, size: 18, color: StarBoxColors.muted), onPressed: () => _edit(g)),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Color(0xFFFCA5A5)),
                                  onPressed: () async {
                                    final ok = await showConfirm(context, '删除分组', '确定删除分组「${g['name']}」吗？组内账号将移入默认分组。', okText: '删除', danger: true);
                                    if (!ok) return;
                                    _store.deleteGroup('${g['id']}');
                                    setState(() {});
                                  },
                                ),
                              ] else
                                starPill('系统预设'),
                            ],
                          ),
                        ),
                      );
                    }),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        SizedBox(width: 68, child: TextField(controller: _iconCtrl, textAlign: TextAlign.center, decoration: const InputDecoration(hintText: '📁'))),
                        const SizedBox(width: 8),
                        Expanded(child: TextField(controller: _nameCtrl, decoration: const InputDecoration(hintText: '输入新分组名称'))),
                        const SizedBox(width: 8),
                        FilledButton(onPressed: _add, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('添加')),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

Future<void> showPlatformsSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => const _PlatformsSheet(),
  );
}

class _PlatformsSheet extends StatefulWidget {
  const _PlatformsSheet();

  @override
  State<_PlatformsSheet> createState() => _PlatformsSheetState();
}

class _PlatformsSheetState extends State<_PlatformsSheet> {
  final StoreService _store = StoreService.instance;
  final _emojiCtrl = TextEditingController(text: '🌐');
  final _nameCtrl = TextEditingController();
  final _tagCtrl = TextEditingController();
  final _urlCtrl = TextEditingController();

  @override
  void dispose() {
    _emojiCtrl.dispose();
    _nameCtrl.dispose();
    _tagCtrl.dispose();
    _urlCtrl.dispose();
    super.dispose();
  }

  void _add() {
    try {
      _store.addPlatform({'iconEmoji': _emojiCtrl.text.trim().isEmpty ? '🌐' : _emojiCtrl.text.trim(), 'name': _nameCtrl.text, 'tag': _tagCtrl.text, 'url': _urlCtrl.text});
      _nameCtrl.clear();
      _tagCtrl.clear();
      _urlCtrl.clear();
      setState(() {});
      showSnack(context, '平台已添加到平台库');
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final list = _store.platforms;
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                    const SizedBox(height: 14),
                    const Text('🌐 目标平台库管理', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('系统预设平台不可删除；自定义平台会出现在「添加账号」的平台列表中，可随时删除。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                    const SizedBox(height: 12),
                    ...list.map((p) {
                      final custom = p['isCustom'] == true;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: StarCard(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          child: Row(
                            children: [
                              Text('${p['iconEmoji'] ?? '🌐'}', style: const TextStyle(fontSize: 18)),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${p['name']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                    Text('${p['tag'] ?? ''} · ${p['url'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                                  ],
                                ),
                              ),
                              if (custom)
                                IconButton(
                                  icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Color(0xFFFCA5A5)),
                                  onPressed: () async {
                                    final ok = await showConfirm(context, '删除平台', '确定从平台库删除「${p['name']}」吗？', okText: '删除', danger: true);
                                    if (!ok) return;
                                    _store.deletePlatform('${p['id']}');
                                    setState(() {});
                                  },
                                )
                              else
                                starPill('预设'),
                            ],
                          ),
                        ),
                      );
                    }),
                    const SizedBox(height: 10),
                    const Text('添加自定义平台', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        SizedBox(width: 64, child: TextField(controller: _emojiCtrl, textAlign: TextAlign.center, decoration: const InputDecoration(hintText: '🌐'))),
                        const SizedBox(width: 8),
                        Expanded(child: TextField(controller: _nameCtrl, decoration: const InputDecoration(hintText: '平台名称'))),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(child: TextField(controller: _tagCtrl, decoration: const InputDecoration(hintText: '短标签（如：测试）'))),
                        const SizedBox(width: 8),
                        Expanded(flex: 2, child: TextField(controller: _urlCtrl, keyboardType: TextInputType.url, decoration: const InputDecoration(hintText: 'https://...'))),
                      ],
                    ),
                    const SizedBox(height: 10),
                    SizedBox(width: double.infinity, child: FilledButton(onPressed: _add, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('添加到平台库'))),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

Future<void> showFieldTemplatesSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => const _FieldTemplatesSheet(),
  );
}

class _FieldTemplatesSheet extends StatefulWidget {
  const _FieldTemplatesSheet();

  @override
  State<_FieldTemplatesSheet> createState() => _FieldTemplatesSheetState();
}

class _FieldTemplatesSheetState extends State<_FieldTemplatesSheet> {
  final StoreService _store = StoreService.instance;
  final _newCtrl = TextEditingController();

  @override
  void dispose() {
    _newCtrl.dispose();
    super.dispose();
  }

  void _add(String key) {
    final k = key.trim();
    if (k.isEmpty) return;
    final list = _store.fieldTemplates;
    if (list.contains(k)) {
      showSnack(context, '该字段已在模板中');
      return;
    }
    list.add(k);
    _store.saveFieldTemplates(list);
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final list = _store.fieldTemplates;
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.82),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                    const SizedBox(height: 14),
                    const Text('🏷️ 默认自定义字段模板', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('模板字段会在新建账号时自动预填到自定义字段中；修改后立即保存。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                    const SizedBox(height: 12),
                    if (list.isEmpty)
                      const Text('暂无默认字段', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint))
                    else
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: list.map((k) => InputChip(
                              label: Text(k, style: const TextStyle(fontSize: 12.5)),
                              backgroundColor: const Color(0x337C6CFF),
                              side: const BorderSide(color: Color(0x557C6CFF)),
                              onDeleted: () {
                                final next = _store.fieldTemplates..remove(k);
                                _store.saveFieldTemplates(next);
                                setState(() {});
                              },
                            )).toList(),
                      ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(child: TextField(controller: _newCtrl, decoration: const InputDecoration(hintText: '输入字段名，例如：负责人'))),
                        const SizedBox(width: 8),
                        FilledButton(
                          onPressed: () {
                            _add(_newCtrl.text);
                            _newCtrl.clear();
                          },
                          style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                          child: const Text('添加'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    const Text('常用推荐（点击添加）', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _store.suggestedFields
                          .where((s) => !list.contains(s))
                          .map((s) => ActionChip(
                                label: Text('＋ $s', style: const TextStyle(fontSize: 12)),
                                backgroundColor: StarBoxColors.panel,
                                side: const BorderSide(color: StarBoxColors.border),
                                onPressed: () {
                                  _add(s);
                                  setState(() {});
                                },
                              ))
                          .toList(),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

// ================================================================ 批量导入

Future<void> showImportSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => const _ImportSheet(),
  );
}

class _ImportSheet extends StatefulWidget {
  const _ImportSheet();

  @override
  State<_ImportSheet> createState() => _ImportSheetState();
}

class _ImportSheetState extends State<_ImportSheet> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _ctrl = TextEditingController();
  List<Map<String, dynamic>> _preview = [];

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _update() {
    setState(() => _preview = _store.previewImportAccounts(_ctrl.text));
  }

  void _import() {
    final entries = _preview.where((e) => e['valid'] == true).toList();
    if (entries.isEmpty) {
      showSnack(context, '没有可导入的有效账号，请检查内容');
      return;
    }
    final res = _store.batchAddAccounts(entries);
    showSnack(context, '批量导入完成：成功 ${res['imported']} 个，跳过 ${res['skipped']} 个');
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final valid = _preview.where((e) => e['valid'] == true).length;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.9),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                const SizedBox(height: 14),
                const Text('批量导入账号', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text('支持从表格复制的制表符文本或 CSV。表头推荐：账号名、平台、网址、分组、备注、手机号、UID；其余列会自动作为自定义字段；分组不存在时自动创建。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    OutlinedButton.icon(
                      onPressed: () async {
                        final text = await readClipboardText();
                        if (text == null || text.isEmpty) return;
                        _ctrl.text = text;
                        _update();
                      },
                      style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border)),
                      icon: const Icon(Icons.content_paste_rounded, size: 17),
                      label: const Text('从剪贴板粘贴'),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: () {
                        _ctrl.text = '账号名\t平台\t网址\t分组\t备注\t手机号\tUID\n抖音主号\t抖音\thttps://creator.douyin.com/\t默认分组\t示例账号\t13800000000\t10001\nB站主号\tB站\thttps://member.bilibili.com/platform/home\t默认分组\t示例账号\t13800000001\t10002';
                        _update();
                      },
                      child: const Text('填入示例', style: TextStyle(fontSize: 12.5)),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _ctrl,
                  maxLines: 6,
                  minLines: 4,
                  style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                  onChanged: (_) => _update(),
                  decoration: const InputDecoration(hintText: '粘贴表格内容，第一行建议包含表头…'),
                ),
                const SizedBox(height: 10),
                if (_preview.isNotEmpty) ...[
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      starPill('有效 $valid', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                      starPill('无效 ${_preview.length - valid}', color: const Color(0xFFFCA5A5), bg: const Color(0x1FF87171)),
                      starPill('共解析 ${_preview.length} 行'),
                    ],
                  ),
                  const SizedBox(height: 8),
                  ..._preview.take(30).map((e) => Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(10), border: Border.all(color: StarBoxColors.border)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${e['valid'] == true ? '✅ 可导入' : (e['duplicate'] == true ? '⚠️ 重复' : '❌ 无效')} · ${e['name']}（${e['platformTag']}）', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                            const SizedBox(height: 2),
                            Text('${e['targetUrl']} · 分组：${e['groupName']}${('${e['reason'] ?? ''}').isNotEmpty ? ' · ${e['reason']}' : ''}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                          ],
                        ),
                      )),
                ] else
                  const Text('粘贴表格或选择示例后，这里会显示导入预览', style: TextStyle(fontSize: 12, color: StarBoxColors.faint)),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: valid > 0 ? _import : null,
                    style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    child: Text(valid > 0 ? '确认导入 $valid 个账号' : '确认导入', style: const TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ================================================================ 导出 / Cookie 工具箱 / 备份

Future<void> showExportAccountsSheet(BuildContext context, {required String groupId, required List<Map<String, dynamic>> visible}) async {
  String scope = 'all';
  String format = 'csv';
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) {
        final store = StoreService.instance;
        List<Map<String, dynamic>> pick() {
          if (scope == 'group' && groupId != 'all') {
            return store.accounts.where((a) => a['groupId'] == groupId).toList();
          }
          if (scope == 'filtered') return visible;
          return store.accounts;
        }

        final list = pick();
        final text = store.exportAccountsText(list, format);
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.85),
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                  const SizedBox(height: 14),
                  const Text('导出账号清单', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  const Text('CSV / JSON 账号清单不包含 Cookie 与自定义字段；带 Cookie 格式会包含 Cookie 数据，请妥善保管导出文件。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                  const SizedBox(height: 12),
                  const _FormLabel('导出范围'),
                  DropdownButtonFormField<String>(
                    value: scope,
                    dropdownColor: StarBoxColors.panel,
                    items: [
                      DropdownMenuItem(value: 'all', child: Text('全部账号（${store.accounts.length} 个）')),
                      DropdownMenuItem(value: 'group', child: Text('当前分组（${groupId == 'all' ? '全部账号' : '所选分组'}）')),
                      DropdownMenuItem(value: 'filtered', child: Text('当前筛选结果（${visible.length} 个）')),
                    ],
                    onChanged: (v) => setSheetState(() => scope = v ?? 'all'),
                  ),
                  const SizedBox(height: 10),
                  const _FormLabel('导出格式'),
                  DropdownButtonFormField<String>(
                    value: format,
                    dropdownColor: StarBoxColors.panel,
                    items: const [
                      DropdownMenuItem(value: 'csv', child: Text('CSV 账号清单（Excel 可直接打开）')),
                      DropdownMenuItem(value: 'json', child: Text('JSON 账号清单')),
                      DropdownMenuItem(value: 'cookie-json', child: Text('带 Cookie 打包（JSON）')),
                      DropdownMenuItem(value: 'cookie-txt', child: Text('带 Cookie 文本行（cookie---手机号）')),
                    ],
                    onChanged: (v) => setSheetState(() => format = v ?? 'csv'),
                  ),
                  const SizedBox(height: 10),
                  Container(
                    width: double.infinity,
                    constraints: const BoxConstraints(maxHeight: 180),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(10), border: Border.all(color: StarBoxColors.border)),
                    child: SingleChildScrollView(child: Text(text.isEmpty ? '没有可导出的账号' : (text.length > 1600 ? '${text.substring(0, 1600)}…' : text), style: const TextStyle(fontSize: 11.5, fontFamily: 'monospace', color: StarBoxColors.muted, height: 1.5))),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: list.isEmpty ? null : () => copyText(ctx, text, '已复制 ${list.length} 个账号的导出内容'),
                          style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border), padding: const EdgeInsets.symmetric(vertical: 12)),
                          icon: const Icon(Icons.copy_rounded, size: 17),
                          label: const Text('复制结果'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: list.isEmpty
                              ? null
                              : () async {
                                  final ext = format == 'csv' ? 'csv' : (format == 'cookie-txt' ? 'txt' : 'json');
                                  final prefix = format.startsWith('cookie') ? 'cookies' : 'accounts';
                                  final path = await store.saveExport('$prefix-${DateTime.now().millisecondsSinceEpoch}.$ext', text);
                                  if (ctx.mounted) showSnack(ctx, '已保存到：$path');
                                },
                          style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 12)),
                          icon: const Icon(Icons.save_alt_rounded, size: 17),
                          label: const Text('保存为文件'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
}

Future<void> showCookieToolboxSheet(BuildContext context, {String groupId = 'all'}) async {
  String scope = groupId != 'all' ? 'group' : 'all';
  String format = 'cookie-phone';
  final templateCtrl = TextEditingController(text: '{name}:{cookie}---{phone}');
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) {
        final store = StoreService.instance;
        List<Map<String, dynamic>> pick() {
          if (scope == 'group' && groupId != 'all') return store.accounts.where((a) => a['groupId'] == groupId).toList();
          return store.accounts;
        }

        final list = pick();
        final text = store.formatCookieOutput(list, format, template: templateCtrl.text.isEmpty ? '{cookie}---{phone}' : templateCtrl.text);
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.88),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                    const SizedBox(height: 14),
                    const Text('🧰 Cookie 工具箱', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('按格式批量生成 Cookie 文本，支持一键复制或保存为文件。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        const Text('范围：', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted)),
                        const SizedBox(width: 8),
                        ChoiceChip(label: const Text('全部'), selected: scope == 'all', onSelected: (_) => setSheetState(() => scope = 'all')),
                        const SizedBox(width: 6),
                        if (groupId != 'all') ChoiceChip(label: const Text('当前分组'), selected: scope == 'group', onSelected: (_) => setSheetState(() => scope = 'group')),
                        const Spacer(),
                        Text('共 ${list.length} 个账号', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint)),
                      ],
                    ),
                    const SizedBox(height: 8),
                    const _FormLabel('输出格式'),
                    DropdownButtonFormField<String>(
                      value: format,
                      dropdownColor: StarBoxColors.panel,
                      items: const [
                        DropdownMenuItem(value: 'cookie-phone', child: Text('Cookie---手机号')),
                        DropdownMenuItem(value: 'header', child: Text('Cookie Header')),
                        DropdownMenuItem(value: 'python', child: Text('Python 字典')),
                        DropdownMenuItem(value: 'json', child: Text('JSON（含完整字段）')),
                        DropdownMenuItem(value: 'custom', child: Text('自定义模板')),
                      ],
                      onChanged: (v) => setSheetState(() => format = v ?? 'cookie-phone'),
                    ),
                    if (format == 'custom') ...[
                      const SizedBox(height: 8),
                      TextField(
                        controller: templateCtrl,
                        style: const TextStyle(fontSize: 12.5, fontFamily: 'monospace'),
                        onChanged: (_) => setSheetState(() {}),
                        decoration: const InputDecoration(labelText: '自定义模板：{cookie} {name} {phone} {uid} {platform} {group} {remark}'),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Container(
                      width: double.infinity,
                      constraints: const BoxConstraints(maxHeight: 180),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(10), border: Border.all(color: StarBoxColors.border)),
                      child: SingleChildScrollView(child: Text(text.trim().isEmpty ? '暂无可用 Cookie 内容' : (text.length > 1800 ? '${text.substring(0, 1800)}…' : text), style: const TextStyle(fontSize: 11.5, fontFamily: 'monospace', color: StarBoxColors.muted, height: 1.5))),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: text.trim().isEmpty ? null : () => copyText(ctx, text, '已复制 Cookie 结果'),
                            style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border), padding: const EdgeInsets.symmetric(vertical: 12)),
                            icon: const Icon(Icons.copy_rounded, size: 17),
                            label: const Text('复制结果'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: text.trim().isEmpty
                                ? null
                                : () async {
                                    final path = await store.saveExport('cookie-toolbox-${DateTime.now().millisecondsSinceEpoch}.txt', text);
                                    if (ctx.mounted) showSnack(ctx, '已保存到：$path');
                                  },
                            style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 12)),
                            icon: const Icon(Icons.save_alt_rounded, size: 17),
                            label: const Text('保存为文件'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    ),
  );
  templateCtrl.dispose();
}

Future<void> showBackupSheet(BuildContext context) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (_) => const _BackupSheet(),
  );
}

class _BackupSheet extends StatefulWidget {
  const _BackupSheet();

  @override
  State<_BackupSheet> createState() => _BackupSheetState();
}

class _BackupSheetState extends State<_BackupSheet> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _importCtrl = TextEditingController();
  String _savedPath = '';

  @override
  void dispose() {
    _importCtrl.dispose();
    super.dispose();
  }

  Future<void> _export() async {
    final backup = _store.exportBackup();
    final text = const JsonEncoder.withIndent('  ').convert(backup);
    final path = await _store.saveExport('starbox-backup-${DateTime.now().millisecondsSinceEpoch}.json', text);
    if (!mounted) return;
    setState(() => _savedPath = path);
    showSnack(context, '备份已保存到：$path');
  }

  Future<void> _import() async {
    if (_importCtrl.text.trim().isEmpty) {
      showSnack(context, '请先粘贴备份 JSON 或从剪贴板读取');
      return;
    }
    final ok = await showConfirm(context, '导入备份', '导入会覆盖当前账号、分组、自定义平台与字段模板，确定继续吗？', okText: '覆盖导入', danger: true);
    if (!ok) return;
    try {
      final res = _store.importBackup(_importCtrl.text);
      showSnack(context, '导入完成：账号 ${res['accounts']} 个、分组 ${res['groups']} 个、自定义平台 ${res['customPlatforms']} 个、字段模板 ${res['fieldTemplates']} 个');
      Navigator.pop(context);
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.86),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                const SizedBox(height: 14),
                const Text('📦 数据备份与恢复', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text('可将全部账号（含 Cookie）、分组、自定义平台与字段模板导出为 JSON 备份保存到应用文档目录，也可粘贴历史备份 JSON 覆盖恢复。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _export,
                    style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    icon: const Icon(Icons.file_download_outlined, size: 18),
                    label: const Text('导出完整备份（保存到应用文档目录）', style: TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ),
                if (_savedPath.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text('已保存：$_savedPath', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                  ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    const Expanded(child: Text('导入备份数据', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700))),
                    TextButton(
                      onPressed: () async {
                        final text = await readClipboardText();
                        if (text != null) setState(() => _importCtrl.text = text);
                      },
                      child: const Text('从剪贴板粘贴', style: TextStyle(fontSize: 12.5)),
                    ),
                  ],
                ),
                TextField(
                  controller: _importCtrl,
                  maxLines: 6,
                  minLines: 4,
                  style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                  decoration: const InputDecoration(hintText: '请在此粘贴导出的备份 JSON 字符串…'),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: _import,
                    style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFFCA5A5), side: const BorderSide(color: Color(0x55F87171)), padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    child: const Text('确认覆盖导入'),
                  ),
                ),
                const SizedBox(height: 10),
                const Text('提示：备份文件包含 Cookie，请妥善保管。安卓端导出文件位于应用文档目录的 starbox_exports 文件夹中。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.6)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ================================================================ 批量换分组 / 绑定插件

Future<void> showMoveGroupSheet(BuildContext context, List<String> ids) async {
  final store = StoreService.instance;
  await showModalBottomSheet<void>(
    context: context,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
            const SizedBox(height: 14),
            Text('将所选 ${ids.length} 个账号移动到：', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            ...store.groups.map((g) => ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Text('${g['icon'] ?? '📁'}', style: const TextStyle(fontSize: 19)),
                  title: Text('${g['name']}', style: const TextStyle(fontSize: 13.5)),
                  subtitle: Text('${store.groupCount('${g['id']}')} 个账号', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                  trailing: const Icon(Icons.chevron_right_rounded, color: StarBoxColors.faint),
                  onTap: () {
                    final n = store.moveAccountsToGroup(ids, '${g['id']}');
                    showSnack(ctx, '已移动 $n 个账号到「${g['name']}」');
                    Navigator.pop(ctx);
                  },
                )),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: TextButton.icon(
                    onPressed: () async {
                      final name = await showTextInputDialog(ctx, title: '新建分组并移动', label: '分组名称', hint: '例如：矩阵A', pasteButton: false);
                      if (name == null || name.trim().isEmpty) return;
                      try {
                        final g = store.addGroup({'name': name});
                        final n = store.moveAccountsToGroup(ids, '${g['id']}');
                        if (ctx.mounted) showSnack(ctx, '已新建分组并移动 $n 个账号');
                        if (ctx.mounted) Navigator.pop(ctx);
                      } catch (e) {
                        if (ctx.mounted) showSnack(ctx, '$e'.replaceFirst('Exception: ', ''));
                      }
                    },
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('新建分组并移动'),
                  ),
                ),
                TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('取消', style: TextStyle(color: StarBoxColors.muted))),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}

Future<void> showBatchPluginSheet(BuildContext context, List<String> ids) async {
  final store = StoreService.instance;
  final installed = store.installedPlugins;
  if (installed.isEmpty) {
    showSnack(context, '还没有下载任何插件，请先到「插件中心」下载插件包');
    return;
  }
  final selected = <String>{};
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.8),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)))),
                const SizedBox(height: 14),
                Text('🧩 为所选 ${ids.length} 个账号批量绑定插件', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text('会覆盖所选账号原有的插件绑定；仅记录绑定关系并随备份导出，实际运行需在电脑端宿主。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.5)),
                const SizedBox(height: 8),
                ...installed.map((p) => CheckboxListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      activeColor: StarBoxColors.accent,
                      value: selected.contains('${p['id']}'),
                      title: Text('${p['name']}', style: const TextStyle(fontSize: 13.5)),
                      subtitle: Text('${p['id']}', style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                      onChanged: (v) => setSheetState(() {
                        if (v == true) {
                          selected.add('${p['id']}');
                        } else {
                          selected.remove('${p['id']}');
                        }
                      }),
                    )),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () {
                      final list = selected.toList();
                      for (final id in ids) {
                        try {
                          store.updateAccount(id, {'pluginIds': list});
                        } catch (_) {}
                      }
                      showSnack(ctx, '已为 ${ids.length} 个账号绑定 ${list.length} 个插件');
                      Navigator.pop(ctx);
                    },
                    style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    child: const Text('应用绑定', style: TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
