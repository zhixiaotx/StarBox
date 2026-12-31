import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:webview_flutter/webview_flutter.dart';

import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/ui_kit.dart';
import 'accounts_page.dart' show showBackupSheet;

// ================================================================ 通用浏览器页

class BrowserPage extends StatefulWidget {
  final String url;
  final String title;

  const BrowserPage({super.key, required this.url, this.title = '打开网页'});

  @override
  State<BrowserPage> createState() => _BrowserPageState();
}

class _BrowserPageState extends State<BrowserPage> {
  late final WebViewController _controller;
  bool _loading = true;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(StarBoxColors.bg)
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) {
          if (mounted) setState(() => _loading = true);
        },
        onPageFinished: (_) {
          if (mounted) setState(() => _loading = false);
        },
        onWebResourceError: (err) {
          if (mounted) {
            setState(() {
              _loading = false;
              _error = '页面加载失败：${err.description}';
            });
          }
        },
      ))
      ..loadRequest(Uri.parse(widget.url));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            tooltip: '复制网址',
            icon: const Icon(Icons.link_rounded, color: StarBoxColors.muted),
            onPressed: () => copyText(context, widget.url, '已复制网址'),
          ),
          IconButton(
            tooltip: '刷新',
            icon: const Icon(Icons.refresh_rounded, color: StarBoxColors.muted),
            onPressed: () => _controller.reload(),
          ),
        ],
      ),
      body: Column(
        children: [
          if (_loading) const LinearProgressIndicator(minHeight: 2, backgroundColor: Color(0x14FFFFFF)),
          if (_error.isNotEmpty)
            Container(
              width: double.infinity,
              color: const Color(0x221F2937),
              padding: const EdgeInsets.all(8),
              child: Text(_error, style: const TextStyle(fontSize: 12, color: Color(0xFFFCA5A5))),
            ),
          Expanded(child: WebViewWidget(controller: _controller)),
        ],
      ),
    );
  }
}

// ================================================================ 组件中心

class ComponentsPage extends StatefulWidget {
  const ComponentsPage({super.key});

  @override
  State<ComponentsPage> createState() => _ComponentsPageState();
}

class _ComponentsPageState extends State<ComponentsPage> {
  final StoreService _store = StoreService.instance;
  List<Map<String, dynamic>> _components = [];
  bool _loading = true;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final base = _store.serverBase;
      final res = await http.get(Uri.parse('$base/components/catalog.json')).timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) throw Exception('服务器返回 HTTP ${res.statusCode}');
      final data = jsonDecode(utf8.decode(res.bodyBytes));
      final list = data is List ? data : (data is Map ? data['components'] : null);
      if (list is! List) throw Exception('组件目录格式不正确');
      if (!mounted) return;
      setState(() {
        _components = list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = '无法加载组件目录：${e.toString().replaceFirst('Exception: ', '')}。请确认电脑端已运行本地服务器（node apps/web/server.mjs），并在「设置与诊断」中配置正确的服务器地址。';
      });
    }
  }

  String _latestOf(Map<String, dynamic> c) {
    final latest = c['latest'];
    if (latest is String && latest.isNotEmpty) return latest;
    if (latest is Map) return '${latest['version'] ?? ''}';
    final versions = c['versions'];
    if (versions is List && versions.isNotEmpty) {
      final last = versions.last;
      if (last is Map) return '${last['version'] ?? ''}';
    }
    return '';
  }

  Map<String, dynamic> _versionOf(Map<String, dynamic> c) {
    final versions = (c['versions'] is List) ? (c['versions'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : <Map<String, dynamic>>[];
    if (versions.isEmpty) return <String, dynamic>{};
    final latest = _latestOf(c);
    for (final v in versions) {
      if ('${v['version']}' == latest) return v;
    }
    return versions.last;
  }

  String _catName(String cat) {
    const map = {'runtime': '运行时', 'media': '媒体处理', 'download': '下载引擎', 'script': '脚本引擎', 'decoder': '解码器', 'tool': '工具'};
    return map[cat] ?? (cat.isEmpty ? '组件' : cat);
  }

  String _bytes(int n) {
    if (n < 1024) return '$n B';
    if (n < 1024 * 1024) return '${(n / 1024).toStringAsFixed(1)} KB';
    return '${(n / 1024 / 1024).toStringAsFixed(1)} MB';
  }

  void _download(Map<String, dynamic> c) {
    final v = _versionOf(c);
    if (v.isEmpty) {
      showSnack(context, '该组件暂无可用版本');
      return;
    }
    DownloadService.instance.startComponent(serverBase: _store.serverBase, component: c, versionInfo: v);
    showSnack(context, '已开始下载组件：${c['name']}（可在「下载中心」查看进度）');
  }

  @override
  Widget build(BuildContext context) {
    final downloads = DownloadService.instance;
    return Scaffold(
      appBar: AppBar(
        title: const Text('组件中心'),
        actions: [IconButton(tooltip: '刷新组件目录', icon: const Icon(Icons.refresh_rounded, color: StarBoxColors.muted), onPressed: _load)],
      ),
      body: AnimatedBuilder(
        animation: Listenable.merge([_store, downloads]),
        builder: (context, _) {
          if (_loading && _components.isEmpty) return const Center(child: CircularProgressIndicator());
          if (_error.isNotEmpty && _components.isEmpty) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                StarCard(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('组件目录加载失败', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      Text(_error, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
                      const SizedBox(height: 10),
                      Text('当前服务器：${_store.serverBase}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                      const SizedBox(height: 10),
                      FilledButton(onPressed: _load, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('重新加载')),
                    ],
                  ),
                ),
              ],
            );
          }
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            children: [
              const Text('5 个本地组件已随星匣工具箱预先下载并提供本地组件市场服务；在安卓端可下载对应组件文件保存到应用文档目录，供电脑端使用。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.65)),
              const SizedBox(height: 12),
              ..._components.map((c) {
                final v = _versionOf(c);
                final id = '${c['id']}';
                final rec = _store.isComponentDownloaded(id);
                final taskId = 'comp_$id';
                final task = downloads.tasks[taskId];
                final size = (v['size'] as num?)?.toInt() ?? 0;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: StarCard(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 42,
                              height: 42,
                              decoration: BoxDecoration(color: const Color(0x337C6CFF), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0x557C6CFF))),
                              alignment: Alignment.center,
                              child: const Text('⧉', style: TextStyle(fontSize: 20, color: Color(0xFFD7D2FF), fontWeight: FontWeight.w800)),
                            ),
                            const SizedBox(width: 11),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    spacing: 6,
                                    runSpacing: 4,
                                    crossAxisAlignment: WrapCrossAlignment.center,
                                    children: [
                                      Text('${c['name'] ?? id}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                                      if (rec) starPill('已下载', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Wrap(
                                    spacing: 6,
                                    runSpacing: 4,
                                    children: [
                                      starPill(_catName('${c['category'] ?? ''}'), color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                                      starPill('v${v['version'] ?? ''}'),
                                      starPill(_bytes(size)),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text('${c['description'] ?? ''}', style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.65)),
                        const SizedBox(height: 6),
                        Text('${c['usedBy'] ?? ''}', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint, height: 1.55)),
                        const SizedBox(height: 6),
                        ExpansionTile(
                          tilePadding: EdgeInsets.zero,
                          childrenPadding: EdgeInsets.zero,
                          title: const Text('版本说明与校验信息', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted)),
                          children: [
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(10), border: Border.all(color: StarBoxColors.border)),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('执行文件：${v['executable'] ?? ''}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                                  Text('平台：${v['platform'] ?? 'win32-x64'} · 渠道：${v['channel'] ?? 'stable'}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                                  Text('SHA-256：${v['sha256'] ?? ''}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, fontFamily: 'monospace', height: 1.6)),
                                  if ('${v['notes'] ?? ''}'.isNotEmpty) Text('说明：${v['notes']}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                                ],
                              ),
                            ),
                          ],
                        ),
                        if (task != null && task.unfinished) ...[
                          const SizedBox(height: 6),
                          ClipRRect(borderRadius: BorderRadius.circular(99), child: LinearProgressIndicator(value: task.total > 0 ? task.percent : null, minHeight: 6, backgroundColor: const Color(0x14FFFFFF), valueColor: const AlwaysStoppedAnimation(Color(0xFF7C6CFF)))),
                          const SizedBox(height: 5),
                          Text('${task.status == 'paused' ? '已暂停' : '下载中'} ${(task.percent * 100).toStringAsFixed(0)}% · ${task.sizeText}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                        ],
                        if (task != null && task.status == 'error') ...[
                          const SizedBox(height: 4),
                          Text('下载失败：${task.error}', style: const TextStyle(fontSize: 11.5, color: Color(0xFFFCA5A5), height: 1.5)),
                        ],
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton.icon(
                                onPressed: (task != null && task.unfinished) ? null : () => _download(c),
                                style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
                                icon: const Icon(Icons.download_rounded, size: 17),
                                label: Text(rec ? '重新下载' : '下载组件', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                              ),
                            ),
                            if (rec) ...[
                              const SizedBox(width: 8),
                              OutlinedButton(
                                onPressed: () async {
                                  final ok = await showConfirm(context, '移除记录', '确定移除组件「${c['name']}」的下载记录吗？（不会删除已保存的文件）', okText: '移除', danger: true);
                                  if (!ok) return;
                                  _store.removeComponentRecord(id);
                                },
                                style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFFCA5A5), side: const BorderSide(color: Color(0x55F87171)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
                                child: const Text('移除记录', style: TextStyle(fontSize: 12)),
                              ),
                            ],
                            IconButton(
                              tooltip: '复制下载地址',
                              icon: const Icon(Icons.link_rounded, color: StarBoxColors.muted, size: 20),
                              onPressed: () {
                                final pkg = '${v['package'] ?? ''}';
                                copyText(context, pkg.isEmpty ? '' : '${_store.serverBase}/components/$pkg', '已复制组件下载地址');
                              },
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
            ],
          );
        },
      ),
    );
  }
}

// ================================================================ 应用中心

class AppsPage extends StatefulWidget {
  const AppsPage({super.key});

  @override
  State<AppsPage> createState() => _AppsPageState();
}

class _AppsPageState extends State<AppsPage> {
  final StoreService _store = StoreService.instance;

  Future<void> _add() async {
    final nameCtrl = TextEditingController();
    final urlCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: StarBoxColors.panel,
        title: const Text('添加快捷入口', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: '入口名称 *', hintText: '例如：飞书文档')),
            const SizedBox(height: 10),
            TextField(controller: urlCtrl, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: '网页地址 *', hintText: 'https://...')),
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
        final res = _store.addApp(name: nameCtrl.text, url: urlCtrl.text);
        if (mounted) showSnack(context, res['updated'] == true ? '已更新快捷入口' : '快捷入口已添加');
      } catch (e) {
        if (mounted) showSnack(context, '$e'.replaceFirst('Exception: ', ''));
      }
    }
    nameCtrl.dispose();
    urlCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('应用中心'),
        actions: [IconButton(tooltip: '添加快捷入口', icon: const Icon(Icons.add_rounded, color: StarBoxColors.muted), onPressed: _add)],
      ),
      body: AnimatedBuilder(
        animation: _store,
        builder: (context, _) {
          final apps = _store.apps;
          final platforms = _store.platforms;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            children: [
              starSectionTitle('🔗 我的快捷入口（${apps.length}）'),
              if (apps.isEmpty)
                StarCard(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('还没有快捷入口', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      const Text('添加常用网页工具或平台地址，一键从应用中心打开。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(onPressed: _add, icon: const Icon(Icons.add_rounded, size: 17), label: const Text('添加快捷入口')),
                    ],
                  ),
                )
              else
                ...apps.map((a) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: StarCard(
                        padding: const EdgeInsets.all(12),
                        child: Row(
                          children: [
                            Container(
                              width: 34,
                              height: 34,
                              decoration: BoxDecoration(color: const Color(0x337C6CFF), borderRadius: BorderRadius.circular(10)),
                              alignment: Alignment.center,
                              child: const Icon(Icons.link_rounded, size: 18, color: Color(0xFFCFD3FF)),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('${a['name']}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                                  Text('${a['url']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                                ],
                              ),
                            ),
                            TextButton(
                              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => BrowserPage(url: '${a['url']}', title: '${a['name']}'))),
                              child: const Text('打开'),
                            ),
                            IconButton(
                              icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Color(0xFFFCA5A5)),
                              onPressed: () async {
                                final ok = await showConfirm(context, '移除快捷入口', '确定移除「${a['name']}」吗？', okText: '移除', danger: true);
                                if (!ok) return;
                                _store.removeApp('${a['id']}');
                              },
                            ),
                          ],
                        ),
                      ),
                    )),
              const SizedBox(height: 10),
              const Text('网页端与电脑端还支持导入本机独立程序；安卓端支持网页快捷入口与平台导航。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.6)),
              const SizedBox(height: 16),
              starSectionTitle('🌐 平台导航（${platforms.length}）'),
              ...platforms.map((p) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: StarCard(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        children: [
                          Text('${p['iconEmoji'] ?? '🌐'}', style: const TextStyle(fontSize: 20)),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('${p['name']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                Text('${p['url'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                              ],
                            ),
                          ),
                          TextButton(
                            onPressed: () {
                              final url = '${p['loginUrl'] ?? p['url'] ?? ''}';
                              if (url.isEmpty) {
                                showSnack(context, '该平台没有预设网址');
                                return;
                              }
                              Navigator.push(context, MaterialPageRoute(builder: (_) => BrowserPage(url: url, title: '${p['name']}')));
                            },
                            child: const Text('打开'),
                          ),
                          IconButton(
                            icon: const Icon(Icons.copy_rounded, size: 17, color: StarBoxColors.muted),
                            onPressed: () => copyText(context, '${p['url'] ?? ''}', '已复制平台地址'),
                          ),
                        ],
                      ),
                    ),
                  )),
            ],
          );
        },
      ),
    );
  }
}

// ================================================================ 下载中心

class DownloadsPage extends StatelessWidget {
  const DownloadsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final downloads = DownloadService.instance;
    final store = StoreService.instance;
    return Scaffold(
      appBar: AppBar(
        title: const Text('下载中心'),
        actions: [
          PopupMenuButton<String>(
            color: StarBoxColors.panel,
            onSelected: (v) async {
              if (v == 'finished') {
                downloads.clearFinished();
              } else if (v == 'all') {
                final ok = await showConfirm(context, '清空全部任务', '确定清空全部下载任务吗？进行中的下载会被取消，已保存的文件不会被删除。', okText: '清空', danger: true);
                if (ok) downloads.clearAll();
              }
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'finished', child: Text('清空已结束任务')),
              PopupMenuItem(value: 'all', child: Text('清空全部任务')),
            ],
          ),
        ],
      ),
      body: AnimatedBuilder(
        animation: Listenable.merge([downloads, store]),
        builder: (context, _) {
          final tasks = downloads.all;
          final active = tasks.where((t) => t.unfinished).length;
          final done = tasks.where((t) => t.status == 'completed').length;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            children: [
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('统一下载管理', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text('插件包（.zpk）与组件包下载统一管理，支持暂停、继续、重试、取消与移除；当前服务器：${store.serverBase}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(child: _stat('全部任务', '${tasks.length}')),
                        const SizedBox(width: 8),
                        Expanded(child: _stat('进行中 / 暂停', '$active')),
                        const SizedBox(width: 8),
                        Expanded(child: _stat('已完成', '$done')),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              if (tasks.isEmpty)
                starEmpty('暂无下载任务', '在插件中心下载插件包、组件中心下载组件后，任务会实时显示在这里', icon: Icons.download_rounded)
              else
                ...tasks.map((t) => Padding(padding: const EdgeInsets.only(bottom: 10), child: _taskCard(context, t))),
            ],
          );
        },
      ),
    );
  }

  Widget _stat(String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
      decoration: BoxDecoration(color: StarBoxColors.panel, borderRadius: BorderRadius.circular(12), border: Border.all(color: StarBoxColors.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: StarBoxColors.muted)),
          const SizedBox(height: 3),
          Text(value, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }

  Widget _taskCard(BuildContext context, DownloadTask t) {
    final downloads = DownloadService.instance;
    final statusMap = {
      'pending': '等待中',
      'downloading': '下载中',
      'paused': '已暂停',
      'completed': '已完成',
      'cancelled': '已取消',
      'error': '失败',
    };
    final colorMap = {
      'completed': const Color(0xFF6EE7B7),
      'error': const Color(0xFFFCA5A5),
      'paused': const Color(0xFFFCD34D),
      'cancelled': StarBoxColors.muted,
      'downloading': const Color(0xFFC4BCFF),
    };
    final statusColor = colorMap[t.status] ?? StarBoxColors.muted;
    final pct = t.total > 0 ? '${(t.percent * 100).toStringAsFixed(0)}%' : (t.status == 'completed' ? '100%' : '');
    return StarCard(
      padding: const EdgeInsets.all(13),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(t.kind == 'plugin' ? Icons.extension_rounded : Icons.widgets_rounded, size: 18, color: StarBoxColors.accent2),
              const SizedBox(width: 7),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${t.name}${t.version.isNotEmpty ? ' v${t.version}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                    Text('${t.kind == 'plugin' ? '插件包' : '组件'} · ${t.filename}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                  ],
                ),
              ),
              starPill('${statusMap[t.status] ?? t.status}${pct.isNotEmpty ? ' $pct' : ''}', color: statusColor, bg: statusColor.withOpacity(0.14)),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: t.status == 'completed' ? 1 : (t.total > 0 ? t.percent : (t.status == 'downloading' || t.status == 'pending' ? null : 0)),
              minHeight: 6,
              backgroundColor: const Color(0x14FFFFFF),
              valueColor: AlwaysStoppedAnimation(t.status == 'error' ? const Color(0xFFF87171) : const Color(0xFF7C6CFF)),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            [
              t.sizeText,
              if (t.status == 'paused') '已暂停，点击「继续」将重新开始下载',
              if (t.status == 'completed') '文件已保存',
              if (t.status == 'cancelled') '已取消，点击「重试」可重新下载',
              if (t.error.isNotEmpty) t.error,
            ].join(' · '),
            style: TextStyle(fontSize: 11.5, color: t.error.isNotEmpty ? const Color(0xFFFCA5A5) : StarBoxColors.faint, height: 1.5),
          ),
          if (t.savePath.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text(t.savePath, style: const TextStyle(fontSize: 10.5, color: StarBoxColors.faint, height: 1.5)),
            ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              if (t.active) ...[
                _btn('暂停', () => downloads.pause(t.id)),
                _btn('取消', () => downloads.cancel(t.id), danger: true),
              ],
              if (t.status == 'paused') ...[
                _btn('继续', () => downloads.resume(t.id), primary: true),
                _btn('移除', () => downloads.removeTask(t.id), danger: true),
              ],
              if (t.status == 'error' || t.status == 'cancelled') ...[
                _btn('重试', () => downloads.retry(t.id), primary: true),
                _btn('移除', () => downloads.removeTask(t.id), danger: true),
              ],
              if (t.status == 'completed') _btn('移除记录', () => downloads.removeTask(t.id)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _btn(String label, VoidCallback onTap, {bool primary = false, bool danger = false}) {
    final style = primary
        ? FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(horizontal: 12), minimumSize: const Size(0, 32), tapTargetSize: MaterialTapTargetSize.shrinkWrap)
        : OutlinedButton.styleFrom(
            foregroundColor: danger ? const Color(0xFFFCA5A5) : StarBoxColors.text,
            side: BorderSide(color: danger ? const Color(0x55F87171) : StarBoxColors.border),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            minimumSize: const Size(0, 32),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          );
    final child = Text(label, style: const TextStyle(fontSize: 12));
    return primary ? FilledButton(onPressed: onTap, style: style, child: child) : OutlinedButton(onPressed: onTap, style: style, child: child);
  }
}

// ================================================================ 社区聊天室

class ChatPage extends StatefulWidget {
  const ChatPage({super.key});

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _inputCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();

  @override
  void dispose() {
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _send() {
    final text = _inputCtrl.text.trim();
    if (text.isEmpty) {
      showSnack(context, '消息不能为空');
      return;
    }
    try {
      _store.sendChat(text);
      _inputCtrl.clear();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollCtrl.hasClients) _scrollCtrl.jumpTo(_scrollCtrl.position.maxScrollExtent);
      });
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('社区聊天室'),
        actions: [
          IconButton(
            tooltip: '清空聊天记录',
            icon: const Icon(Icons.delete_sweep_outlined, color: StarBoxColors.muted),
            onPressed: () async {
              final ok = await showConfirm(context, '清空聊天记录', '确定清空本机全部聊天记录吗？', okText: '清空', danger: true);
              if (ok) _store.clearChat();
            },
          ),
        ],
      ),
      body: AnimatedBuilder(
        animation: _store,
        builder: (context, _) {
          final messages = _store.chat;
          return Column(
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                color: const Color(0xFF10131D),
                child: const Text('本地离线聊天室：消息保存在当前设备中，用于交流使用心得与问题反馈。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.muted, height: 1.5)),
              ),
              Expanded(
                child: messages.isEmpty
                    ? ListView(children: [const SizedBox(height: 40), starEmpty('还没有聊天消息', '发送第一条消息，开始本地社区交流', icon: Icons.chat_bubble_outline_rounded)])
                    : ListView.builder(
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        itemCount: messages.length,
                        itemBuilder: (context, index) {
                          final m = messages[index];
                          final self = m['self'] == true;
                          final author = '${m['author'] ?? '本地访客'}';
                          final ts = m['createdAt'] as int?;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Row(
                              mainAxisAlignment: self ? MainAxisAlignment.end : MainAxisAlignment.start,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (!self) ...[_avatar(author), const SizedBox(width: 8)],
                                Flexible(
                                  child: Container(
                                    constraints: const BoxConstraints(maxWidth: 280),
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: self ? const Color(0x337C6CFF) : StarBoxColors.panel,
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(color: self ? const Color(0x557C6CFF) : StarBoxColors.border),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text('$author · ${_fmtTime(ts)}', style: const TextStyle(fontSize: 10.5, color: StarBoxColors.faint)),
                                        const SizedBox(height: 4),
                                        Text('${m['content'] ?? ''}', style: const TextStyle(fontSize: 13, height: 1.55)),
                                      ],
                                    ),
                                  ),
                                ),
                                if (self) ...[const SizedBox(width: 8), _avatar(author)],
                              ],
                            ),
                          );
                        },
                      ),
              ),
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _inputCtrl,
                          maxLines: 3,
                          minLines: 1,
                          maxLength: 500,
                          decoration: const InputDecoration(hintText: '输入消息内容…', counterText: ''),
                          onSubmitted: (_) => _send(),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(onPressed: _send, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('发送')),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _avatar(String name) {
    return CircleAvatar(
      radius: 16,
      backgroundColor: const Color(0x337C6CFF),
      child: Text(name.trim().isEmpty ? '星' : name.trim().substring(0, 1), style: const TextStyle(fontSize: 12, color: Color(0xFFDDD8FF), fontWeight: FontWeight.w700)),
    );
  }

  String _fmtTime(int? ts) {
    if (ts == null) return '';
    final d = DateTime.fromMillisecondsSinceEpoch(ts);
    String p(int x) => x.toString().padLeft(2, '0');
    return '${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}';
  }
}

// ================================================================ 公告与需求 / 反馈

class NoticesPage extends StatefulWidget {
  final int initialTab;
  final String preselectedPluginId;
  final String preselectedPluginName;

  const NoticesPage({super.key, this.initialTab = 0, this.preselectedPluginId = '', this.preselectedPluginName = ''});

  @override
  State<NoticesPage> createState() => _NoticesPageState();
}

class _NoticesPageState extends State<NoticesPage> with SingleTickerProviderStateMixin {
  final StoreService _store = StoreService.instance;
  late final TabController _tabCtrl;
  final _reqTitleCtrl = TextEditingController();
  final _reqDetailCtrl = TextEditingController();
  final _reqContactCtrl = TextEditingController();
  final _fbContentCtrl = TextEditingController();
  final _fbContactCtrl = TextEditingController();
  String _reqCategory = '功能需求';
  String _fbPluginId = '';

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this, initialIndex: widget.initialTab);
    _fbPluginId = widget.preselectedPluginId;
    if (widget.preselectedPluginId.isNotEmpty) {
      _tabCtrl.addListener(_onTabChanged);
    }
  }

  void _onTabChanged() {
    if (!_tabCtrl.indexIsChanging && mounted) setState(() {});
  }

  @override
  void dispose() {
    _tabCtrl.removeListener(_onTabChanged);
    _tabCtrl.dispose();
    _reqTitleCtrl.dispose();
    _reqDetailCtrl.dispose();
    _reqContactCtrl.dispose();
    _fbContentCtrl.dispose();
    _fbContactCtrl.dispose();
    super.dispose();
  }

  void _submitRequest() {
    try {
      _store.addRequest(category: _reqCategory, title: _reqTitleCtrl.text, detail: _reqDetailCtrl.text, contact: _reqContactCtrl.text);
      _reqTitleCtrl.clear();
      _reqDetailCtrl.clear();
      _reqContactCtrl.clear();
      showSnack(context, '需求已提交并保存在本地');
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  void _submitFeedback() {
    try {
      final matches = _store.installedPlugins.where((p) => '${p['id']}' == _fbPluginId).toList();
      final pluginName = matches.isNotEmpty ? '${matches.first['name']}' : widget.preselectedPluginName;
      _store.addFeedback(
        pluginId: _fbPluginId,
        pluginName: pluginName,
        content: _fbContentCtrl.text,
        contact: _fbContactCtrl.text,
      );
      _fbContentCtrl.clear();
      _fbContactCtrl.clear();
      showSnack(context, '反馈已提交并保存在本地');
    } catch (e) {
      showSnack(context, '$e'.replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('公告与需求'),
        bottom: TabBar(
          controller: _tabCtrl,
          indicatorColor: StarBoxColors.accent,
          labelColor: const Color(0xFFDDD8FF),
          unselectedLabelColor: StarBoxColors.muted,
          tabs: const [Tab(text: '公告'), Tab(text: '软件需求'), Tab(text: '问题反馈')],
        ),
      ),
      body: AnimatedBuilder(
        animation: _store,
        builder: (context, _) {
          return TabBarView(
            controller: _tabCtrl,
            children: [
              _announcementsTab(),
              _requestsTab(),
              _feedbackTab(),
            ],
          );
        },
      ),
    );
  }

  Widget _announcementsTab() {
    final list = _store.announcements;
    final unread = list.where((a) => a['read'] != true).length;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
      children: [
        Row(
          children: [
            Expanded(child: Text('全部公告（未读 $unread）', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700))),
            TextButton(
              onPressed: () {
                _store.markAllAnnouncementsRead();
                showSnack(context, '全部公告已标为已读');
              },
              child: const Text('全部标为已读', style: TextStyle(fontSize: 12.5)),
            ),
          ],
        ),
        ...list.map((a) {
          final read = a['read'] == true;
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: StarCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      starPill('${a['tag'] ?? '公告'}', color: (a['tag'] == '公告') ? const Color(0xFFC4BCFF) : const Color(0xFFFCD34D), bg: (a['tag'] == '公告') ? const Color(0x337C6CFF) : const Color(0x1AFBBF24)),
                      const SizedBox(width: 7),
                      Expanded(child: Text('${a['title']}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700))),
                      if (!read) starPill('未读', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text('${a['body'] ?? ''}', style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.7)),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Text('${a['date'] ?? ''}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                      const Spacer(),
                      if (!read)
                        OutlinedButton(
                          onPressed: () => _store.readAnnouncement('${a['id']}'),
                          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 30), padding: const EdgeInsets.symmetric(horizontal: 10), tapTargetSize: MaterialTapTargetSize.shrinkWrap),
                          child: const Text('标为已读', style: TextStyle(fontSize: 12)),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }

  Widget _requestsTab() {
    final list = _store.requests;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
      children: [
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('💡 提交软件需求', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                value: _reqCategory,
                dropdownColor: StarBoxColors.panel,
                decoration: const InputDecoration(labelText: '需求分类'),
                items: const ['功能需求', '插件适配', '体验优化', '问题修复', '其他'].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                onChanged: (v) => setState(() => _reqCategory = v ?? '功能需求'),
              ),
              const SizedBox(height: 10),
              TextField(controller: _reqTitleCtrl, maxLength: 80, decoration: const InputDecoration(labelText: '需求标题 *', counterText: '')),
              const SizedBox(height: 8),
              TextField(controller: _reqDetailCtrl, maxLines: 4, minLines: 3, decoration: const InputDecoration(labelText: '详细描述 *', hintText: '说明使用场景、期望效果等')),
              const SizedBox(height: 8),
              TextField(controller: _reqContactCtrl, decoration: const InputDecoration(labelText: '联系方式（可选）')),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton(onPressed: _submitRequest, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('提交需求')),
              ),
              const SizedBox(height: 6),
              const Text('本地离线版会将需求保存在本机列表，不会上传服务器。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
            ],
          ),
        ),
        const SizedBox(height: 14),
        starSectionTitle('我的需求记录（${list.length}）'),
        if (list.isEmpty)
          const Text('暂无需求记录', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint))
        else
          ...list.map((r) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: StarCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text('[${r['category']}] ${r['title']}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600))),
                          IconButton(
                            icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Color(0xFFFCA5A5)),
                            onPressed: () => _store.deleteRequest('${r['id']}'),
                          ),
                        ],
                      ),
                      Text('${r['detail']}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                      const SizedBox(height: 4),
                      Text('${r['status']} · ${_fmtTime(r['createdAt'] as int?)}${('${r['contact'] ?? ''}').isNotEmpty ? ' · 联系：${r['contact']}' : ''}', style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                    ],
                  ),
                ),
              )),
      ],
    );
  }

  Widget _feedbackTab() {
    final list = _store.feedback;
    final installed = _store.installedPlugins;
    final options = <String, String>{'': '通用 / 其他'};
    for (final p in installed) {
      options['${p['id']}'] = '${p['name']}（${p['id']}）';
    }
    if (_fbPluginId.isNotEmpty && !options.containsKey(_fbPluginId)) {
      options[_fbPluginId] = widget.preselectedPluginName.isEmpty ? _fbPluginId : '${widget.preselectedPluginName}（$_fbPluginId）';
    }
    if (!options.containsKey(_fbPluginId)) _fbPluginId = '';
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
      children: [
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('💬 提交问题反馈', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                value: _fbPluginId,
                dropdownColor: StarBoxColors.panel,
                isExpanded: true,
                decoration: const InputDecoration(labelText: '关联插件（可选）'),
                items: options.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)))).toList(),
                onChanged: (v) => setState(() => _fbPluginId = v ?? ''),
              ),
              const SizedBox(height: 10),
              TextField(controller: _fbContentCtrl, maxLines: 5, minLines: 4, maxLength: 2000, decoration: const InputDecoration(labelText: '反馈内容 *', hintText: '请描述遇到的问题、复现步骤或改进建议', counterText: '')),
              const SizedBox(height: 8),
              TextField(controller: _fbContactCtrl, decoration: const InputDecoration(labelText: '联系方式（可选）')),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton(onPressed: _submitFeedback, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('提交反馈')),
              ),
              const SizedBox(height: 6),
              const Text('本地离线版会将反馈保存在本机列表，不会上传服务器。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
            ],
          ),
        ),
        const SizedBox(height: 14),
        starSectionTitle('反馈记录（${list.length}）'),
        if (list.isEmpty)
          const Text('暂无反馈记录', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint))
        else
          ...list.map((f) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: StarCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text('${f['pluginName'] ?? ''}${('${f['pluginName'] ?? ''}').isEmpty ? '通用反馈' : ''}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600))),
                          IconButton(
                            icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Color(0xFFFCA5A5)),
                            onPressed: () => _store.deleteFeedback('${f['id']}'),
                          ),
                        ],
                      ),
                      Text('${f['content']}', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
                      const SizedBox(height: 4),
                      Text('${f['status']} · ${_fmtTime(f['createdAt'] as int?)}', style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                    ],
                  ),
                ),
              )),
      ],
    );
  }

  String _fmtTime(int? ts) {
    if (ts == null) return '';
    final d = DateTime.fromMillisecondsSinceEpoch(ts);
    String p(int x) => x.toString().padLeft(2, '0');
    return '${d.year}-${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}';
  }
}

// ================================================================ 设置与诊断

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key});

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  final StoreService _store = StoreService.instance;
  final TextEditingController _serverCtrl = TextEditingController();
  bool _refreshing = false;
  Map<String, dynamic>? _updateInfo;
  List<Map<String, dynamic>> _componentsCache = [];

  @override
  void initState() {
    super.initState();
    _serverCtrl.text = _store.serverBase;
  }

  @override
  void dispose() {
    _serverCtrl.dispose();
    super.dispose();
  }

  Future<void> _saveServer() async {
    final base = _serverCtrl.text.trim();
    if (!base.startsWith('http://') && !base.startsWith('https://')) {
      showSnack(context, '服务器地址需以 http:// 或 https:// 开头');
      return;
    }
    _store.setSettings({'serverBase': base.endsWith('/') ? base.substring(0, base.length - 1) : base});
    if (mounted) showSnack(context, '服务器地址已保存');
  }

  Future<void> _refreshCatalog() async {
    if (_refreshing) return;
    setState(() => _refreshing = true);
    await CatalogService.instance.load();
    if (!mounted) return;
    setState(() => _refreshing = false);
    showSnack(context, '插件目录已刷新：${CatalogService.instance.plugins.length} 个插件（${CatalogService.instance.source}）');
  }

  Future<void> _checkUpdates() async {
    if (_componentsCache.isEmpty) {
      try {
        final res = await http.get(Uri.parse('${_store.serverBase}/components/catalog.json')).timeout(const Duration(seconds: 8));
        if (res.statusCode == 200) {
          final data = jsonDecode(utf8.decode(res.bodyBytes));
          final list = data is List ? data : (data is Map ? data['components'] : null);
          if (list is List) {
            _componentsCache = list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
          }
        }
      } catch (_) {}
    }
    final pluginMaps = CatalogService.instance.plugins
        .map((p) => {'id': p.id, 'name': p.name, 'version': p.version})
        .toList();
    final info = _store.checkUpdates(pluginMaps, _componentsCache);
    setState(() => _updateInfo = info);
    final pu = (info['pluginUpdates'] as List).length;
    final cu = (info['componentUpdates'] as List).length;
    showSnack(context, (pu + cu) > 0 ? '检查完成：发现 $pu 个插件更新、$cu 个组件更新' : '检查完成：当前已是最新本地版本');
  }

  Future<void> _exportDiagnostics() async {
    final text = _store.exportDiagnosticsText();
    final path = await _store.saveExport('starbox-diagnostics-${DateTime.now().millisecondsSinceEpoch}.json', text);
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) showSnack(context, '诊断包已保存并复制到剪贴板：$path');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('设置与诊断')),
      body: AnimatedBuilder(
        animation: _store,
        builder: (context, _) {
          final diag = _store.diagnostics();
          final logs = _store.logs;
          final mode = _store.mode;
          String bytes(dynamic n) {
            final v = (n as num?)?.toDouble() ?? 0;
            if (v < 1024) return '${v.toStringAsFixed(0)} B';
            if (v < 1024 * 1024) return '${(v / 1024).toStringAsFixed(1)} KB';
            return '${(v / 1024 / 1024).toStringAsFixed(2)} MB';
          }

          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 30),
            children: [
              const Text('🖥️ 插件服务器与目录', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('用于下载插件包（.zpk）、组件包与刷新在线目录。在电脑上运行 node apps/web/server.mjs 后，填入电脑局域网地址（安卓模拟器默认 10.0.2.2:8787）。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.65)),
                    const SizedBox(height: 10),
                    TextField(controller: _serverCtrl, keyboardType: TextInputType.url, decoration: const InputDecoration(hintText: 'http://192.168.1.10:8787')),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(child: FilledButton(onPressed: _saveServer, style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('保存地址'))),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: _refreshing ? null : _refreshCatalog,
                            style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border)),
                            child: Text(_refreshing ? '刷新中…' : '刷新插件目录'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text('当前目录：${CatalogService.instance.plugins.length} 个插件 · ${CatalogService.instance.source}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('🧭 启动模式', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('保持器模式显示账号工作台；插件市场模式隐藏账号工作台入口，聚焦插件、组件与工具。所有功能入口仍然保留，可随时切换。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: _modeCard('🗂️ 保持器模式', '显示账号工作台（默认）', mode == 'keeper', () {
                            _store.setSettings({'mode': 'keeper'});
                            showSnack(context, '已切换到保持器模式');
                          }),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _modeCard('🧩 插件市场模式', '聚焦插件与资源', mode == 'plugins', () {
                            _store.setSettings({'mode': 'plugins'});
                            showSnack(context, '已切换到插件市场模式');
                          }),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('📦 数据备份与缓存', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('备份包含全部账号（含 Cookie）、分组、自定义平台与字段模板；清理缓存会清空所有账号保存在本机的 Cookie 副本，但不会删除账号资料。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () => showBackupSheet(context),
                            style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 11)),
                            icon: const Icon(Icons.backup_outlined, size: 17),
                            label: const Text('备份 / 导入恢复'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final ok = await showConfirm(context, '清空 Cookie 缓存', '确定清空所有账号保存在本机的 Cookie 副本吗？账号资料、分组与自定义字段不会被删除。', okText: '清空缓存', danger: true);
                              if (!ok) return;
                              final ids = _store.accounts.map((a) => '${a['id']}').toList();
                              _store.clearAccountCache(ids);
                              if (mounted) showSnack(context, '已清理 ${ids.length} 个账号的 Cookie 缓存');
                            },
                            style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFFCA5A5), side: const BorderSide(color: Color(0x55F87171)), padding: const EdgeInsets.symmetric(vertical: 11)),
                            icon: const Icon(Icons.cleaning_services_outlined, size: 17),
                            label: const Text('清空 Cookie 缓存'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('🔄 检查更新', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('本地离线检查：对比已下载插件/组件记录与本地目录版本，列出可更新版本。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(onPressed: _checkUpdates, style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border)), icon: const Icon(Icons.update_rounded, size: 17), label: const Text('检查更新')),
                    if (_updateInfo != null) ...[
                      const SizedBox(height: 10),
                      Text('当前版本：V${_updateInfo!['currentVersion']}', style: const TextStyle(fontSize: 12.5)),
                      const SizedBox(height: 4),
                      Text(
                        '${((_updateInfo!['pluginUpdates'] as List).isEmpty && (_updateInfo!['componentUpdates'] as List).isEmpty) ? '已是最新本地版本' : '发现 ${(_updateInfo!['pluginUpdates'] as List).length} 个插件更新、${(_updateInfo!['componentUpdates'] as List).length} 个组件更新'}',
                        style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6),
                      ),
                      ...(_updateInfo!['pluginUpdates'] as List).map((u) => Text('插件：${u['name']} ${u['currentVersion']} → ${u['latestVersion']}', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint, height: 1.6))),
                      ...(_updateInfo!['componentUpdates'] as List).map((u) => Text('组件：${u['name']} ${u['installedVersion']} → ${u['latestVersion']}', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint, height: 1.6))),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('🩺 诊断与运维', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              StarCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _diagRow('星匣版本', 'V${diag['version']}'),
                    _diagRow('运行环境', '${diag['environment']}'),
                    _diagRow('账号数量', '${diag['accountCount']} 个（分组 ${diag['groupCount']} 个，自定义平台 ${diag['customPlatformCount']} 个）'),
                    _diagRow('已下载插件', '${diag['installedPluginCount']} 个'),
                    _diagRow('已下载组件', '${diag['downloadedComponentCount']} 个'),
                    _diagRow('本地存储占用', bytes(diag['storageBytes'])),
                    _diagRow('存储键名', '${diag['storageKey']}'),
                    _diagRow('当前模式', mode == 'plugins' ? '插件市场模式' : '保持器模式'),
                    _diagRow('聊天/需求/反馈', '${diag['chatCount']} / ${diag['requestCount']} / ${diag['feedbackCount']}'),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        FilledButton.icon(
                          onPressed: _exportDiagnostics,
                          style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
                          icon: const Icon(Icons.file_download_outlined, size: 17),
                          label: const Text('导出诊断包', style: TextStyle(fontSize: 12.5)),
                        ),
                        OutlinedButton.icon(
                          onPressed: () {
                            if (logs.isEmpty) {
                              showSnack(context, '暂无日志');
                              return;
                            }
                            showDialog<void>(
                              context: context,
                              builder: (ctx) => AlertDialog(
                                backgroundColor: StarBoxColors.panel,
                                title: const Text('最近日志'),
                                content: SizedBox(
                                  width: 320,
                                  height: 360,
                                  child: SingleChildScrollView(
                                    child: SelectableText(
                                      logs.reversed.take(200).toList().reversed.join('\n'),
                                      style: const TextStyle(fontSize: 11.5, fontFamily: 'monospace', color: StarBoxColors.muted, height: 1.5),
                                    ),
                                  ),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () async {
                                      await copyText(context, logs.join('\n'), '已复制日志');
                                      if (ctx.mounted) Navigator.pop(ctx);
                                    },
                                    child: const Text('复制日志'),
                                  ),
                                  FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('关闭')),
                                ],
                              ),
                            );
                          },
                          style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
                          icon: const Icon(Icons.article_outlined, size: 17),
                          label: Text('查看日志（${logs.length}）', style: const TextStyle(fontSize: 12.5)),
                        ),
                        OutlinedButton(
                          onPressed: () async {
                            final ok = await showConfirm(context, '清空日志', '确定清空本机运行日志吗？', okText: '清空', danger: true);
                            if (ok) _store.clearLogs();
                          },
                          style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.muted, side: const BorderSide(color: StarBoxColors.border), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10)),
                          child: const Text('清空日志', style: TextStyle(fontSize: 12.5)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    const Text('安卓端无法直接运行电脑端插件/组件，日志与诊断信息保存在本机应用数据中，可导出为脱敏 JSON 用于问题排查。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.6)),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              const Text('ℹ️ 关于星匣工具箱', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              const StarCard(
                padding: EdgeInsets.all(15),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('星匣工具箱（StarBox）· 安卓端 V1.0.0', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                    SizedBox(height: 6),
                    Text(
                      '电脑端、网页端、安卓端共享同一套功能矩阵与本地核心库：首页概览、账号工作台、插件中心、组件中心、应用中心、下载中心、本地工具、个人中心、社区聊天室、公告与需求、设置与诊断。所有账号 Cookie、本地账户密码哈希与备份只保存在本机，请妥善保管并定期导出备份。',
                      style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.7),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _modeCard(String title, String desc, bool active, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: active ? const Color(0x2E7C6CFF) : StarBoxColors.panel,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: active ? const Color(0x807C6CFF) : StarBoxColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
            const SizedBox(height: 3),
            Text(desc, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted, height: 1.4)),
          ],
        ),
      ),
    );
  }

  Widget _diagRow(String key, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 96, child: Text(key, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.faint))),
          Expanded(child: Text(value, style: const TextStyle(fontSize: 12.5, height: 1.5))),
        ],
      ),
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
