import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/plugin_icon.dart';
import '../widgets/ui_kit.dart';
import 'accounts_page.dart';
import 'extra_pages.dart';
import 'market_page.dart';
import 'tools_page.dart';

/// 首页概览：统计、公告、全部功能入口、精选插件与常用工具。
class HomePage extends StatelessWidget {
  final ValueChanged<String> onGo;

  const HomePage({super.key, required this.onGo});

  @override
  Widget build(BuildContext context) {
    final catalog = CatalogService.instance;
    final store = StoreService.instance;
    final downloads = DownloadService.instance;
    return AnimatedBuilder(
      animation: Listenable.merge([catalog, store, downloads]),
      builder: (context, _) {
        final featured = catalog.featured();
        final p = store.profile;
        final logged = p['loggedIn'] == true;
        final user = p['user'] is Map ? p['user'] as Map : null;
        final member = p['membership'] is Map ? p['membership'] as Map : null;
        final announcements = store.announcements;
        final unread = announcements.where((a) => a['read'] != true).length;
        final latest = unread > 0 ? announcements.firstWhere((a) => a['read'] != true) : (announcements.isNotEmpty ? announcements.first : null);
        final activeTasks = downloads.all.where((t) => t.unfinished).length;
        final nickname = logged && user != null ? '${user['nickname'] ?? user['username']}' : '星匣用户';
        final installedIds = store.installedPlugins.map((e) => '${e['id']}').toSet();

        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            // 品牌 Hero
            Container(
              padding: const EdgeInsets.all(20),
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
                        child: Image.asset('assets/brand.png', width: 40, height: 40, errorBuilder: (_, __, ___) => const Icon(Icons.auto_awesome_rounded, color: StarBoxColors.accent, size: 34)),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('你好，$nickname 👋', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, letterSpacing: 0.3)),
                            const SizedBox(height: 2),
                            Text('星匣工具箱 · V${StoreService.appVersion} · 安卓端本地完整版', style: const TextStyle(fontSize: 11.5, color: Color(0xFF8D95AD), letterSpacing: 0.3)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  const Text('把好用的工具，收进同一个星匣', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, height: 1.4)),
                  const SizedBox(height: 6),
                  Text(
                    logged && member != null && member['active'] == true
                        ? '${member['planName']} · 剩余 ${member['daysLeft']} 天，本地版功能全部开放'
                        : '多账号工作台 + 插件与组件中心 + 应用中心 + 下载中心 + 本地工具 + 个人中心，数据保存在本机，离线可用。',
                    style: const TextStyle(fontSize: 12.5, color: Color(0xFFA9B0C8), height: 1.6),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: () => onGo(store.mode == 'keeper' ? 'accounts' : 'market'),
                          style: FilledButton.styleFrom(
                            backgroundColor: StarBoxColors.accent,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: Text(store.mode == 'keeper' ? '🗂️ 账号工作台' : '🧩 浏览插件中心', style: const TextStyle(fontWeight: FontWeight.w700)),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => onGo('tools'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: StarBoxColors.text,
                            side: const BorderSide(color: StarBoxColors.border),
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: const Text('⚒ 本地工具'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // 公告横幅
            if (latest != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: StarCard(
                  padding: const EdgeInsets.all(13),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NoticesPage(initialTab: 0))),
                  child: Row(
                    children: [
                      const Text('📣', style: TextStyle(fontSize: 22)),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Flexible(child: Text('${latest['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700))),
                                if (unread > 0) ...[
                                  const SizedBox(width: 6),
                                  starPill('$unread 条未读', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                                ],
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text('${latest['body']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted, height: 1.5)),
                          ],
                        ),
                      ),
                      const Icon(Icons.chevron_right_rounded, color: StarBoxColors.faint, size: 20),
                    ],
                  ),
                ),
              ),

            // 统计
            GridView.count(
              crossAxisCount: 3,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 1.55,
              children: [
                _StatCard(label: '账号总数', value: '${store.accounts.length}'),
                _StatCard(label: '已下载插件', value: '${store.installedPlugins.length}'),
                _StatCard(label: '进行中任务', value: '$activeTasks'),
                _StatCard(label: '已下载组件', value: '${store.downloadedComponents.length}'),
                _StatCard(label: '快捷入口', value: '${store.apps.length}'),
                _StatCard(label: '未读公告', value: '$unread'),
              ],
            ),
            const SizedBox(height: 18),

            // 快捷入口
            const Text('快捷入口', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 2.5,
              children: [
                _entry(context, '🗂️', '账号工作台', '多平台账号保持', () => onGo('accounts')),
                _entry(context, '🧩', '插件中心', '${catalog.plugins.length} 个插件', () => onGo('market')),
                _entry(context, '⧉', '组件中心', 'FFmpeg / yt-dlp 等', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ComponentsPage()))),
                _entry(context, '🧭', '应用中心', '快捷入口与平台导航', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AppsPage()))),
                _entry(context, '↓', '下载中心', '统一下载管理', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DownloadsPage()))),
                _entry(context, '⚒', '本地工具', '10 个离线工具', () => onGo('tools')),
                _entry(context, '👤', '个人中心', '账户 / 会员 / 邀请 / 宠物', () => onGo('mine')),
                _entry(context, '💬', '社区聊天室', '本地留言板', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ChatPage()))),
                _entry(context, '📣', '公告与需求', '公告 · 需求 · 反馈', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NoticesPage()))),
                _entry(context, '⚙️', '设置与诊断', '模式 · 备份 · 诊断', () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsPage()))),
              ],
            ),
            const SizedBox(height: 18),

            // 精选插件
            starSectionTitle(
              '精选插件',
              trailing: TextButton(
                onPressed: () => onGo('market'),
                child: const Text('查看全部 →', style: TextStyle(color: StarBoxColors.accent2, fontSize: 13)),
              ),
            ),
            SizedBox(
              height: 182,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: featured.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder: (context, index) {
                  final pl = featured[index];
                  final installed = installedIds.contains(pl.id);
                  return SizedBox(
                    width: 222,
                    child: StarCard(
                      padding: const EdgeInsets.all(13),
                      onTap: () => showPluginDetail(context, pl),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              PluginIcon(plugin: pl, size: 38),
                              const SizedBox(width: 9),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(pl.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                                    Text('v${pl.version} · ${pl.author}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10.5, color: StarBoxColors.faint)),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Expanded(
                            child: Text(
                              pl.description,
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted, height: 1.5),
                            ),
                          ),
                          Row(
                            children: [
                              Expanded(child: Text(installed ? '已下载插件包' : pl.categoryName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: installed ? const Color(0xFF6EE7B7) : StarBoxColors.accent2))),
                              FilledButton(
                                onPressed: () {
                                  downloads.start(pl, store.serverBase);
                                  showSnack(context, '已开始下载：${pl.name}（可在下载中心查看进度）');
                                },
                                style: FilledButton.styleFrom(
                                  backgroundColor: StarBoxColors.accent,
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                  minimumSize: const Size(0, 30),
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                ),
                                child: Text(installed ? '重新下载' : '下载', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 18),

            // 常用工具
            const Text('常用工具（10 个）', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _toolShortcuts.map((t) {
                return ActionChip(
                  avatar: Text(t.$3, style: const TextStyle(fontSize: 12)),
                  label: Text(t.$2, style: const TextStyle(fontSize: 12)),
                  backgroundColor: StarBoxColors.panel,
                  side: const BorderSide(color: StarBoxColors.border),
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ToolsPage(initialTool: t.$1))),
                );
              }).toList(),
            ),
            const SizedBox(height: 18),

            const StarCard(
              padding: EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('关于星匣工具箱', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                  SizedBox(height: 6),
                  Text(
                    '星匣工具箱（StarBox）是一套三端统一的本地工具平台：电脑端基于 Electron，网页端为可安装的 PWA，安卓端基于 Flutter。三端共享同一套功能矩阵与本地核心库，账号资料、Cookie、本地账户与备份都只保存在本机。',
                    style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.7),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }

  static const List<(String, String, String)> _toolShortcuts = [
    ('json', 'JSON 格式化', '{ }'),
    ('base64', 'Base64', 'B64'),
    ('url', 'URL 编解码', '%'),
    ('time', '时间戳', '⏱'),
    ('hash', '哈希计算', '#'),
    ('text', '文本统计', '文'),
    ('regex', '正则测试', '.*'),
    ('cookie', 'Cookie 解析', '🍪'),
    ('uuid', 'UUID / 密码', '🔑'),
    ('encoding', '编码转换', '⇄'),
  ];

  Widget _entry(BuildContext context, String emoji, String title, String desc, VoidCallback onTap) {
    return StarCard(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
      onTap: onTap,
      child: Row(
        children: [
          Text(emoji, style: const TextStyle(fontSize: 19)),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                Text(desc, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10.5, color: StarBoxColors.faint)),
              ],
            ),
          ),
        ],
      ),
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
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
      decoration: BoxDecoration(
        color: StarBoxColors.panel,
        borderRadius: BorderRadius.circular(13),
        border: Border.all(color: StarBoxColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, style: const TextStyle(fontSize: 10.5, color: StarBoxColors.muted)),
          const SizedBox(height: 3),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }
}
