import 'package:flutter/material.dart';

import '../services/catalog_service.dart';
import '../services/download_service.dart';
import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/ui_kit.dart';
import 'accounts_page.dart';
import 'extra_pages.dart';
import 'home_page.dart';
import 'market_page.dart';
import 'mine_page.dart';
import 'tools_page.dart';

class RootShell extends StatefulWidget {
  const RootShell({super.key});

  @override
  State<RootShell> createState() => _RootShellState();
}

class _RootShellState extends State<RootShell> {
  final StoreService _store = StoreService.instance;
  final DownloadService _downloads = DownloadService.instance;
  String _current = 'home';

  static const Map<String, String> _titles = {
    'home': '星匣工具箱',
    'accounts': '账号工作台',
    'market': '插件中心',
    'tools': '本地工具',
    'mine': '我的',
  };

  List<String> _ids() => _store.mode == 'plugins' ? ['home', 'market', 'tools', 'mine'] : ['home', 'accounts', 'market', 'tools', 'mine'];

  void _go(String id) {
    final ids = _ids();
    if (!ids.contains(id)) {
      id = ids.contains('market') ? 'market' : 'home';
    }
    setState(() => _current = id);
  }

  @override
  void initState() {
    super.initState();
    _store.addListener(_onStoreChanged);
  }

  @override
  void dispose() {
    _store.removeListener(_onStoreChanged);
    super.dispose();
  }

  void _onStoreChanged() {
    if (!mounted) return;
    final ids = _ids();
    if (!ids.contains(_current)) {
      setState(() => _current = ids.contains('market') ? 'market' : 'home');
    } else {
      setState(() {});
    }
  }

  IconData _icon(String id, {required bool selected}) {
    switch (id) {
      case 'home':
        return selected ? Icons.home_rounded : Icons.home_outlined;
      case 'accounts':
        return selected ? Icons.account_circle_rounded : Icons.account_circle_outlined;
      case 'market':
        return selected ? Icons.extension_rounded : Icons.extension_outlined;
      case 'tools':
        return selected ? Icons.build_rounded : Icons.build_outlined;
      default:
        return selected ? Icons.person_rounded : Icons.person_outline_rounded;
    }
  }

  String _label(String id) {
    switch (id) {
      case 'home':
        return '首页';
      case 'accounts':
        return '账号';
      case 'market':
        return '插件';
      case 'tools':
        return '工具';
      default:
        return '我的';
    }
  }

  Widget _pageFor(String id) {
    switch (id) {
      case 'accounts':
        return const AccountsPage();
      case 'market':
        return const MarketPage();
      case 'tools':
        return const ToolsPage();
      case 'mine':
        return const MinePage();
      default:
        return HomePage(onGo: _go);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ids = _ids();
    final selected = ids.indexOf(_current);
    final pet = _store.profile['pet'] as Map? ?? {};
    final petEnabled = pet['enabled'] == true;
    const petEmoji = {'star': '⭐', 'cat': '🐱', 'robot': '🤖'};
    final petStyle = '${pet['style'] ?? 'star'}';
    final navSelected = selected < 0 ? 0 : selected;
    return Scaffold(
      appBar: AppBar(
        title: Text(_titles[_current] ?? '星匣工具箱'),
        actions: [
          if (_current == 'home')
            IconButton(
              tooltip: '公告与需求',
              icon: Badge(
                isLabelVisible: _store.announcements.where((a) => a['read'] != true).isNotEmpty,
                label: Text('${_store.announcements.where((a) => a['read'] != true).length}'),
                child: const Icon(Icons.campaign_outlined, color: StarBoxColors.muted),
              ),
              onPressed: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => const NoticesPage()));
                if (mounted) setState(() {});
              },
            ),
          if (_current == 'home')
            IconButton(
              tooltip: '个人中心',
              icon: const Icon(Icons.person_outline_rounded, color: StarBoxColors.muted),
              onPressed: () => _go('mine'),
            ),
          if (_current == 'accounts')
            IconButton(
              tooltip: '刷新',
              icon: const Icon(Icons.refresh_rounded, color: StarBoxColors.muted),
              onPressed: () => setState(() {}),
            ),
          if (_current == 'market')
            IconButton(
              tooltip: '刷新目录',
              icon: const Icon(Icons.refresh_rounded, color: StarBoxColors.muted),
              onPressed: () => CatalogService.instance.load(),
            ),
          if (_current == 'tools')
            IconButton(
              tooltip: '下载中心',
              icon: Badge(
                isLabelVisible: _downloads.activeCount > 0,
                label: Text('${_downloads.activeCount}'),
                child: const Icon(Icons.download_rounded, color: StarBoxColors.muted),
              ),
              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const DownloadsPage())),
            ),
          const SizedBox(width: 4),
        ],
      ),
      body: Stack(
        children: [
          IndexedStack(
            index: navSelected,
            children: ids.map((id) => _pageFor(id)).toList(),
          ),
          if (petEnabled)
            Positioned(
              right: 12,
              bottom: 16,
              child: Material(
                color: Colors.transparent,
                child: Container(
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xF21F1B4A), Color(0xF20E1626)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: const Color(0x667C6CFF)),
                    boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 18, offset: Offset(0, 8))],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      GestureDetector(
                        onTap: () async {
                          final ok = await showConfirm(context, '关闭宠物挂件', '确定关闭页面宠物挂件吗？可在「我的 → 桌宠设置」重新开启。', okText: '关闭挂件');
                          if (ok) {
                            _store.setPet({'enabled': false});
                            if (context.mounted) setState(() {});
                          }
                        },
                        child: const Padding(
                          padding: EdgeInsets.only(bottom: 2),
                          child: Text('✕', style: TextStyle(fontSize: 11, color: StarBoxColors.muted)),
                        ),
                      ),
                      Text(petEmoji[petStyle] ?? '⭐', style: const TextStyle(fontSize: 32)),
                      Text('${pet['name'] ?? '小星'}', style: const TextStyle(fontSize: 11, color: Color(0xFFCFD3FF), fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: navSelected,
        onDestinationSelected: (index) => _go(ids[index]),
        destinations: ids.map((id) {
          return NavigationDestination(
            icon: Icon(_icon(id, selected: false)),
            selectedIcon: Icon(_icon(id, selected: true)),
            label: _label(id),
          );
        }).toList(),
      ),
    );
  }
}
