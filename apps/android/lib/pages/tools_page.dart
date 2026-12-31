import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../theme.dart';

/// 本地工具页：用 WebView 加载随包内置的离线工具页（assets/web/tools.html）。
class ToolsPage extends StatefulWidget {
  const ToolsPage({super.key});

  @override
  State<ToolsPage> createState() => _ToolsPageState();
}

class _ToolsPageState extends State<ToolsPage> {
  late final WebViewController _controller;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(StarBoxColors.bg)
      ..loadFlutterAsset('assets/web/tools.html');
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: StarBoxColors.bg,
      child: WebViewWidget(controller: _controller),
    );
  }
}
