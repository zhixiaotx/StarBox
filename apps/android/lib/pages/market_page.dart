import 'dart:io';

import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/plugin_runtime_service.dart';
import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/plugin_card.dart';
import '../widgets/plugin_icon.dart';
import '../widgets/ui_kit.dart';
import 'extra_pages.dart';
import 'plugin_runner_page.dart';

/// 打开内置安卓 Web 插件：从 APK assets 解压安装并进入运行页，无需联网下载。
Future<void> openBundledAndroidPlugin(BuildContext context, PluginModel plugin) async {
  final store = StoreService.instance;
  for (final rec in store.installedPlugins) {
    if ('${rec['id']}' == plugin.id &&
        '${rec['installDir'] ?? ''}'.isNotEmpty &&
        await Directory('${rec['installDir']}').exists()) {
      if (!context.mounted) return;
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => PluginRunnerPage(
            pluginId: plugin.id,
            name: plugin.name,
            installDir: '${rec['installDir']}',
            entry: '${rec['entry'] ?? ''}',
            manifest: rec['manifest'] is Map
                ? Map<String, dynamic>.from(rec['manifest'] as Map)
                : <String, dynamic>{'runtime': 'android-web'},
          ),
        ),
      );
      return;
    }
  }
  try {
    final result = await PluginRuntimeService.instance.installFromAsset(
      id: plugin.id,
      version: plugin.version,
      assetPath: 'assets/${plugin.packagePath}',
      sha256: plugin.sha256,
    );
    final manifest = Map<String, dynamic>.from(result.manifest);
    manifest.putIfAbsent('runtime', () => 'android-web');
    store.markPluginInstalled(plugin.id, <String, dynamic>{
      'name': plugin.name,
      'version': plugin.version,
      'author': plugin.author,
      'categoryName': plugin.categoryName,
      'icon': plugin.icon,
      'size': plugin.size,
      'package': plugin.packagePath,
      'filePath': '',
      'sha256': plugin.sha256,
      'installDir': result.installDir,
      'entry': result.entry,
      'runnable': result.runnable,
      'manifest': manifest,
    });
    if (!context.mounted) return;
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PluginRunnerPage(
          pluginId: plugin.id,
          name: plugin.name,
          installDir: result.installDir,
          entry: result.entry,
          manifest: manifest,
        ),
      ),
    );
  } catch (e) {
    if (context.mounted) showSnack(context, '启动内置插件失败：$e');
  }
}

/// 打开已安装插件：必要时把已下载的 .zpk 解压安装，再进入安卓插件运行页。
Future<void> openInstalledPlugin(BuildContext context, Map<String, dynamic> rec, PluginModel? plugin) async {
  final store = StoreService.instance;
  final id = '${rec['id'] ?? ''}';
  final name = '${rec['name'] ?? plugin?.name ?? id}';
  final version = '${rec['version'] ?? plugin?.version ?? ''}';
  final filePath = '${rec['filePath'] ?? ''}';
  var installDir = '${rec['installDir'] ?? ''}';
  var entry = '${rec['entry'] ?? ''}';
  var manifest = rec['manifest'] is Map
      ? Map<String, dynamic>.from(rec['manifest'] as Map)
      : <String, dynamic>{};
  if (installDir.isEmpty || entry.isEmpty || !await Directory(installDir).exists()) {
    if (filePath.isEmpty || !await File(filePath).exists()) {
      if (context.mounted) showSnack(context, '插件文件不存在，请重新下载安装');
      return;
    }
    try {
      final result = await PluginRuntimeService.instance.installFromZpK(
        id: id,
        version: version,
        zpkPath: filePath,
        meta: <String, dynamic>{'sha256': '${rec['sha256'] ?? ''}'},
      );
      installDir = result.installDir;
      entry = result.entry;
      manifest = result.manifest;
      store.markPluginInstalled(id, <String, dynamic>{
        ...rec,
        'name': name,
        'version': version,
        'filePath': filePath,
        'installDir': result.installDir,
        'entry': result.entry,
        'runnable': result.runnable,
        'manifest': result.manifest,
      });
    } catch (e) {
      if (context.mounted) showSnack(context, '安装插件失败：$e');
      return;
    }
  }
  if (entry.isEmpty) {
    if (context.mounted) showSnack(context, '该插件未包含可在安卓端展示的界面文件');
    return;
  }
  if (!context.mounted) return;
  await Navigator.push(
    context,
    MaterialPageRoute(
      builder: (_) => PluginRunnerPage(
        pluginId: id,
        name: name,
        installDir: installDir,
        entry: entry,
        manifest: manifest,
      ),
    ),
  );
}

class MarketPage extends StatefulWidget {
  const MarketPage({super.key});

  @override
  State<MarketPage> createState() => _MarketPageState();
}

class _MarketPageState extends State<MarketPage> {
  final TextEditingController _searchController = TextEditingController();
  final StoreService _store = StoreService.instance;
  String _query = '';
  String _category = 'all';
  bool _installedTab = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<PluginModel> _filtered(List<PluginModel> source) {
    final q = _query.trim().toLowerCase();
    return source.where((p) {
      if (_category != 'all' && p.category != _category) return false;
      if (q.isEmpty) return true;
      final hay = '${p.name} ${p.id} ${p.description} ${p.author} ${p.tags.join(' ')}'.toLowerCase();
      return q.split(RegExp(r'\s+')).every(hay.contains);
    }).toList();
  }

  PluginModel? _findPlugin(List<PluginModel> source, String id) {
    for (final p in source) {
      if (p.id == id) return p;
    }
    return null;
  }

  String _fmtTime(int? ts) {
    if (ts == null || ts <= 0) return '—';
    final d = DateTime.fromMillisecondsSinceEpoch(ts);
    String p(int x) => x.toString().padLeft(2, '0');
    return '${d.year}-${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}';
  }

  @override
  Widget build(BuildContext context) {
    final catalog = CatalogService.instance;
    final downloads = DownloadService.instance;
    return AnimatedBuilder(
      animation: Listenable.merge([catalog, _store, downloads]),
      builder: (context, _) {
        final list = _filtered(catalog.plugins);
        final cats = [{'id': 'all', 'name': '全部', 'count': catalog.plugins.length}, ...catalog.categories.map((c) => {'id': c.id, 'name': c.name, 'count': c.count})];
        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
              child: Row(
                children: [
                  Expanded(
                    child: _tabButton('🧩 插件市场', '${catalog.plugins.length}', !_installedTab, () => setState(() => _installedTab = false)),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _tabButton('📦 已安装', '${_store.installedPlugins.length}', _installedTab, () => setState(() => _installedTab = true)),
                  ),
                ],
              ),
            ),
            if (_installedTab)
              Expanded(child: _buildInstalled(catalog.plugins))
            else ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                child: TextField(
                  controller: _searchController,
                  onChanged: (v) => setState(() => _query = v),
                  decoration: InputDecoration(
                    hintText: '搜索插件名称、描述或 ID…',
                    prefixIcon: const Icon(Icons.search, size: 20, color: StarBoxColors.faint),
                    suffixIcon: _query.isEmpty
                        ? null
                        : IconButton(
                            icon: const Icon(Icons.close, size: 18, color: StarBoxColors.faint),
                            onPressed: () {
                              _searchController.clear();
                              setState(() => _query = '');
                            },
                          ),
                  ),
                ),
              ),
              SizedBox(
                height: 40,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: cats.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 8),
                  itemBuilder: (context, index) {
                    final c = cats[index];
                    final active = _category == c['id'];
                    return ChoiceChip(
                      label: Text('${c['name']} ${c['count']}'),
                      selected: active,
                      onSelected: (_) => setState(() => _category = c['id'] as String),
                      showCheckmark: false,
                      selectedColor: const Color(0x337C6CFF),
                      backgroundColor: StarBoxColors.panel,
                      side: BorderSide(color: active ? const Color(0x807C6CFF) : StarBoxColors.border),
                      labelStyle: TextStyle(
                        fontSize: 12.5,
                        color: active ? const Color(0xFFDDD8FF) : StarBoxColors.muted,
                        fontWeight: active ? FontWeight.w600 : FontWeight.w400,
                      ),
                    );
                  },
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '共 ${list.length} 个插件 · 目录来源：${catalog.source}',
                        style: const TextStyle(fontSize: 12, color: StarBoxColors.faint),
                      ),
                    ),
                    if (catalog.loading) const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                  ],
                ),
              ),
              Expanded(
                child: RefreshIndicator(
                  color: StarBoxColors.accent,
                  backgroundColor: StarBoxColors.panel,
                  onRefresh: () => catalog.load(),
                  child: list.isEmpty
                      ? ListView(
                          children: const [
                            SizedBox(height: 100),
                            Icon(Icons.search_off, size: 48, color: StarBoxColors.faint),
                            SizedBox(height: 12),
                            Center(child: Text('没有找到匹配的插件', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600))),
                            SizedBox(height: 4),
                            Center(child: Text('换个关键词或分类试试', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted))),
                          ],
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                          itemCount: list.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (context, index) {
                            final plugin = list[index];
                            return PluginCard(
                              plugin: plugin,
                              onTap: () => showPluginDetail(context, plugin),
                            );
                          },
                        ),
                ),
              ),
            ],
          ],
        );
      },
    );
  }

  Widget _tabButton(String label, String count, bool active, VoidCallback onTap) {
    return InkWell(
      borderRadius: BorderRadius.circular(11),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
        decoration: BoxDecoration(
          color: active ? const Color(0x2E7C6CFF) : StarBoxColors.panel,
          borderRadius: BorderRadius.circular(11),
          border: Border.all(color: active ? const Color(0x807C6CFF) : StarBoxColors.border),
        ),
        child: Center(
          child: Text('$label $count', style: TextStyle(fontSize: 13, fontWeight: active ? FontWeight.w700 : FontWeight.w500, color: active ? const Color(0xFFDDD8FF) : StarBoxColors.muted)),
        ),
      ),
    );
  }

  Widget _buildInstalled(List<PluginModel> catalogPlugins) {
    final records = _store.installedPlugins;
    if (records.isEmpty) {
      return ListView(
        children: [
          const SizedBox(height: 50),
          starEmpty('还没有下载任何插件', '在插件市场打开插件详情下载 .zpk 插件包，下载完成后会记录在这里，可随时重新下载或卸载记录', icon: Icons.extension_outlined),
          Center(
            child: FilledButton(onPressed: () => setState(() => _installedTab = false), style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent), child: const Text('去插件市场')),
          ),
        ],
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 26),
      itemCount: records.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, index) {
        final rec = records[index];
        final id = '${rec['id']}';
        final plugin = _findPlugin(catalogPlugins, id);
        final name = '${rec['name'] ?? plugin?.name ?? id}';
        final version = '${rec['version'] ?? ''}';
        final installedAt = (rec['installedAt'] as num?)?.toInt();
        final installedDir = '${rec['installDir'] ?? ''}';
        final ready = installedDir.isNotEmpty && '${rec['entry'] ?? ''}'.isNotEmpty;
        return StarCard(
          padding: const EdgeInsets.all(13),
          onTap: () => openInstalledPlugin(context, rec, plugin),
          child: Row(
            children: [
              if (plugin != null)
                PluginIcon(plugin: plugin, size: 44)
              else
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: const Color(0x337C6CFF), borderRadius: BorderRadius.circular(12)),
                  alignment: Alignment.center,
                  child: Text(name.trim().isEmpty ? '★' : name.trim().substring(0, 1), style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFCFD6FF))),
                ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700))),
                        const SizedBox(width: 6),
                        starPill(ready ? '已安装' : '已下载', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text('v$version · ${id}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                    Text(ready ? '点击打开插件界面' : '点击解压并打开插件', style: const TextStyle(fontSize: 11, color: Color(0xFFC4BCFF))),
                  ],
                ),
              ),
              PopupMenuButton<String>(
                icon: const Icon(Icons.more_vert_rounded, color: StarBoxColors.muted, size: 20),
                color: StarBoxColors.panel,
                onSelected: (v) async {
                  if (v == 'open') {
                    await openInstalledPlugin(context, rec, plugin);
                  } else if (v == 'redownload') {
                    if (plugin != null) {
                      DownloadService.instance.start(plugin, _store.serverBase);
                      showSnack(context, '已开始重新下载：${plugin.name}');
                    } else {
                      showSnack(context, '插件不在当前目录中，无法重新下载');
                    }
                  } else if (v == 'remove') {
                    final ok = await showConfirm(context, '卸载插件', '确定卸载插件「$name」吗？将删除已解压的插件文件与安装记录。', okText: '卸载', danger: true);
                    if (!ok) return;
                    await PluginRuntimeService.instance.removeInstallDir('${rec['installDir'] ?? ''}');
                    _store.uninstallPlugin(id);
                    if (context.mounted) showSnack(context, '已卸载插件');
                  }
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'open', child: Text('打开运行')),
                  PopupMenuItem(value: 'redownload', child: Text('重新下载安装')),
                  PopupMenuItem(value: 'remove', child: Text('卸载插件')),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

Future<void> showPluginDetail(BuildContext context, PluginModel plugin) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: StarBoxColors.panel,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
    builder: (context) => _PluginDetailSheet(plugin: plugin),
  );
}

class _PluginDetailSheet extends StatefulWidget {
  final PluginModel plugin;

  const _PluginDetailSheet({required this.plugin});

  @override
  State<_PluginDetailSheet> createState() => _PluginDetailSheetState();
}

class _PluginDetailSheetState extends State<_PluginDetailSheet> {
  final StoreService _store = StoreService.instance;

  Map<String, dynamic>? _installedRecord(String id) {
    for (final rec in _store.installedPlugins) {
      if ('${rec['id']}' == id) return rec;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final plugin = widget.plugin;
    final downloads = DownloadService.instance;
    return SafeArea(
      child: AnimatedBuilder(
        animation: Listenable.merge([downloads, _store]),
        builder: (context, _) {
          final task = downloads.tasks[plugin.id];
          final record = _installedRecord(plugin.id);
          final installed = record != null;
          final ready = record != null && '${record['installDir'] ?? ''}'.isNotEmpty && '${record['entry'] ?? ''}'.isNotEmpty;
          final serverBase = _store.serverBase;
          return SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20, 14, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)),
                  ),
                ),
                const SizedBox(height: 18),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    PluginIcon(plugin: plugin, size: 62),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(plugin.name, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, height: 1.35)),
                          const SizedBox(height: 2),
                          Text('v${plugin.version} · ${plugin.author} · ${plugin.id}', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint, height: 1.5)),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              starPill(plugin.categoryName),
                              if (plugin.featured) starPill('精选', color: const Color(0xFFFCD34D), bg: const Color(0x1AFBBF24)),
                              if (plugin.isAndroidWeb)
                                starPill('安卓内置', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399))
                              else
                                starPill(plugin.standalone ? '独立窗口插件' : '网页增强插件', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                              if (installed) starPill(ready ? '已安装' : '已下载', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Text(
                  plugin.description.isEmpty ? '暂无描述' : plugin.description,
                  style: const TextStyle(fontSize: 13.5, color: Color(0xFFC3C9DD), height: 1.75),
                ),
                const SizedBox(height: 16),
                _infoRow('插件 ID', plugin.id),
                _infoRow('版本', plugin.version),
                _infoRow('分类', plugin.categoryName),
                _infoRow('大小', plugin.sizeText),
                _infoRow('插件包', plugin.packageName),
                _infoRow('权限', plugin.permissions.isEmpty ? '无特殊权限' : plugin.permissions.join('、')),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(12), border: Border.all(color: StarBoxColors.border)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(plugin.isAndroidWeb ? '运行说明' : '下载说明', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      Text(
                        plugin.isAndroidWeb
                            ? '该插件为安卓内置 Web 插件，随 APK 内置且无需联网下载；点击「打开运行」会在本地解压并加载界面，启用星匣原生桥接（网络请求、本地存储、下载、剪贴板等），可离线使用。'
                            : '下载的 .zpk 插件包会保存到应用文档目录的「星匣工具箱/zpk」，校验 sha256 后自动解压安装到「星匣工具箱/plugins」并可在安卓端打开运行界面。依赖电脑端 Node/Electron 主进程或 Windows 本地组件（FFmpeg / yt-dlp 等）的功能在安卓端暂不可用。',
                        style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
                      ),
                      if (!plugin.isAndroidWeb) ...[
                        const SizedBox(height: 6),
                        Text('当前插件服务器：$serverBase', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                if (plugin.isAndroidWeb) ...[
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => openBundledAndroidPlugin(context, plugin),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF22C55E),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.play_arrow_rounded, size: 20),
                      label: const Text('打开运行（安卓内置插件）', style: TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                  const SizedBox(height: 10),
                ] else if (installed) ...[
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => openInstalledPlugin(context, record!, plugin),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF22C55E),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.play_arrow_rounded, size: 20),
                      label: Text(ready ? '打开运行插件' : '解压并打开插件', style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                  const SizedBox(height: 10),
                ],
                if (!plugin.isAndroidWeb) ...[
                if (task != null && task.unfinished) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(
                      value: task.total > 0 ? task.percent : null,
                      minHeight: 7,
                      backgroundColor: const Color(0x14FFFFFF),
                      valueColor: const AlwaysStoppedAnimation(Color(0xFF7C6CFF)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          task.status == 'paused'
                              ? '已暂停 · ${task.sizeText}'
                              : (task.total > 0
                                  ? '下载中 ${(task.percent * 100).toStringAsFixed(0)}% · ${task.sizeText}'
                                  : '正在连接服务器… ${task.sizeText}'),
                          style: const TextStyle(fontSize: 12, color: StarBoxColors.muted),
                        ),
                      ),
                      if (task.status == 'paused')
                        TextButton(onPressed: () => downloads.resume(task.id), child: const Text('继续'))
                      else
                        TextButton(onPressed: () => downloads.pause(task.id), child: const Text('暂停')),
                      TextButton(
                        onPressed: () => downloads.cancel(task.id),
                        child: const Text('取消', style: TextStyle(color: Color(0xFFFCA5A5))),
                      ),
                    ],
                  ),
                ] else if (task != null && task.status == 'completed') ...[
                  Row(
                    children: [
                      const Icon(Icons.check_circle, color: Color(0xFF34D399), size: 18),
                      const SizedBox(width: 6),
                      Expanded(child: Text(installed ? '插件已安装完成，可打开运行' : '插件包已下载完成', style: const TextStyle(fontSize: 13, color: Color(0xFFA7F3D0)))),
                      TextButton(
                        onPressed: () => downloads.start(plugin, _store.serverBase),
                        child: const Text('重新下载', style: TextStyle(fontSize: 12.5)),
                      ),
                    ],
                  ),
                  if (task.savePath.isNotEmpty) Text(task.savePath, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                ] else ...[
                  if (task != null && task.status == 'error' && task.error.isNotEmpty) ...[
                    Text('下载失败：${task.error}', style: const TextStyle(fontSize: 12.5, color: Color(0xFFFCA5A5), height: 1.5)),
                    const SizedBox(height: 6),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton(onPressed: () => downloads.retry(task.id), child: const Text('重试')),
                    ),
                    const SizedBox(height: 6),
                  ],
                  if (task != null && task.status == 'cancelled' && task.error.isNotEmpty) ...[
                    Text(task.error, style: const TextStyle(fontSize: 12.5, color: Color(0xFFFCD34D), height: 1.5)),
                    const SizedBox(height: 6),
                  ],
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => downloads.start(plugin, _store.serverBase),
                      style: FilledButton.styleFrom(
                        backgroundColor: StarBoxColors.accent,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.download_rounded, size: 19),
                      label: Text(installed ? '重新下载插件包（${plugin.sizeText}）' : '下载插件包（${plugin.sizeText}）', style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
                ],
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          final navigator = Navigator.of(context);
                          navigator.pop();
                          navigator.push(
                            MaterialPageRoute(
                              builder: (_) => NoticesPage(initialTab: 2, preselectedPluginId: plugin.id, preselectedPluginName: plugin.name),
                            ),
                          );
                        },
                        style: OutlinedButton.styleFrom(
                          foregroundColor: StarBoxColors.text,
                          side: const BorderSide(color: StarBoxColors.border),
                          padding: const EdgeInsets.symmetric(vertical: 11),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        icon: const Icon(Icons.feedback_outlined, size: 17),
                        label: const Text('反馈问题', style: TextStyle(fontSize: 13)),
                      ),
                    ),
                    if (installed) ...[
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final ok = await showConfirm(context, '卸载插件', '确定卸载插件「${plugin.name}」吗？将删除已解压的插件文件与安装记录。', okText: '卸载', danger: true);
                            if (!ok) return;
                            await PluginRuntimeService.instance.removeInstallDir('${record?['installDir'] ?? ''}');
                            _store.uninstallPlugin(plugin.id);
                            if (context.mounted) showSnack(context, '已卸载插件');
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFFFCA5A5),
                            side: const BorderSide(color: Color(0x55F87171)),
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          icon: const Icon(Icons.delete_outline_rounded, size: 17),
                          label: const Text('卸载插件', style: TextStyle(fontSize: 13)),
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _infoRow(String key, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 72, child: Text(key, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.faint))),
          Expanded(child: Text(value, style: const TextStyle(fontSize: 12.5, height: 1.5))),
        ],
      ),
    );
  }
}
