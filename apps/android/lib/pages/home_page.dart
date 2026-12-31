import 'package:flutter/material.dart';

import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../theme.dart';
import '../widgets/plugin_icon.dart';

class HomePage extends StatelessWidget {
  final ValueChanged<int> onNavigate;

  const HomePage({super.key, required this.onNavigate});

  @override
  Widget build(BuildContext context) {
    final catalog = CatalogService.instance;
    final downloads = DownloadService.instance;
    return AnimatedBuilder(
      animation: Listenable.merge([catalog, downloads]),
      builder: (context, _) {
        final featured = catalog.featured();
        final downloadedCount = downloads.history.length;
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            // 品牌头部
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(22),
                gradient: const LinearGradient(
                  colors: [Color(0xFF1A1638), Color(0xFF141A33), Color(0xFF0F1C2B)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                border: Border.all(color: const Color(0x387C6CFF)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Image.asset('assets/brand.png', width: 42, height: 42),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('星匣工具箱', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: 0.5)),
                            SizedBox(height: 2),
                            Text('StarBox · 安卓端', style: TextStyle(fontSize: 11.5, color: Color(0xFF8D95AD), letterSpacing: 0.6)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    '把好用的工具，收进同一个星匣',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, height: 1.4),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    '浏览插件市场、下载星匣插件包（.zpk），在电脑端一键安装；离线本地工具随时可用。',
                    style: TextStyle(fontSize: 13, color: Color(0xFFA9B0C8), height: 1.6),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: () => onNavigate(1),
                          style: FilledButton.styleFrom(
                            backgroundColor: StarBoxColors.accent,
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: const Text('浏览插件市场'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => onNavigate(2),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: StarBoxColors.text,
                            side: const BorderSide(color: StarBoxColors.border),
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: const Text('打开本地工具'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // 统计
            Row(
              children: [
                Expanded(child: _StatCard(label: '市场插件', value: '${catalog.plugins.length}')),
                const SizedBox(width: 10),
                Expanded(child: _StatCard(label: '已下载插件包', value: '$downloadedCount')),
                const SizedBox(width: 10),
                Expanded(child: _StatCard(label: '目录来源', value: catalog.source)),
              ],
            ),
            const SizedBox(height: 22),

            Row(
              children: [
                const Expanded(
                  child: Text('精选插件', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                ),
                TextButton(
                  onPressed: () => onNavigate(1),
                  child: const Text('查看全部 →', style: TextStyle(color: StarBoxColors.accent2, fontSize: 13)),
                ),
              ],
            ),
            const SizedBox(height: 4),
            SizedBox(
              height: 186,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: featured.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder: (context, index) {
                  final p = featured[index];
                  return SizedBox(
                    width: 232,
                    child: StarCard(
                      padding: const EdgeInsets.all(14),
                      onTap: () => onNavigate(1),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              PluginIcon(plugin: p, size: 40),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                                    Text('v${p.version}', style: const TextStyle(fontSize: 11, color: StarBoxColors.faint)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Expanded(
                            child: Text(
                              p.description,
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.55),
                            ),
                          ),
                          Text(p.categoryName, style: const TextStyle(fontSize: 11, color: StarBoxColors.accent2)),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 22),

            const Text('关于星匣工具箱', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            const StarCard(
              padding: EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '星匣工具箱是一套三端统一的工具平台：电脑端基于 Electron，网页端为可安装的 PWA，安卓端基于 Flutter。三端共享同一份插件目录与品牌视觉。',
                    style: TextStyle(fontSize: 13, color: StarBoxColors.muted, height: 1.7),
                  ),
                  SizedBox(height: 10),
                  Text('• 安卓端可浏览插件市场并下载 .zpk 插件包', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint, height: 1.9)),
                  Text('• 电脑端插件中心支持一键安装、打开、关闭与卸载插件', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint, height: 1.9)),
                  Text('• 离线本地工具包含 JSON、Base64、URL、时间戳、哈希、文本统计、正则测试', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint, height: 1.9)),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],
        );
      },
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;

  const _StatCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
      decoration: BoxDecoration(
        color: StarBoxColors.panel,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: StarBoxColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted)),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }
}
