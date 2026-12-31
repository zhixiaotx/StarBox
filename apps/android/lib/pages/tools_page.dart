import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../theme.dart';

/// 本地工具页：用 WebView 加载随包内置的离线工具页（assets/web/tools.html）。
/// 该页面加载共享核心库 core.js，实现与电脑端、网页端一致的 10 个本地工具。
class ToolsPage extends StatefulWidget {
  final String? initialTool;

  const ToolsPage({super.key, this.initialTool});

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
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) {
          final tool = widget.initialTool;
          if (tool != null && tool.isNotEmpty) {
            _controller.runJavaScript("if (window.selectTool) { window.selectTool('$tool'); }");
          }
        },
      ))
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
