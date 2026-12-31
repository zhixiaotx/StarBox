import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:path_provider/path_provider.dart';

import 'store_service.dart';

class PluginInstallResult {
  final String installDir;
  final String entry;
  final bool runnable;
  final Map<String, dynamic> manifest;

  const PluginInstallResult({
    required this.installDir,
    required this.entry,
    required this.runnable,
    required this.manifest,
  });
}

/// 安卓端插件安装与运行服务：
/// - 校验并解压 .zpk（ZIP）插件包到应用文档目录；
/// - 解析 manifest.json 并定位插件界面入口；
/// - 启动本地回环 HTTP 服务承载插件界面并注入宿主桥接脚本。
class PluginRuntimeService {
  PluginRuntimeService._();

  static final PluginRuntimeService instance = PluginRuntimeService._();

  Future<Directory> pluginsRoot() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory(
        '${docs.path}${Platform.pathSeparator}星匣工具箱${Platform.pathSeparator}plugins');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<Directory> pluginDir(String id, String version) async {
    final root = await pluginsRoot();
    final safeId = id.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final safeVer = version.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final dir = Directory(
        '${root.path}${Platform.pathSeparator}$safeId${Platform.pathSeparator}$safeVer');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<Directory> downloadsDir() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory(
        '${docs.path}${Platform.pathSeparator}星匣工具箱${Platform.pathSeparator}downloads');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<PluginInstallResult> installFromAsset({
    required String id,
    required String version,
    required String assetPath,
    required String sha256,
  }) async {
    final data = await rootBundle.load(assetPath);
    final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
    final expected = sha256.trim().toLowerCase();
    if (expected.isNotEmpty && StoreService.sha256Bytes(bytes) != expected) {
      throw Exception('内置插件包校验失败');
    }
    final docs = await getApplicationDocumentsDirectory();
    final zpkDir = Directory(
        '${docs.path}${Platform.pathSeparator}星匣工具箱${Platform.pathSeparator}zpk');
    if (!await zpkDir.exists()) await zpkDir.create(recursive: true);
    final safeId = id.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final safeVer = version.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final file = File('${zpkDir.path}${Platform.pathSeparator}$safeId-$safeVer.zpk');
    await file.writeAsBytes(bytes, flush: false);
    return installFromZpK(
      id: id,
      version: version,
      zpkPath: file.path,
      meta: <String, dynamic>{'sha256': expected},
    );
  }

  Future<PluginInstallResult> installFromZpK({
    required String id,
    required String version,
    required String zpkPath,
    Map<String, dynamic> meta = const {},
  }) async {
    final file = File(zpkPath);
    if (!await file.exists()) throw Exception('插件包文件不存在：$zpkPath');
    final bytes = await file.readAsBytes();
    if (bytes.length < 22) throw Exception('插件包不是有效的 ZIP 文件');
    final expected = (meta['sha256'] ?? '').toString().trim().toLowerCase();
    if (expected.isNotEmpty) {
      final actual = StoreService.sha256Bytes(bytes);
      if (actual != expected) throw Exception('插件包 sha256 校验失败，请重新下载');
    }
    final dir = await pluginDir(id, version);
    if (await dir.exists()) await dir.delete(recursive: true);
    await dir.create(recursive: true);
    await _extractZip(bytes, dir);
    Map<String, dynamic> manifest = <String, dynamic>{};
    final manifestFile = File('${dir.path}${Platform.pathSeparator}manifest.json');
    if (await manifestFile.exists()) {
      try {
        final parsed = jsonDecode(await manifestFile.readAsString());
        if (parsed is Map) manifest = Map<String, dynamic>.from(parsed);
      } catch (_) {
        manifest = <String, dynamic>{};
      }
    }
    final entry = _pickEntry(dir, manifest);
    return PluginInstallResult(
      installDir: dir.path,
      entry: entry,
      runnable: entry.isNotEmpty,
      manifest: manifest,
    );
  }

  Future<void> removeInstallDir(String? installDir) async {
    if (installDir == null || installDir.trim().isEmpty) return;
    try {
      final dir = Directory(installDir);
      if (await dir.exists()) await dir.delete(recursive: true);
    } catch (_) {}
  }

  String _pickEntry(Directory dir, Map<String, dynamic> manifest) {
    final candidates = <String>[];
    final entry = manifest['entry'];
    if (entry is String && entry.trim().isNotEmpty) candidates.add(entry.trim());
    final page = manifest['page'];
    if (page is String && page.trim().isNotEmpty) candidates.add(page.trim());
    final ui = manifest['ui'];
    if (ui is Map) {
      final panel = ui['panel'];
      if (panel is Map && panel['entry'] is String) {
        candidates.add((panel['entry'] as String).trim());
      }
    }
    candidates.addAll(<String>[
      'ui/index.html',
      'ui/index.htm',
      'panel.html',
      'index.html',
      'ui/panel.html',
    ]);
    for (final raw in candidates) {
      final rel = raw.replaceAll('\\', '/').replaceFirst(RegExp(r'^/+'), '');
      if (rel.isEmpty) continue;
      final file = File('${dir.path}${Platform.pathSeparator}${rel.replaceAll('/', Platform.pathSeparator)}');
      if (file.existsSync()) return rel;
    }
    return '';
  }

  Future<void> _extractZip(Uint8List bytes, Directory dest) async {
    var eocd = -1;
    final minStart = bytes.length - 22 - 65536;
    for (var i = bytes.length - 22; i >= 0 && i >= minStart; i--) {
      if (_u32(bytes, i) == 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw Exception('插件包 ZIP 结构损坏（未找到目录结尾）');
    final total = _u16(bytes, eocd + 10);
    var offset = _u32(bytes, eocd + 16);
    for (var idx = 0; idx < total; idx++) {
      if (offset + 46 > bytes.length || _u32(bytes, offset) != 0x02014b50) break;
      final method = _u16(bytes, offset + 10);
      final compSize = _u32(bytes, offset + 20);
      final nameLen = _u16(bytes, offset + 28);
      final extraLen = _u16(bytes, offset + 30);
      final commentLen = _u16(bytes, offset + 32);
      final localOff = _u32(bytes, offset + 42);
      final nameStart = offset + 46;
      if (nameStart + nameLen > bytes.length) break;
      final rawName = utf8.decode(bytes.sublist(nameStart, nameStart + nameLen), allowMalformed: true);
      offset = nameStart + nameLen + extraLen + commentLen;
      final name = rawName.replaceAll('\\', '/');
      if (name.endsWith('/')) continue;
      if (name.startsWith('/') || name.contains('..') || name.contains(':')) continue;
      final parts = name.split('/').where((p) => p.isNotEmpty && p != '.').toList();
      if (parts.isEmpty) continue;
      if (localOff + 30 > bytes.length || _u32(bytes, localOff) != 0x04034b50) continue;
      final lNameLen = _u16(bytes, localOff + 26);
      final lExtraLen = _u16(bytes, localOff + 28);
      final dataStart = localOff + 30 + lNameLen + lExtraLen;
      if (dataStart + compSize > bytes.length) continue;
      final raw = bytes.sublist(dataStart, dataStart + compSize);
      List<int> out;
      if (method == 0) {
        out = raw;
      } else if (method == 8) {
        out = ZLibCodec(raw: true).decode(raw);
      } else {
        continue;
      }
      final target = File(
          '${dest.path}${Platform.pathSeparator}${parts.join(Platform.pathSeparator)}');
      await target.parent.create(recursive: true);
      await target.writeAsBytes(out, flush: false);
    }
  }

  int _u16(Uint8List b, int o) => (b[o] | (b[o + 1] << 8)) & 0xFFFF;

  int _u32(Uint8List b, int o) =>
      (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) & 0xFFFFFFFF;
}

class PluginHostServer {
  final HttpServer _server;
  final Directory rootDir;
  final String entryRel;
  final String pluginId;
  final String runtime;

  PluginHostServer._(this._server, this.rootDir, this.entryRel, this.pluginId, this.runtime);

  int get port => _server.port;

  String get url {
    final encoded = entryRel.split('/').map(Uri.encodeComponent).join('/');
    return 'http://127.0.0.1:$port/$encoded';
  }

  static Future<PluginHostServer> start({
    required String pluginId,
    required Directory rootDir,
    required String entryRel,
    String runtime = '',
  }) async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final host = PluginHostServer._(server, rootDir, entryRel, pluginId, runtime);
    server.listen((req) async {
      await host._handle(req);
    });
    return host;
  }

  Future<void> dispose() async {
    try {
      await _server.close(force: true);
    } catch (_) {}
  }

  Future<void> _handle(HttpRequest req) async {
    try {
      final segments = req.uri.pathSegments.where((s) => s.isNotEmpty).toList();
      final rel = segments.isEmpty ? entryRel : segments.join('/');
      if (rel == '__starbox_bridge.js') {
        _send(req, 'application/javascript; charset=utf-8', utf8.encode(_bridgeScript()));
        return;
      }
      if (rel == '__zc_host.js') {
        _send(req, 'application/javascript; charset=utf-8', utf8.encode(_zcBridgeScript()));
        return;
      }
      final parts = rel.split('/').where((p) => p.isNotEmpty && p != '.').toList();
      if (parts.isEmpty || parts.any((p) => p == '..' || p.contains(':'))) {
        req.response.statusCode = 400;
        await req.response.close();
        return;
      }
      final file = File(
          '${rootDir.path}${Platform.pathSeparator}${parts.join(Platform.pathSeparator)}');
      if (!await file.exists()) {
        req.response.statusCode = 404;
        req.response.write('Not Found');
        await req.response.close();
        return;
      }
      final bytes = await file.readAsBytes();
      if (rel == entryRel) {
        var html = utf8.decode(bytes, allowMalformed: true);
        final inject = runtime == 'android-web'
            ? '<script src="/__zc_host.js"></script>'
            : '<script src="/__starbox_bridge.js"></script>';
        final head = RegExp(r'<head[^>]*>', caseSensitive: false).firstMatch(html);
        if (head != null) {
          html = html.substring(0, head.end) + '\n' + inject + '\n' + html.substring(head.end);
        } else {
          html = '$inject\n$html';
        }
        _send(req, 'text/html; charset=utf-8', utf8.encode(html));
        return;
      }
      _send(req, _mime(rel), bytes);
    } catch (_) {
      try {
        req.response.statusCode = 500;
        await req.response.close();
      } catch (_) {}
    }
  }

  void _send(HttpRequest req, String mime, List<int> bytes) {
    req.response.statusCode = 200;
    req.response.headers.set('Content-Type', mime);
    req.response.headers.set('Cache-Control', 'no-store');
    req.response.add(bytes);
    req.response.close();
  }

  String _mime(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html; charset=utf-8';
    if (lower.endsWith('.js')) return 'application/javascript; charset=utf-8';
    if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
    if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.woff2')) return 'font/woff2';
    if (lower.endsWith('.woff')) return 'font/woff';
    if (lower.endsWith('.ttf')) return 'font/ttf';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.mp4')) return 'video/mp4';
    return 'application/octet-stream';
  }

  String _zcBridgeScript() {
    final idJson = jsonEncode(pluginId);
    return '''
(function () {
  'use strict';
  var PLUGIN_ID = $idJson;
  var seq = 0;
  var pending = {};
  window.__zcHostResolve = function (msg) {
    if (!msg || !msg.id) return;
    var p = pending[msg.id];
    if (!p) return;
    delete pending[msg.id];
    if (msg.ok) p.resolve(msg.data);
    else p.reject(new Error(msg.error || 'ZCAndroid error'));
  };
  window.__zcHostDispatchEvent = function (eventName, detail) {
    try {
      window.dispatchEvent(new CustomEvent('zcandroid:' + eventName, { detail: detail }));
    } catch (e) {}
  };
  function invoke(method, args) {
    return new Promise(function (resolve, reject) {
      var id = 'zc_' + (++seq);
      pending[id] = { resolve: resolve, reject: reject };
      try {
        if (!window.ZCAndroidHost || !window.ZCAndroidHost.postMessage) {
          throw new Error('ZCAndroid host channel unavailable');
        }
        window.ZCAndroidHost.postMessage(JSON.stringify({ id: id, method: method, args: args || [] }));
      } catch (e) {
        delete pending[id];
        reject(e);
      }
    });
  }
  function bind(method, ns, name) {
    ns[name] = function () { return invoke(method, Array.prototype.slice.call(arguments)); };
  }
  var Z = {};
  Z.storage = {};
  bind('storage.get', Z.storage, 'get');
  bind('storage.set', Z.storage, 'set');
  bind('storage.remove', Z.storage, 'remove');
  Z.http = {};
  bind('http.request', Z.http, 'request');
  function downloadFn() { return invoke('download.start', Array.prototype.slice.call(arguments)); }
  downloadFn.start = function () { return invoke('download.start', Array.prototype.slice.call(arguments)); };
  downloadFn.saveToGallery = function () { return invoke('download.saveToGallery', Array.prototype.slice.call(arguments)); };
  downloadFn.cancel = function () { return invoke('download.cancel', Array.prototype.slice.call(arguments)); };
  downloadFn.openLocation = function () { return invoke('download.openLocation', Array.prototype.slice.call(arguments)); };
  Z.download = downloadFn;
  Z.app = {};
  bind('app.toast', Z.app, 'toast');
  bind('app.copy', Z.app, 'copy');
  bind('app.readClipboard', Z.app, 'readClipboard');
  bind('app.getSharedText', Z.app, 'getSharedText');
  bind('app.openPlugin', Z.app, 'openPlugin');
  Z.device = {};
  bind('device.info', Z.device, 'info');
  bind('device.clipboardSet', Z.device, 'clipboardSet');
  bind('device.clipboardGet', Z.device, 'clipboardGet');
  Z.toast = function (t) { return invoke('app.toast', [String(t)]); };
  Z.copy = function (t) { return invoke('app.copy', [String(t)]); };
  window.ZCAndroid = Z;
  window.ZC = Z;
})();
''';
  }

  String _bridgeScript() {
    final idJson = jsonEncode(pluginId);
    return '''
(function () {
  'use strict';
  var PLUGIN_ID = $idJson;
  var seq = 0;
  var pending = {};
  var listeners = {};
  window.__starboxResolve = function (id, res) {
    var resolve = pending[id];
    if (resolve) {
      delete pending[id];
      resolve(res);
    }
  };
  window.__starboxEmit = function (type, data) {
    var set = listeners[String(type)];
    if (!set) return;
    Object.keys(set).forEach(function (k) {
      try { set[k](data); } catch (e) { console.error('[starbox] event handler error', e); }
    });
  };
  window.__kitBridge = {
    id: PLUGIN_ID,
    invoke: function (name, payload) {
      return new Promise(function (resolve) {
        var reqId = PLUGIN_ID + ':' + (++seq) + ':' + Date.now();
        pending[reqId] = resolve;
        try {
          if (!window.StarBoxHost || !window.StarBoxHost.postMessage) {
            throw new Error('安卓宿主桥接尚未就绪');
          }
          window.StarBoxHost.postMessage(JSON.stringify({
            id: reqId,
            name: String(name),
            payload: payload === undefined ? {} : payload
          }));
        } catch (e) {
          delete pending[reqId];
          resolve({ ok: false, error: String((e && e.message) || e), code: 'ANDROID_BRIDGE_ERROR' });
        }
      });
    },
    on: function (type, fn) {
      if (typeof fn !== 'function') return function () {};
      var key = String(type);
      if (!listeners[key]) listeners[key] = {};
      var token = 'l' + (++seq);
      listeners[key][token] = fn;
      return function () {
        if (listeners[key]) delete listeners[key][token];
      };
    }
  };
  window.starboxAndroid = { pluginId: PLUGIN_ID, platform: 'android' };
})();
''';
  }
}
