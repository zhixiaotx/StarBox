import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:pointycastle/export.dart' hide Padding, State;
import 'package:webview_flutter/webview_flutter.dart';

import '../models/plugin.dart';
import '../services/catalog_service.dart';
import '../services/plugin_runtime_service.dart';
import '../services/store_service.dart';
import '../theme.dart';

/// 安卓端插件运行页：
/// - 原生 Web 插件（原安卓壳 android-web 协议）：注入 window.ZCAndroid + 完整宿主桥接
/// - 电脑端插件兼容模式：注入 window.__kitBridge 基础桥接
class PluginRunnerPage extends StatefulWidget {
  final String pluginId;
  final String name;
  final String installDir;
  final String entry;
  final Map<String, dynamic> manifest;
  final String route;

  const PluginRunnerPage({
    super.key,
    required this.pluginId,
    required this.name,
    required this.installDir,
    required this.entry,
    this.manifest = const {},
    this.route = '',
  });

  @override
  State<PluginRunnerPage> createState() => _PluginRunnerPageState();
}

class _PluginRunnerPageState extends State<PluginRunnerPage> {
  static const MethodChannel _native = MethodChannel('com.starbox.toolbox/native');
  final StoreService _store = StoreService.instance;
  late final WebViewController _controller;
  PluginHostServer? _server;
  bool _loading = true;
  String? _error;
  bool _routeSent = false;
  int _dlSeq = 0;
  final Map<String, http.Client> _dlClients = <String, http.Client>{};
  final Map<String, bool> _dlCancelled = <String, bool>{};
  final Map<String, Map<String, dynamic>> _dlTasks = <String, Map<String, dynamic>>{};
  final Map<String, Map<String, String>> _cookieJar = <String, Map<String, String>>{};

  bool get _isAndroidWeb =>
      widget.manifest['runtime'] == 'android-web' ||
      widget.pluginId.startsWith('com.starbox.m.');

  @override
  void initState() {
    super.initState();
    _controller = WebViewController();
    _native.setMethodCallHandler(_onNativeCall);
    _boot();
  }

  Future<void> _boot() async {
    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.setBackgroundColor(StarBoxColors.bg);
      await _controller.addJavaScriptChannel('StarBoxHost', onMessageReceived: _onHostMessage);
      await _controller.addJavaScriptChannel('ZCAndroidHost', onMessageReceived: _onZcMessage);
      await _controller.setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) async {
          if (mounted) setState(() => _loading = false);
          await _afterPageLoaded();
        },
      ));
      await _start();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = '启动插件失败：$e';
      });
    }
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

  Future<void> _afterPageLoaded() async {
    if (!_routeSent && widget.route.isNotEmpty) {
      _routeSent = true;
      await _dispatchZcEvent('route', <String, dynamic>{'route': widget.route});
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

  Future<dynamic> _nativeInvoke(String method, [dynamic args]) async {
    try {
      return await _native.invokeMethod<dynamic>(method, args);
    } catch (_) {
      return null;
    }
  }

  Future<void> _onNativeCall(MethodCall call) async {
    if (call.method == 'event' && call.arguments is Map) {
      final map = Map<String, dynamic>.from(call.arguments as Map);
      await _dispatchZcEvent('${map['type'] ?? ''}', map['data']);
    }
  }

  Future<void> _dispatchZcEvent(String type, dynamic data) async {
    if (type.isEmpty || _server == null) return;
    try {
      await _controller.runJavaScript(
          'window.__zcHostDispatchEvent && window.__zcHostDispatchEvent(${jsonEncode(type)}, ${jsonEncode(data)});');
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // 电脑端插件 kit 桥（window.__kitBridge）
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // 安卓 Web 插件原生桥（window.ZCAndroid 协议）
  // ---------------------------------------------------------------------------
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

  String _firstString(List<dynamic> args) {
    if (args.isEmpty || args[0] == null) return '';
    if (args[0] is Map) {
      final m = Map<String, dynamic>.from(args[0] as Map);
      for (final key in ['url', 'text', 'value', 'id', 'key', 'packageName']) {
        if (m[key] != null && '${m[key]}'.isNotEmpty) return '${m[key]}';
      }
      return '';
    }
    return '${args[0]}';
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
        return await _zcDownload(_zcMap(args.isEmpty ? null : args[0]));
      case 'download.saveToGallery':
        final opts = _zcMap(args.isEmpty ? null : args[0]);
        opts['saveToGallery'] = true;
        return await _zcDownload(opts);
      case 'download.cancel':
        String id = '';
        if (args.isNotEmpty) {
          if (args[0] is Map) {
            id = '${Map<String, dynamic>.from(args[0] as Map)['id'] ?? ''}';
          } else {
            id = '${args[0]}';
          }
        }
        if (_dlCancelled.containsKey(id)) {
          _dlCancelled[id] = true;
          try {
            _dlClients[id]?.close();
          } catch (_) {}
          final task = _dlTasks[id];
          if (task != null) {
            task['status'] = 'canceled';
            await _dispatchZcEvent('download', task);
          }
        }
        return true;
      case 'download.pause':
      case 'download.resume':
      case 'download.openLocation':
        final m = args.isEmpty ? <String, dynamic>{} : _zcMap(args[0]);
        return <String, dynamic>{
          'ok': true,
          'location': m['relativePath'] ?? m['publicPath'] ?? '下载/星匣工具箱',
          'path': m['filePath'] ?? '',
          'contentUri': m['contentUri'] ?? '',
        };
      case 'download.openFile':
        final m = args.isEmpty ? <String, dynamic>{} : _zcMap(args[0]);
        final p = '${m['filePath'] ?? m['path'] ?? ''}';
        if (p.isEmpty) throw Exception('文件不存在');
        return <String, dynamic>{'ok': true, 'path': p};
      case 'download.list':
        return _dlTasks.values.map((e) => Map<String, dynamic>.from(e)).toList();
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
        String text = '';
        if (args.isNotEmpty) {
          if (args[0] is Map) {
            text = '${Map<String, dynamic>.from(args[0] as Map)['text'] ?? ''}';
          } else {
            text = '${args[0]}';
          }
        }
        await Clipboard.setData(ClipboardData(text: text));
        return true;
      case 'app.readClipboard':
      case 'device.clipboardGet':
        final clip = await Clipboard.getData(Clipboard.kTextPlain);
        return clip?.text ?? '';
      case 'app.share':
      case 'device.share':
        Map<String, dynamic> payload;
        if (args.isEmpty) {
          payload = <String, dynamic>{};
        } else if (args[0] is Map) {
          payload = Map<String, dynamic>.from(args[0] as Map);
        } else {
          payload = <String, dynamic>{'text': '${args[0]}'};
        }
        final ok = await _nativeInvoke('share', payload);
        if (ok != true) throw Exception('系统分享不可用');
        return true;
      case 'app.openUrl':
      case 'app.openBrowser':
      case 'device.openUrl':
        final url = _firstString(args);
        if (url.isEmpty) throw Exception('链接为空');
        final ok = await _nativeInvoke('openUrl', <String, dynamic>{'url': url});
        if (ok != true) throw Exception('无法打开链接');
        return true;
      case 'app.getSharedText':
        final shared = await _nativeInvoke('getSharedText');
        return shared == null ? '' : '$shared';
      case 'app.openPlugin':
        return await _openPluginFromBridge(args);
      case 'app.closeSelf':
        await _nativeInvoke('closeSelf');
        return true;
      case 'app.minimize':
        await _nativeInvoke('minimize');
        return true;
      case 'app.setFullscreen':
        final on = args.isNotEmpty && (args[0] == true || args[0] == 'true' || (args[0] is Map && (args[0] as Map)['on'] == true));
        await _nativeInvoke('setFullscreen', <String, dynamic>{'on': on});
        return true;
      case 'app.showTaskSwitcher':
        await _nativeInvoke('showTaskSwitcher');
        return true;
      case 'app.accountInfo':
        final p = store.profile;
        return <String, dynamic>{
          'loggedIn': p['loggedIn'] == true,
          'user': p['user'] ?? <String, dynamic>{},
          'membership': p['membership'] ?? <String, dynamic>{},
        };
      case 'app.varsGet':
        return <String, dynamic>{};
      case 'device.info':
        final nativeInfo = await _nativeInvoke('deviceInfo');
        if (nativeInfo is Map) return Map<String, dynamic>.from(nativeInfo);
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
      case 'device.vibrate':
        num ms = 30;
        if (args.isNotEmpty) {
          if (args[0] is num) {
            ms = args[0] as num;
          } else if (args[0] is Map) {
            final v = (args[0] as Map)['ms'];
            if (v is num) ms = v;
          }
        }
        await _nativeInvoke('vibrate', <String, dynamic>{'ms': ms.round()});
        return true;
      case 'device.keepScreenOn':
        final on = args.isNotEmpty && (args[0] == true || args[0] == 'true' || (args[0] is Map && (args[0] as Map)['on'] == true));
        await _nativeInvoke('keepScreenOn', <String, dynamic>{'on': on});
        return true;
      case 'device.brightness':
        double v = -1;
        if (args.isNotEmpty) {
          if (args[0] is num) {
            v = (args[0] as num).toDouble();
          } else if (args[0] is Map) {
            final raw = (args[0] as Map)['value'];
            if (raw is num) v = raw.toDouble();
          }
        }
        await _nativeInvoke('brightness', <String, dynamic>{'value': v});
        return true;
      case 'device.flashlight':
        final on = args.isNotEmpty && (args[0] == true || args[0] == 'true' || (args[0] is Map && (args[0] as Map)['on'] == true));
        final ok = await _nativeInvoke('flashlight', <String, dynamic>{'on': on});
        if (ok != true) throw Exception('手电筒不可用');
        return true;
      case 'device.installedApps':
        final res = await _nativeInvoke('installedApps');
        if (res is List) {
          return res.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
        return <dynamic>[];
      case 'device.extractApk':
        String pkg = '';
        if (args.isNotEmpty) {
          if (args[0] is Map) {
            final m = Map<String, dynamic>.from(args[0] as Map);
            pkg = '${m['packageName'] ?? m['package'] ?? ''}';
          } else {
            pkg = '${args[0]}';
          }
        }
        if (pkg.isEmpty) throw Exception('缺少包名');
        final res = await _nativeInvoke('extractApk', <String, dynamic>{'packageName': pkg});
        if (res is Map) return Map<String, dynamic>.from(res);
        throw Exception('提取 APK 失败');
      case 'device.sensorStart':
        final m = args.isEmpty ? <String, dynamic>{} : _zcMap(args[0]);
        final ok = await _nativeInvoke('sensorStart', <String, dynamic>{
          'type': '${m['type'] ?? 'orientation'}',
          'interval': (m['interval'] as num?)?.toInt() ?? 60,
        });
        if (ok != true) throw Exception('传感器不可用');
        return true;
      case 'device.sensorStop':
        await _nativeInvoke('sensorStop');
        return true;
      case 'device.decibelStart':
        final ok = await _nativeInvoke('decibelStart');
        return ok == true;
      case 'device.decibelStop':
        await _nativeInvoke('decibelStop');
        return true;
      case 'crypto.hash':
        return _zcCryptoHash(_zcMap(args.isEmpty ? null : args[0]));
      case 'crypto.gzip':
        return _zcCryptoGzip(_zcMap(args.isEmpty ? null : args[0]));
      case 'crypto.aesCbcEncrypt':
        return base64Encode(_zcAesCbc(true, _zcMap(args.isEmpty ? null : args[0])));
      case 'crypto.aesCbcDecrypt':
        return base64Encode(_zcAesCbc(false, _zcMap(args.isEmpty ? null : args[0])));
      case 'crypto.cryptoOp':
        final m = _zcMap(args.isEmpty ? null : args[0]);
        final op = '${m['op'] ?? m['operation'] ?? ''}'.toLowerCase();
        if (op.contains('gzip')) return _zcCryptoGzip(m);
        if (op.contains('aes') && op.contains('dec')) return base64Encode(_zcAesCbc(false, m));
        if (op.contains('aes')) return base64Encode(_zcAesCbc(true, m));
        if (op.contains('hash') || op.contains('sha') || op.contains('md5')) return _zcCryptoHash(m);
        throw Exception('不支持的加密操作：$op');
      case 'mediaProxy.prepare':
        final opts = _zcMap(args.isEmpty ? null : args[0]);
        final server = _server;
        if (server == null) throw Exception('媒体代理未就绪');
        return await server.prepareMediaProxy(opts);
      case 'mediaProxy.cancelPrefetch':
        return true;
      default:
        throw Exception('安卓端暂不支持该方法：$method');
    }
  }

  // ---------------------------------------------------------------------------
  // 跨插件跳转
  // ---------------------------------------------------------------------------
  Future<bool> _openPluginFromBridge(List<dynamic> args) async {
    String id = '';
    String route = '';
    if (args.isNotEmpty) {
      if (args[0] is Map) {
        final m = Map<String, dynamic>.from(args[0] as Map);
        id = '${m['id'] ?? m['pluginId'] ?? m['packageName'] ?? ''}';
        route = '${m['route'] ?? ''}';
      } else {
        id = '${args[0]}';
      }
    }
    if (args.length > 1 && args[1] is Map) {
      final m = Map<String, dynamic>.from(args[1] as Map);
      if ('${m['route'] ?? ''}'.isNotEmpty) route = '${m['route']}';
    }
    if (id.isEmpty) throw Exception('未指定插件 ID');
    PluginModel? target;
    for (final p in CatalogService.instance.plugins) {
      if (p.id == id) {
        target = p;
        break;
      }
    }
    Map<String, dynamic>? record;
    for (final r in _store.installedPlugins) {
      if ('${r['id']}' == id) {
        record = r;
        break;
      }
    }
    final name = target?.name ?? '${record?['name'] ?? id}';
    if (record != null) {
      final dir = '${record['installDir'] ?? ''}';
      final entry = '${record['entry'] ?? ''}';
      if (dir.isNotEmpty && entry.isNotEmpty && await Directory(dir).exists()) {
        final manifest = record['manifest'] is Map
            ? Map<String, dynamic>.from(record['manifest'] as Map)
            : <String, dynamic>{};
        _pushRunner(id, name, dir, entry, manifest, route);
        return true;
      }
    }
    if (target != null && target.isAndroidWeb) {
      final result = await PluginRuntimeService.instance.installFromAsset(
        id: target.id,
        version: target.version,
        assetPath: 'assets/${target.packagePath}',
        sha256: target.sha256,
      );
      final manifest = Map<String, dynamic>.from(result.manifest);
      manifest.putIfAbsent('runtime', () => 'android-web');
      _store.markPluginInstalled(target.id, <String, dynamic>{
        'name': target.name,
        'version': target.version,
        'author': target.author,
        'categoryName': target.categoryName,
        'icon': target.icon,
        'size': target.size,
        'package': target.packagePath,
        'filePath': '',
        'sha256': target.sha256,
        'installDir': result.installDir,
        'entry': result.entry,
        'runnable': result.runnable,
        'manifest': manifest,
      });
      _pushRunner(target.id, target.name, result.installDir, result.entry, manifest, route);
      return true;
    }
    throw Exception('未安装或仅支持电脑端运行的插件：$id');
  }

  void _pushRunner(String id, String name, String dir, String entry,
      Map<String, dynamic> manifest, String route) {
    if (!mounted) return;
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => PluginRunnerPage(
        pluginId: id,
        name: name,
        installDir: dir,
        entry: entry,
        manifest: manifest,
        route: route,
      ),
    ));
  }

  // ---------------------------------------------------------------------------
  // HTTP / Cookie
  // ---------------------------------------------------------------------------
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
    headers.putIfAbsent(
      'User-Agent',
      () => 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
    );
    final disableJar = opts['disableCookieJar'] == true;
    if (!disableJar && !headers.keys.any((k) => k.toLowerCase() == 'cookie')) {
      final cookie = _cookieHeaderFor(uri);
      if (cookie.isNotEmpty) headers['Cookie'] = cookie;
    }
    final req = http.Request(method, uri);
    req.headers.addAll(headers);
    req.followRedirects = opts['followRedirects'] != false;
    req.maxRedirects = 5;
    if (method != 'GET' && method != 'HEAD') {
      if (opts['bodyBase64'] is String && '${opts['bodyBase64']}'.isNotEmpty) {
        req.bodyBytes = base64Decode('${opts['bodyBase64']}');
      } else if (opts['body'] != null) {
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
    }
    final timeoutMs = (opts['timeoutMs'] as num?)?.toInt() ?? 30000;
    final client = http.Client();
    try {
      final res = await client.send(req).timeout(Duration(milliseconds: timeoutMs));
      final bytes = await res.stream.toBytes();
      if (!disableJar) _storeCookies(uri, res.headers);
      final respHeaders = <String, String>{};
      res.headers.forEach((k, v) => respHeaders[k] = v);
      if ('${opts['responseType'] ?? ''}'.toLowerCase() == 'arraybuffer') {
        return <String, dynamic>{
          'status': res.statusCode,
          'headers': respHeaders,
          'body': base64Encode(bytes),
          'base64': true,
        };
      }
      return <String, dynamic>{
        'status': res.statusCode,
        'headers': respHeaders,
        'body': utf8.decode(bytes, allowMalformed: true),
      };
    } finally {
      client.close();
    }
  }

  String _cookieHeaderFor(Uri uri) {
    final host = uri.host.toLowerCase();
    final parts = host.split('.');
    final values = <String>[];
    for (var i = 0; i < parts.length - 1; i++) {
      final key = parts.sublist(i).join('.');
      final jar = _cookieJar[key];
      if (jar == null) continue;
      jar.forEach((k, v) => values.add('$k=$v'));
    }
    return values.toSet().join('; ');
  }

  void _storeCookies(Uri uri, Map<String, String> headers) {
    final raw = headers['set-cookie'];
    if (raw == null || raw.isEmpty) return;
    final host = uri.host.toLowerCase();
    final jar = _cookieJar.putIfAbsent(host, () => <String, String>{});
    final parts = raw.split(RegExp(r",\s*(?=[A-Za-z0-9!#$%&'*+\-.^_`|~]+=)"));
    for (final part in parts) {
      final first = part.split(';').first.trim();
      final eq = first.indexOf('=');
      if (eq <= 0) continue;
      jar[first.substring(0, eq).trim()] = first.substring(eq + 1).trim();
    }
  }

  // ---------------------------------------------------------------------------
  // 下载
  // ---------------------------------------------------------------------------
  List<int> _decodeDataUrl(String dataUrl) {
    final comma = dataUrl.indexOf(',');
    if (comma < 0) throw Exception('无效的 data URL');
    final meta = dataUrl.substring(5, comma).toLowerCase();
    final payload = dataUrl.substring(comma + 1);
    if (meta.contains(';base64')) {
      return base64Decode(payload.replaceAll(RegExp(r'\s+'), ''));
    }
    return utf8.encode(Uri.decodeComponent(payload));
  }

  String _sanitizeFilename(String raw) {
    var name = raw.trim().replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    if (name.isEmpty) name = 'starbox_${DateTime.now().millisecondsSinceEpoch}';
    if (name.length > 120) {
      final dot = name.lastIndexOf('.');
      final ext = dot > 0 ? name.substring(dot) : '';
      name = name.substring(0, 100) + ext;
    }
    return name;
  }

  String _guessMime(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.mp4')) return 'video/mp4';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.m4a')) return 'audio/mp4';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.html')) return 'text/html';
    return 'application/octet-stream';
  }

  Future<Map<String, dynamic>> _saveToGallery(File file, String filename, String mime) async {
    final res = await _nativeInvoke('saveToGallery', <String, dynamic>{
      'filePath': file.path,
      'filename': filename,
      'mimeType': mime,
    });
    if (res is Map) return Map<String, dynamic>.from(res);
    return <String, dynamic>{'ok': false};
  }

  Map<String, dynamic> _completedDownload({
    required String id,
    required File file,
    required String filename,
    required bool wantGallery,
    Map<String, dynamic> gallery = const {},
  }) {
    final saved = wantGallery && gallery['ok'] == true;
    return <String, dynamic>{
      'ok': true,
      'id': id,
      'status': 'completed',
      'progress': 1.0,
      'progressPercent': 100,
      'received': file.existsSync() ? file.lengthSync() : 0,
      'total': file.existsSync() ? file.lengthSync() : 0,
      'filename': filename,
      'name': filename,
      'filePath': file.path,
      'path': file.path,
      'savedToGallery': saved,
      'contentUri': gallery['contentUri'] ?? '',
      'publicPath': gallery['publicPath'] ?? '下载/星匣工具箱/$filename',
      'location': gallery['location'] ?? '下载/星匣工具箱/$filename',
    };
  }

  Future<Map<String, dynamic>> _zcDownload(Map<String, dynamic> opts) async {
    final dir = await PluginRuntimeService.instance.downloadsDir();
    final dataUrl = '${opts['dataUrl'] ?? ''}'.trim();
    final url = '${opts['url'] ?? ''}'.trim();
    var rawName = '${opts['filename'] ?? opts['fileName'] ?? ''}'.trim();
    if (rawName.isEmpty && url.startsWith('http')) {
      try {
        rawName = Uri.parse(url).pathSegments.last;
      } catch (_) {}
    }
    final filename = _sanitizeFilename(rawName);
    final mime = '${opts['mimeType'] ?? opts['mime'] ?? _guessMime(filename)}';
    final saveTo = '${opts['saveTo'] ?? ''}'.toLowerCase();
    final wantGallery = opts['saveToGallery'] == true || saveTo == 'gallery' || saveTo == 'music';
    final file = File('${dir.path}${Platform.pathSeparator}$filename');
    final id = 'dl_${++_dlSeq}';
    if (dataUrl.startsWith('data:')) {
      final bytes = _decodeDataUrl(dataUrl);
      await file.writeAsBytes(bytes, flush: false);
      Map<String, dynamic> gallery = <String, dynamic>{};
      if (wantGallery) gallery = await _saveToGallery(file, filename, mime);
      final task = _completedDownload(id: id, file: file, filename: filename, wantGallery: wantGallery, gallery: gallery);
      _dlTasks[id] = task;
      return task;
    }
    if (opts['dataBase64'] != null && '${opts['dataBase64']}'.isNotEmpty) {
      final bytes = base64Decode('${opts['dataBase64']}');
      await file.writeAsBytes(bytes, flush: false);
      Map<String, dynamic> gallery = <String, dynamic>{};
      if (wantGallery) gallery = await _saveToGallery(file, filename, mime);
      final task = _completedDownload(id: id, file: file, filename: filename, wantGallery: wantGallery, gallery: gallery);
      _dlTasks[id] = task;
      return task;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      final task = <String, dynamic>{
        'ok': true,
        'id': id,
        'status': 'downloading',
        'progress': 0.0,
        'progressPercent': 0,
        'received': 0,
        'total': 0,
        'filename': filename,
        'name': filename,
        'filePath': file.path,
        'path': file.path,
        'savedToGallery': false,
      };
      _dlTasks[id] = task;
      _dlCancelled[id] = false;
      unawaited(_runHttpDownload(id, url, file, filename, mime, opts, wantGallery));
      return Map<String, dynamic>.from(task);
    }
    throw Exception('下载地址无效');
  }

  Future<void> _runHttpDownload(
    String id,
    String url,
    File file,
    String filename,
    String mime,
    Map<String, dynamic> opts,
    bool wantGallery,
  ) async {
    final client = http.Client();
    _dlClients[id] = client;
    final task = _dlTasks[id]!;
    File? partFile;
    IOSink? sink;
    try {
      final headers = <String, String>{};
      if (opts['headers'] is Map) {
        (opts['headers'] as Map).forEach((k, v) => headers['$k'] = '$v');
      }
      headers.putIfAbsent(
        'User-Agent',
        () => 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
      );
      final req = http.Request('GET', Uri.parse(url));
      req.headers.addAll(headers);
      req.followRedirects = true;
      req.maxRedirects = 5;
      final res = await client.send(req);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw Exception('下载失败：HTTP ${res.statusCode}');
      }
      final total = (res.contentLength != null && res.contentLength! > 0) ? res.contentLength! : 0;
      if (total > 0) task['total'] = total;
      partFile = File('${file.path}.part');
      sink = partFile.openWrite();
      var received = 0;
      var lastEmit = 0;
      await for (final chunk in res.stream) {
        if (_dlCancelled[id] == true) {
          try { await sink.flush(); } catch (_) {}
          try { await sink.close(); } catch (_) {}
          try { if (await partFile!.exists()) await partFile!.delete(); } catch (_) {}
          task['status'] = 'canceled';
          await _dispatchZcEvent('download', task);
          return;
        }
        sink.add(chunk);
        received += chunk.length;
        final now = DateTime.now().millisecondsSinceEpoch;
        if (now - lastEmit > 180) {
          lastEmit = now;
          task['received'] = received;
          task['progress'] = total > 0 ? received / total : 0.0;
          task['progressPercent'] = total > 0 ? ((received / total) * 100).round() : 0;
          await _dispatchZcEvent('download', <String, dynamic>{
            ...task,
            'status': 'running',
          });
        }
      }
      await sink.flush();
      await sink.close();
      sink = null;
      if (_dlCancelled[id] == true) {
        try { if (await partFile!.exists()) await partFile!.delete(); } catch (_) {}
        task['status'] = 'canceled';
        await _dispatchZcEvent('download', task);
        return;
      }
      if (await file.exists()) await file.delete();
      await partFile!.rename(file.path);
      partFile = null;
      Map<String, dynamic> gallery = <String, dynamic>{};
      if (wantGallery) gallery = await _saveToGallery(file, filename, mime);
      task['received'] = received;
      task['total'] = total > 0 ? total : received;
      task['progress'] = 1.0;
      task['progressPercent'] = 100;
      task['status'] = 'completed';
      task['savedToGallery'] = wantGallery && gallery['ok'] == true;
      task['contentUri'] = gallery['contentUri'] ?? '';
      task['publicPath'] = gallery['publicPath'] ?? '下载/星匣工具箱/$filename';
      task['location'] = gallery['location'] ?? '下载/星匣工具箱/$filename';
      await _dispatchZcEvent('download', task);
    } catch (e) {
      try { await sink?.close(); } catch (_) {}
      try { if (partFile != null && await partFile!.exists()) await partFile!.delete(); } catch (_) {}
      if (_dlCancelled[id] == true) {
        task['status'] = 'canceled';
      } else {
        task['status'] = 'failed';
        task['error'] = e.toString().replaceFirst('Exception: ', '');
      }
      await _dispatchZcEvent('download', task);
    } finally {
      _dlClients.remove(id);
      _dlCancelled.remove(id);
      client.close();
    }
  }

  // ---------------------------------------------------------------------------
  // 加密（红果短剧 App 注册/签名协议）
  // ---------------------------------------------------------------------------
  List<int> _hexToBytes(String input) {
    final s = input.replaceAll(RegExp(r'[^0-9a-fA-F]'), '');
    if (s.length.isOdd) throw Exception('无效的十六进制数据');
    final out = Uint8List(s.length ~/ 2);
    for (var i = 0; i < out.length; i++) {
      out[i] = int.parse(s.substring(i * 2, i * 2 + 2), radix: 16);
    }
    return out;
  }

  String _hexEncode(List<int> bytes) =>
      bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();

  String _zcCryptoHash(Map<String, dynamic> m) {
    final alg = '${m['algorithm'] ?? m['algo'] ?? 'SHA-256'}'
        .toUpperCase()
        .replaceAll('-', '')
        .replaceAll('_', '');
    final input = m['dataBase64'] != null
        ? base64Decode('${m['dataBase64']}')
        : utf8.encode('${m['data'] ?? m['text'] ?? ''}');
    dynamic digest;
    switch (alg) {
      case 'SHA512':
        digest = SHA512Digest();
        break;
      case 'SHA256':
        digest = SHA256Digest();
        break;
      case 'SHA1':
        digest = SHA1Digest();
        break;
      case 'MD5':
        digest = MD5Digest();
        break;
      default:
        throw Exception('不支持的哈希算法：$alg');
    }
    digest.update(input, 0, input.length);
    final out = Uint8List(digest.digestSize as int);
    digest.doFinal(out, 0);
    final output = '${m['output'] ?? 'base64'}'.toLowerCase();
    return output == 'hex' ? _hexEncode(out) : base64Encode(out);
  }

  String _zcCryptoGzip(Map<String, dynamic> m) {
    final input = m['dataBase64'] != null
        ? base64Decode('${m['dataBase64']}')
        : utf8.encode('${m['data'] ?? m['text'] ?? ''}');
    final out = ZLibCodec(gzip: true, level: 6).encode(input);
    final output = '${m['output'] ?? 'base64'}'.toLowerCase();
    return output == 'hex' ? _hexEncode(out) : base64Encode(out);
  }

  List<int> _paramBytes(Map<String, dynamic> m, String hexKey, String b64Key, String rawKey) {
    final hex = m[hexKey];
    if (hex is String && hex.trim().isNotEmpty) return _hexToBytes(hex);
    final b64 = m[b64Key];
    if (b64 is String && b64.trim().isNotEmpty) return base64Decode(b64);
    final raw = m[rawKey];
    if (raw is String && raw.isNotEmpty) return utf8.encode(raw);
    return <int>[];
  }

  Uint8List _zcAesCbc(bool encrypt, Map<String, dynamic> m) {
    final key = Uint8List.fromList(_paramBytes(m, 'keyHex', 'keyBase64', 'key'));
    final iv = Uint8List.fromList(_paramBytes(m, 'ivHex', 'ivBase64', 'iv'));
    final input = Uint8List.fromList(
        m['dataBase64'] != null ? base64Decode('${m['dataBase64']}') : utf8.encode('${m['data'] ?? ''}'));
    if (key.length != 16 && key.length != 24 && key.length != 32) {
      throw Exception('AES 密钥长度无效');
    }
    if (iv.length != 16) throw Exception('AES IV 长度无效');
    final cipher = CBCBlockCipher(AESEngine());
    cipher.init(encrypt, ParametersWithIV(KeyParameter(key), iv));
    const blockSize = 16;
    if (encrypt) {
      final padLen = blockSize - (input.length % blockSize);
      final padded = Uint8List(input.length + padLen);
      padded.setRange(0, input.length, input);
      for (var i = input.length; i < padded.length; i++) {
        padded[i] = padLen;
      }
      final out = Uint8List(padded.length);
      for (var offset = 0; offset < padded.length; offset += blockSize) {
        cipher.processBlock(padded, offset, out, offset);
      }
      return out;
    }
    if (input.length % blockSize != 0) throw Exception('AES 密文长度无效');
    final out = Uint8List(input.length);
    for (var offset = 0; offset < input.length; offset += blockSize) {
      cipher.processBlock(input, offset, out, offset);
    }
    final pad = out.isEmpty ? 0 : out.last;
    if (pad < 1 || pad > blockSize) throw Exception('AES 解密填充无效');
    return Uint8List.sublistView(out, 0, out.length - pad);
  }

  @override
  void dispose() {
    for (final id in _dlCancelled.keys.toList()) {
      _dlCancelled[id] = true;
    }
    for (final client in _dlClients.values.toList()) {
      try { client.close(); } catch (_) {}
    }
    _nativeInvoke('sensorStop');
    _nativeInvoke('decibelStop');
    _native.setMethodCallHandler(null);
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
                    Text(_error!,
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: StarBoxColors.muted, height: 1.6)),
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
                        ? '安卓 Web 插件运行中 · 已启用星匣原生桥接（网络/存储/下载/相册/剪贴板/传感器/手电筒/分贝）'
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
