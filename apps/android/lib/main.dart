import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'pages/root_shell.dart';
import 'services/catalog_service.dart';
import 'services/plugin_runtime_service.dart';
import 'services/store_service.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: Color(0xFF0E111C),
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  // 恢复本地数据（账号、分组、个人中心、插件/组件记录、聊天、设置等）
  await StoreService.instance.init();
  // 预解压安装 14 个安卓内置 Web 插件（与原 Android 版一致，离线即可直接打开运行）
  await PluginRuntimeService.instance.bootstrapBundledPlugins();
  // 先加载内置插件目录，随后在后台尝试从服务器刷新
  CatalogService.instance.load();
  runApp(const StarBoxApp());
}

class StarBoxApp extends StatelessWidget {
  const StarBoxApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '星匣工具箱',
      debugShowCheckedModeBanner: false,
      theme: buildStarBoxTheme(),
      home: const RootShell(),
    );
  }
}
