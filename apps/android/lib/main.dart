import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'pages/root_shell.dart';
import 'services/catalog_service.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: Color(0xFF0E111C),
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  // 先加载内置目录，随后在后台尝试从服务器刷新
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
