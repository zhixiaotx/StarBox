import 'package:flutter/material.dart';

import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/settings_service.dart';
import '../theme.dart';

class MinePage extends StatefulWidget {
  const MinePage({super.key});

  @override
  State<MinePage> createState() => _MinePageState();
}

class _MinePageState extends State<MinePage> {
  final TextEditingController _serverController = TextEditingController();
  bool _loaded = false;
  bool _refreshing = false;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final base = await SettingsService.instance.getServerBase();
    if (!mounted) return;
    _serverController.text = base;
    _loaded = true;
    await DownloadService.instance.ensureHistory();
    setState(() {});
  }

  @override
  void dispose() {
    _serverController.dispose();
    super.dispose();
  }

  Future<void> _saveServer() async {
    await SettingsService.instance.setServerBase(_serverController.text);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('服务器地址已保存')));
  }

  Future<void> _refreshCatalog() async {
    if (_refreshing) return;
    setState(() => _refreshing = true);
    await CatalogService.instance.load();
    if (!mounted) return;
    setState(() => _refreshing = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('目录已更新：${CatalogService.instance.plugins.length} 个插件（${CatalogService.instance.source}）')));
  }

  @override
  Widget build(BuildContext context) {
    final catalog = CatalogService.instance;
    final downloads = DownloadService.instance;
    return AnimatedBuilder(
      animation: downloads,
      builder: (context, _) {
        final history = downloads.history;
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            const Text('插件服务器', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            StarCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '用于下载插件包（.zpk）与刷新在线目录。在电脑上运行 node apps/web/server.mjs 后，填入电脑的局域网地址（安卓模拟器默认 10.0.2.2）。',
                    style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.65),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _serverController,
                    keyboardType: TextInputType.url,
                    enabled: _loaded,
                    decoration: const InputDecoration(hintText: 'http://192.168.1.10:8787'),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: _saveServer,
                          style: FilledButton.styleFrom(
                            backgroundColor: StarBoxColors.accent,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          child: const Text('保存地址'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _refreshing ? null : _refreshCatalog,
                          style: OutlinedButton.styleFrom(
                            foregroundColor: StarBoxColors.text,
                            side: const BorderSide(color: StarBoxColors.border),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                          ),
                          child: Text(_refreshing ? '刷新中…' : '刷新插件目录'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    '当前目录：${catalog.plugins.length} 个插件 · ${catalog.source}',
                    style: const TextStyle(fontSize: 12, color: StarBoxColors.faint),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),

            Row(
              children: [
                const Expanded(child: Text('下载记录', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
                if (history.isNotEmpty)
                  TextButton(
                    onPressed: () async {
                      await downloads.clearHistory();
                      if (mounted) setState(() {});
                    },
                    child: const Text('清空记录', style: TextStyle(color: StarBoxColors.faint, fontSize: 12.5)),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            if (downloads.all.isEmpty && history.isEmpty)
              const StarCard(
                padding: EdgeInsets.all(20),
                child: Column(
                  children: [
                    Icon(Icons.download_done_rounded, size: 34, color: StarBoxColors.faint),
                    SizedBox(height: 8),
                    Text('还没有下载过插件包', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                    SizedBox(height: 4),
                    Text('在「插件市场」打开任意插件，点击下载即可', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
                  ],
                ),
              )
            else ...[
              ...downloads.all.map((t) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: StarCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text('${t.name} v${t.version}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                              ),
                              if (t.active)
                                TextButton(
                                  onPressed: () => downloads.cancel(t.pluginId),
                                  child: const Text('取消', style: TextStyle(color: Color(0xFFFCA5A5), fontSize: 12.5)),
                                )
                              else
                                Text(
                                  t.status == 'completed' ? '已完成' : '失败',
                                  style: TextStyle(fontSize: 12, color: t.status == 'completed' ? const Color(0xFF6EE7B7) : const Color(0xFFFCA5A5)),
                                ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(99),
                            child: LinearProgressIndicator(
                              value: t.status == 'completed' ? 1 : (t.total > 0 ? t.percent : 0),
                              minHeight: 5,
                              backgroundColor: const Color(0x14FFFFFF),
                              valueColor: AlwaysStoppedAnimation(t.status == 'error' ? const Color(0xFFF87171) : const Color(0xFF7C6CFF)),
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            t.status == 'completed'
                                ? t.savePath
                                : (t.error.isNotEmpty ? t.error : '下载中 ${(t.percent * 100).toStringAsFixed(0)}%'),
                            style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5),
                          ),
                        ],
                      ),
                    ),
                  )),
              if (history.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('历史记录：${history.length} 个插件包', style: const TextStyle(fontSize: 12, color: StarBoxColors.faint)),
                ),
            ],
            const SizedBox(height: 20),

            const Text('关于', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            const StarCard(
              padding: EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('星匣工具箱 · 安卓端', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                  SizedBox(height: 4),
                  Text('版本 1.0.0 · Flutter', style: TextStyle(fontSize: 12, color: StarBoxColors.faint)),
                  SizedBox(height: 10),
                  Text(
                    '星匣工具箱（StarBox）包含电脑端、网页端、安卓端三个客户端。安卓端提供插件市场浏览、插件包下载、离线本地工具与插件服务器配置；插件运行在电脑端宿主中。',
                    style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.7),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}
