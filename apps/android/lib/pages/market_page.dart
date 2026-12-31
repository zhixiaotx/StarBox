import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../services/catalog_service.dart';
import '../services/settings_service.dart';
import '../theme.dart';
import '../widgets/plugin_card.dart';
import '../widgets/plugin_icon.dart';
import '../services/download_service.dart';

class MarketPage extends StatefulWidget {
  const MarketPage({super.key});

  @override
  State<MarketPage> createState() => _MarketPageState();
}

class _MarketPageState extends State<MarketPage> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  String _category = 'all';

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

  @override
  Widget build(BuildContext context) {
    final catalog = CatalogService.instance;
    return AnimatedBuilder(
      animation: catalog,
      builder: (context, _) {
        final list = _filtered(catalog.plugins);
        final cats = [{'id': 'all', 'name': '全部', 'count': catalog.plugins.length}, ...catalog.categories.map((c) => {'id': c.id, 'name': c.name, 'count': c.count})];
        return Column(
          children: [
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
                  if (catalog.loading)
                    const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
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
  String _serverBase = '';

  @override
  void initState() {
    super.initState();
    _loadServer();
  }

  Future<void> _loadServer() async {
    final base = await SettingsService.instance.getServerBase();
    if (mounted) setState(() => _serverBase = base);
  }

  @override
  Widget build(BuildContext context) {
    final plugin = widget.plugin;
    final downloads = DownloadService.instance;
    return SafeArea(
      child: AnimatedBuilder(
        animation: downloads,
        builder: (context, _) {
          final task = downloads.tasks[plugin.id];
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
                              _pill(plugin.categoryName),
                              if (plugin.featured) _pill('精选', color: const Color(0xFFFCD34D), bg: const Color(0x1AFBBF24)),
                              _pill(plugin.standalone ? '独立窗口插件' : '网页增强插件', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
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
                      const Text('下载说明', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      Text(
                        '下载的 .zpk 插件包会保存到应用文档目录的「星匣工具箱/zpk」文件夹。在电脑端星匣工具箱「插件中心 → 从文件安装」选择它即可使用；也可以在电脑端插件中心直接一键安装。',
                        style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
                      ),
                      if (_serverBase.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text('当前插件服务器：$_serverBase', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                if (task != null && task.active) ...[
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
                          task.total > 0
                              ? '下载中 ${(task.percent * 100).toStringAsFixed(0)}% · ${(task.received / 1024 / 1024).toStringAsFixed(2)} MB / ${(task.total / 1024 / 1024).toStringAsFixed(2)} MB'
                              : '正在连接服务器…',
                          style: const TextStyle(fontSize: 12, color: StarBoxColors.muted),
                        ),
                      ),
                      TextButton(
                        onPressed: () => downloads.cancel(plugin.id),
                        child: const Text('取消', style: TextStyle(color: Color(0xFFFCA5A5))),
                      ),
                    ],
                  ),
                ] else if (task != null && task.status == 'completed') ...[
                  Row(
                    children: [
                      const Icon(Icons.check_circle, color: Color(0xFF34D399), size: 18),
                      const SizedBox(width: 6),
                      const Expanded(child: Text('插件包已下载完成', style: TextStyle(fontSize: 13, color: Color(0xFFA7F3D0)))),
                      TextButton(
                        onPressed: () => downloads.start(plugin, _serverBase),
                        child: const Text('重新下载', style: TextStyle(fontSize: 12.5)),
                      ),
                    ],
                  ),
                  if (task.savePath.isNotEmpty)
                    Text(task.savePath, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                ] else ...[
                  if (task != null && task.status == 'error' && task.error.isNotEmpty) ...[
                    Text('下载失败：${task.error}', style: const TextStyle(fontSize: 12.5, color: Color(0xFFFCA5A5), height: 1.5)),
                    const SizedBox(height: 8),
                  ],
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => downloads.start(plugin, _serverBase),
                      style: FilledButton.styleFrom(
                        backgroundColor: StarBoxColors.accent,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      icon: const Icon(Icons.download_rounded, size: 19),
                      label: Text('下载插件包（${plugin.sizeText}）', style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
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

  Widget _pill(String text, {Color color = StarBoxColors.muted, Color bg = const Color(0x0FFFFFFF)}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(text, style: TextStyle(fontSize: 11, color: color)),
    );
  }
}
