import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/plugin_card.dart';
import '../widgets/plugin_icon.dart';
import '../widgets/ui_kit.dart';
import 'extra_pages.dart';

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
        return StarCard(
          padding: const EdgeInsets.all(13),
          onTap: () {
            if (plugin != null) {
              showPluginDetail(context, plugin);
            } else {
              showSnack(context, '该插件不在当前目录中：$name v$version');
            }
          },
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
                        starPill('已下载', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text('v$version · ${id}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                    Text('下载于 ${_fmtTime(installedAt)}', style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                  ],
                ),
              ),
              PopupMenuButton<String>(
                icon: const Icon(Icons.more_vert_rounded, color: StarBoxColors.muted, size: 20),
                color: StarBoxColors.panel,
                onSelected: (v) async {
                  if (v == 'redownload') {
                    if (plugin != null) {
                      DownloadService.instance.start(plugin, _store.serverBase);
                      showSnack(context, '已开始重新下载：${plugin.name}');
                    } else {
                      showSnack(context, '插件不在当前目录中，无法重新下载');
                    }
                  } else if (v == 'remove') {
                    final ok = await showConfirm(context, '卸载记录', '确定从已安装列表中移除插件「$name」吗？（不会删除应用文档目录中已下载的 .zpk 文件）', okText: '移除', danger: true);
                    if (!ok) return;
                    _store.uninstallPlugin(id);
                    if (context.mounted) showSnack(context, '已移除插件下载记录');
                  }
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'redownload', child: Text('重新下载插件包')),
                  PopupMenuItem(value: 'remove', child: Text('卸载记录')),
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

  @override
  Widget build(BuildContext context) {
    final plugin = widget.plugin;
    final downloads = DownloadService.instance;
    return SafeArea(
      child: AnimatedBuilder(
        animation: Listenable.merge([downloads, _store]),
        builder: (context, _) {
          final task = downloads.tasks[plugin.id];
          final installed = _store.isPluginInstalled(plugin.id);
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
                              starPill(plugin.standalone ? '独立窗口插件' : '网页增强插件', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                              if (installed) starPill('已下载', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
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
                      const Text(
                        '下载的 .zpk 插件包会保存到应用文档目录的「星匣工具箱/zpk」文件夹，下载完成后自动记录到「已安装」。插件运行宿主为电脑端（Windows），可在电脑端插件中心「从文件安装」选择该 .zpk 文件使用。',
                        style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
                      ),
                      const SizedBox(height: 6),
                      Text('当前插件服务器：$serverBase', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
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
                      const Expanded(child: Text('插件包已下载完成并记录到已安装', style: TextStyle(fontSize: 13, color: Color(0xFFA7F3D0)))),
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
                            final ok = await showConfirm(context, '卸载记录', '确定从已安装列表移除插件「${plugin.name}」吗？（不会删除已下载的 .zpk 文件）', okText: '移除', danger: true);
                            if (!ok) return;
                            _store.uninstallPlugin(plugin.id);
                            if (context.mounted) showSnack(context, '已移除插件下载记录');
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFFFCA5A5),
                            side: const BorderSide(color: Color(0x55F87171)),
                            padding: const EdgeInsets.symmetric(vertical: 11),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          icon: const Icon(Icons.delete_outline_rounded, size: 17),
                          label: const Text('卸载记录', style: TextStyle(fontSize: 13)),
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
