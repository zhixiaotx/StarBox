import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:webview_flutter/webview_flutter.dart';

import '../services/plugin_runtime_service.dart';
import '../services/store_service.dart';
import '../theme.dart';

/// 安卓端插件运行页：本地回环 HTTP 承载已解压的插件界面，并注入宿主桥接。
class PluginRunnerPage extends StatefulWidget {
  final String pluginId;
  final String name;
  final String installDir;
  final String entry;
  final Map<String, dynamic> manifest;

  const PluginRunnerPage({
    super.key,
    required this.pluginId,
    required this.name,
    required this.installDir,
    required this.entry,
    this.manifest = const {},
  });

  @override
  State<PluginRunnerPage> createState() => _PluginRunnerPageState();
}

class _PluginRunnerPageState extends State<PluginRunnerPage> {
  final StoreService _store = StoreService.instance;
  late final WebViewController _controller;
  PluginHostServer? _server;
  bool _loading = true;
  String? _error;

  bool get _isAndroidWeb => widget.manifest['runtime'] == 'android-web';

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(StarBoxColors.bg)
      ..addJavaScriptChannel('StarBoxHost', onMessageReceived: _onHostMessage)
      ..addJavaScriptChannel('ZCAndroidHost', onMessageReceived: _onZcMessage)
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) {
          if (mounted) setState(() => _loading = false);
        },
      ));
    _start();
  }

  Future<void> _start() async {
    final dir = Directory(widget.installDir);
    if (widget.installDir.isEmpty || widget.entry.isEmpty || !await dir.exists()) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = '插件尚未解压安装或文件已丢失，请返回插件中心重新下载安装。';
        });
      }
      return;
    }
    try {
      final server = await PluginHostServer.start(
        pluginId: widget.pluginId,
        rootDir: dir,
        entryRel: widget.entry,
        runtime: _isAndroidWeb ? 'android-web' : '',
      );
      if (!mounted) {
        await server.dispose();
        return;
      }
      _server = server;
      await _controller.loadRequest(Uri.parse(server.url));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = '启动插件失败：$e';
      });
    }
  }

  Future<void> _reload() async {
    if (_server == null) {
      setState(() {
        _loading = true;
        _error = null;
      });
      await _start();
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    await _controller.reload();
  }

  Future<void> _onHostMessage(JavaScriptMessage message) async {
    Map<String, dynamic> data = <String, dynamic>{};
    try {
      final parsed = jsonDecode(message.message);
      if (parsed is Map) data = Map<String, dynamic>.from(parsed);
    } catch (_) {
      return;
    }
    final reqId = '${data['id'] ?? ''}';
    final name = '${data['name'] ?? ''}';
    final payload = data['payload'] is Map
        ? Map<String, dynamic>.from(data['payload'] as Map)
        : <String, dynamic>{};
    final result = await _handleInvoke(name, payload);
    if (reqId.isEmpty) return;
    final js =
        'window.__starboxResolve && window.__starboxResolve(${jsonEncode(reqId)}, ${jsonEncode(result)});';
    try {
      await _controller.runJavaScript(js);
    } catch (_) {}
  }

  Future<void> _onZcMessage(JavaScriptMessage message) async {
    Map<String, dynamic> data = <String, dynamic>{};
    try {
      final parsed = jsonDecode(message.message);
      if (parsed is Map) data = Map<String, dynamic>.from(parsed);
    } catch (_) {
      return;
    }
    final reqId = '${data['id'] ?? ''}';
    final method = '${data['method'] ?? ''}';
    final args = data['args'] is List ? List<dynamic>.from(data['args'] as List) : <dynamic>[];
    Map<String, dynamic> res;
    try {
      final value = await _handleZc(method, args);
      res = <String, dynamic>{'id': reqId, 'ok': true, 'data': value};
    } catch (e) {
      res = <String, dynamic>{
        'id': reqId,
        'ok': false,
        'error': e.toString().replaceFirst('Exception: ', ''),
      };
    }
    if (reqId.isEmpty) return;
    try {
      await _controller.runJavaScript(
          'window.__zcHostResolve && window.__zcHostResolve(${jsonEncode(res)});');
    } catch (_) {}
  }

  Map<String, dynamic> _zcMap(dynamic v) {
    if (v is Map) return Map<String, dynamic>.from(v);
    if (v is String && v.trim().isNotEmpty) {
      try {
        final parsed = jsonDecode(v);
        if (parsed is Map) return Map<String, dynamic>.from(parsed);
      } catch (_) {}
    }
    return <String, dynamic>{};
  }

  Future<dynamic> _handleZc(String method, List<dynamic> args) async {
    final store = StoreService.instance;
    switch (method) {
      case 'storage.get':
        final key = args.isEmpty ? '' : '${args[0]}';
        return store.pluginKvGet(widget.pluginId, key);
      case 'storage.set':
        String key;
        dynamic value;
        if (args.length >= 2) {
          key = '${args[0]}';
          value = args[1];
        } else {
          final m = _zcMap(args.isEmpty ? null : args[0]);
          key = '${m['key'] ?? ''}';
          value = m['value'];
        }
        final valStr = value is String ? value : (value == null ? '' : jsonEncode(value));
        store.pluginKvSet(widget.pluginId, key, valStr);
        return true;
      case 'storage.remove':
        String key = '';
        if (args.isNotEmpty) {
          if (args[0] is String) {
            key = '${args[0]}';
          } else {
            key = '${_zcMap(args[0])['key'] ?? ''}';
          }
        }
        store.pluginKvRemove(widget.pluginId, key);
        return true;
      case 'http.request':
        return await _zcHttp(_zcMap(args.isEmpty ? null : args[0]));
      case 'download.start':
      case 'download.saveToGallery':
        return await _zcDownload(_zcMap(args.isEmpty ? null : args[0]));
      case 'download.cancel':
      case 'download.openLocation':
        return true;
      case 'app.toast':
        final msg = args.isEmpty ? '' : '${args[0]}';
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(msg), duration: const Duration(seconds: 2)),
          );
        }
        return true;
      case 'app.copy':
      case 'device.clipboardSet':
        final text = args.isEmpty ? '' : '${args[0]}';
        await Clipboard.setData(ClipboardData(text: text));
        return true;
      case 'app.readClipboard':
      case 'device.clipboardGet':
        final clip = await Clipboard.getData(Clipboard.kTextPlain);
        return clip?.text ?? '';
      case 'app.getSharedText':
        return '';
      case 'app.openPlugin':
        throw Exception('安卓端暂不支持跨插件跳转');
      case 'device.info':
        final size = mounted ? MediaQuery.of(context).size : const Size(390, 844);
        final ratio = mounted ? MediaQuery.of(context).devicePixelRatio : 3.0;
        return <String, dynamic>{
          'brand': 'StarBox',
          'manufacturer': 'StarBox',
          'model': 'Android',
          'platform': 'android',
          'sdk': 34,
          'release': '14',
          'screen': <String, dynamic>{
            'width': size.width.round(),
            'height': size.height.round(),
            'density': ratio,
          },
        };
      default:
        throw Exception('安卓端暂不支持该方法：$method');
    }
  }

  Future<Map<String, dynamic>> _zcHttp(Map<String, dynamic> opts) async {
    final url = '${opts['url'] ?? ''}'.trim();
    if (url.isEmpty) throw Exception('请求地址为空');
    final uri = Uri.parse(url);
    if (uri.scheme != 'http' && uri.scheme != 'https') {
      throw Exception('仅支持 http/https 请求');
    }
    final method = '${opts['method'] ?? 'GET'}'.toUpperCase();
    final headers = <String, String>{};
    if (opts['headers'] is Map) {
      (opts['headers'] as Map).forEach((k, v) => headers['$k'] = '$v');
    }
    headers.putIfAbsent('User-Agent', () => 'StarBox-Android/1.0');
    final client = http.Client();
    try {
      final req = http.Request(method, uri);
      req.headers.addAll(headers);
      if (method != 'GET' && method != 'HEAD' && opts['body'] != null) {
        final body = opts['body'];
        if (body is String) {
          req.body = body;
        } else if (body is List<int>) {
          req.bodyBytes = body;
        } else {
          req.body = jsonEncode(body);
          if (!headers.keys.any((k) => k.toLowerCase() == 'content-type')) {
            req.headers['content-type'] = 'application/json';
          }
        }
      }
      final res = await client.send(req).timeout(const Duration(seconds: 30));
      final bytes = await res.stream.toBytes();
      final text = utf8.decode(bytes, allowMalformed: true);
      final respHeaders = <String, String>{};
      res.headers.forEach((k, v) => respHeaders[k] = v);
      return <String, dynamic>{
        'status': res.statusCode,
        'headers': respHeaders,
        'body': text,
      };
    } finally {
      client.close();
    }
  }

  Future<Map<String, dynamic>> _zcDownload(Map<String, dynamic> opts) async {
    final dir = await PluginRuntimeService.instance.downloadsDir();
    var filename = '${opts['filename'] ?? ''}'.trim();
    final dataUrl = '${opts['dataUrl'] ?? ''}'.trim();
    final url = '${opts['url'] ?? ''}'.trim();
    if (filename.isEmpty) {
      if (url.startsWith('http')) {
        try {
          filename = Uri.parse(url).pathSegments.last;
        } catch (_) {}
      }
      if (filename.isEmpty) filename = 'starbox_${DateTime.now().millisecondsSinceEpoch}';
    }
    filename = filename.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    final file = File('${dir.path}${Platform.pathSeparator}$filename');
    List<int> bytes;
    if (dataUrl.startsWith('data:')) {
      final comma = dataUrl.indexOf(',');
      if (comma < 0) throw Exception('无效的 data URL');
      final meta = dataUrl.substring(5, comma);
      final payload = dataUrl.substring(comma + 1);
      bytes = meta.contains(';base64') ? base64Decode(payload) : utf8.encode(Uri.decodeComponent(payload));
    } else if (opts['dataBase64'] != null && '${opts['dataBase64']}'.isNotEmpty) {
      bytes = base64Decode('${opts['dataBase64']}');
    } else if (url.startsWith('http://') || url.startsWith('https://')) {
      final client = http.Client();
      try {
        final res = await client.get(Uri.parse(url)).timeout(const Duration(seconds: 60));
        if (res.statusCode < 200 || res.statusCode >= 300) {
          throw Exception('下载失败：HTTP ${res.statusCode}');
        }
        bytes = res.bodyBytes;
      } finally {
        client.close();
      }
    } else {
      throw Exception('下载地址无效');
    }
    await file.writeAsBytes(bytes, flush: false);
    return <String, dynamic>{'ok': true, 'path': file.path, 'filename': filename};
  }

  Map<String, dynamic> _ok(dynamic data) => <String, dynamic>{'ok': true, 'data': data};

  Map<String, dynamic> _fail(String error, [String code = 'UNSUPPORTED_ANDROID']) =>
      <String, dynamic>{'ok': false, 'error': error, 'code': code};

  Future<Map<String, dynamic>> _handleInvoke(String name, Map<String, dynamic> payload) async {
    final id = widget.pluginId;
    switch (name) {
      case 'kit:info':
        return _ok(<String, dynamic>{
          'id': id,
          'name': widget.name,
          'version': '${widget.manifest['version'] ?? ''}',
          'author': '${widget.manifest['author'] ?? ''}',
          'platform': 'android',
          'appVersion': StoreService.appVersion,
          'dataDir': widget.installDir,
          'downloadDir': widget.installDir,
          'isAndroid': true,
        });
      case 'kit:settings.get':
        return _ok(_store.pluginSettings(id));
      case 'kit:settings.set':
        return _ok(_store.patchPluginSettings(id, payload));
      case 'kit:settings.reset':
        return _ok(_store.resetPluginSettings(id));
      case 'kit:history.list':
        return _ok(<dynamic>[]);
      case 'kit:history.remove':
      case 'kit:history.clear':
        return _ok(true);
      case 'kit:jobs.list':
        return _ok(<dynamic>[]);
      case 'kit:jobs.cancel':
      case 'kit:jobs.remove':
        return _ok(true);
      case 'kit:jobs.clear':
        return _ok(<dynamic>[]);
      case 'kit:clipboard.read':
        final clip = await Clipboard.getData(Clipboard.kTextPlain);
        return _ok(clip?.text ?? '');
      case 'kit:clipboard.write':
        await Clipboard.setData(ClipboardData(text: '${payload['text'] ?? ''}'));
        return _ok(true);
      case 'kit:open.dir':
      case 'kit:open.path':
      case 'kit:reveal':
      case 'kit:open.external':
        return _ok(true);
      case 'kit:pick.dir':
        return _ok('');
      case 'kit:pick.files':
        return _ok(<dynamic>[]);
      case 'kit:accounts.state':
        return _ok(<String, dynamic>{
          'accounts': _store.accounts,
          'groups': _store.groups,
          'platforms': _store.platforms,
          'loggedIn': false,
        });
      case 'kit:login.open':
      case 'kit:login.clear':
      case 'kit:login.import':
        return _ok(<String, dynamic>{'loggedIn': false, 'accounts': <dynamic>[]});
      case 'kit:tools.status':
        return _ok(<String, dynamic>{});
      case 'kit:tools.install':
        return _fail('安卓端不支持安装电脑端组件（FFmpeg / yt-dlp 等 Windows 可执行文件）');
      case 'kit:feedback.config':
        return _ok(<String, dynamic>{'enabled': false, 'showOnStartup': false});
      case 'kit:feedback.setStartup':
        return _ok(true);
      case 'kit:feedback.submit':
        return _ok(<String, dynamic>{
          'id': 'and_${DateTime.now().millisecondsSinceEpoch}',
          'ok': true,
        });
      case 'kit:feedback.list':
        return _ok(<dynamic>[]);
      case 'kit:feedback.reply':
        return _ok(true);
      case 'kit:feedback.diagnostics':
        return _ok(<String, dynamic>{
          'platform': 'android',
          'pluginId': id,
          'appVersion': StoreService.appVersion,
        });
      case 'kit:window.close':
        Future<void>.delayed(Duration.zero, () {
          if (mounted) Navigator.of(context).maybePop();
        });
        return _ok(true);
      default:
        return _fail('安卓端暂不支持插件主进程方法「$name」；该功能依赖电脑端 Node/Electron 或 Windows 组件能力');
    }
  }

  @override
  void dispose() {
    _server?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: StarBoxColors.bg,
      appBar: AppBar(
        title: Text(widget.name.isEmpty ? '插件运行' : widget.name),
        backgroundColor: StarBoxColors.bg,
        foregroundColor: StarBoxColors.text,
        elevation: 0,
        actions: [
          IconButton(
            tooltip: '刷新插件',
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _reload,
          ),
        ],
      ),
      body: _error != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.error_outline_rounded, size: 44, color: Color(0xFFFCA5A5)),
                    const SizedBox(height: 12),
                    Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: StarBoxColors.muted, height: 1.6)),
                    const SizedBox(height: 14),
                    FilledButton(
                      onPressed: _reload,
                      style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                      child: const Text('重试'),
                    ),
                  ],
                ),
              ),
            )
          : Column(
              children: [
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                  color: const Color(0xFF111827),
                  child: Text(
                    _isAndroidWeb
                        ? '安卓 Web 插件运行中 · 已启用星匣原生桥接（网络请求、本地存储、下载、剪贴板）'
                        : '安卓兼容运行模式：插件界面已加载；依赖电脑端主进程或 Windows 本地组件（FFmpeg / yt-dlp 等）的功能暂不可用。',
                    style: const TextStyle(fontSize: 11.5, color: StarBoxColors.muted, height: 1.45),
                  ),
                ),
                if (_loading) const LinearProgressIndicator(minHeight: 2, color: StarBoxColors.accent),
                Expanded(child: WebViewWidget(controller: _controller)),
              ],
            ),
    );
  }
}
