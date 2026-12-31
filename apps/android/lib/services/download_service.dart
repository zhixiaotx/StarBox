import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import '../models/plugin.dart';
import 'plugin_runtime_service.dart';
import 'store_service.dart';

/// 统一下载任务：支持插件包（.zpk）与组件包，带进度、暂停、继续、重试、取消、移除。
class DownloadTask {
  final String id;
  final String kind; // plugin / component
  final String itemId;
  final String name;
  final String version;
  final String url;
  final String filename;
  final Map<String, dynamic> meta;
  double received;
  double total;
  String status; // pending / downloading / paused / completed / cancelled / error
  String error;
  String savePath;
  int updatedAt;
  int createdAt;
  bool paused;
  bool cancelled;

  DownloadTask({
    required this.id,
    required this.kind,
    required this.itemId,
    required this.name,
    required this.version,
    required this.url,
    required this.filename,
    this.meta = const {},
    this.received = 0,
    this.total = 0,
    this.status = 'pending',
    this.error = '',
    this.savePath = '',
    this.updatedAt = 0,
    this.createdAt = 0,
    this.paused = false,
    this.cancelled = false,
  });

  double get percent {
    if (status == 'completed') return 1;
    if (total <= 0) return 0;
    return (received / total).clamp(0.0, 1.0);
  }

  bool get active => status == 'pending' || status == 'downloading';
  bool get unfinished => active || status == 'paused';

  String get sizeText {
    String fmt(double v) {
      if (v < 1024) return '${v.toStringAsFixed(0)} B';
      if (v < 1024 * 1024) return '${(v / 1024).toStringAsFixed(1)} KB';
      return '${(v / 1024 / 1024).toStringAsFixed(2)} MB';
    }

    if (total > 0) return '${fmt(received)} / ${fmt(total)}';
    return received > 0 ? fmt(received) : '—';
  }
}

/// 下载管理：HTTP 流式下载到应用文档目录，并写入本地插件/组件记录。
class DownloadService extends ChangeNotifier {
  DownloadService._();
  static final DownloadService instance = DownloadService._();

  final Map<String, DownloadTask> tasks = {};
  final Map<String, http.Client> _clients = {};

  List<DownloadTask> get all =>
      tasks.values.toList()..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));

  int get activeCount => tasks.values.where((t) => t.unfinished).length;

  Future<Directory> _dir(String sub) async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory(
        '${docs.path}${Platform.pathSeparator}星匣工具箱${Platform.pathSeparator}$sub');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<Directory> pluginDir() => _dir('zpk');

  Future<Directory> componentDir() => _dir('components');

  String _base(String serverBase) => serverBase.trim().replaceAll(RegExp(r'/+$'), '');

  Future<void> start(PluginModel plugin, String serverBase) async {
    await startPlugin(
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      packageName: plugin.packageName,
      size: plugin.size,
      sha256: plugin.sha256,
      author: plugin.author,
      categoryName: plugin.categoryName,
      icon: plugin.icon,
      serverBase: serverBase,
    );
  }

  Future<void> startPlugin({
    required String id,
    required String name,
    required String version,
    required String packageName,
    required int size,
    required String serverBase,
    String sha256 = '',
    String author = '',
    String categoryName = '',
    String icon = '',
  }) async {
    final existing = tasks[id];
    if (existing != null && existing.unfinished) return;
    final base = _base(serverBase);
    final task = DownloadTask(
      id: id,
      kind: 'plugin',
      itemId: id,
      name: name,
      version: version,
      url: base.isEmpty ? '' : '$base/market/zpk/$packageName',
      filename: packageName,
      total: size.toDouble(),
      createdAt: DateTime.now().millisecondsSinceEpoch,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
      meta: {
        'name': name,
        'version': version,
        'author': author,
        'categoryName': categoryName,
        'icon': icon,
        'size': size,
        'sha256': sha256,
      },
    );
    if (base.isEmpty) {
      task.status = 'error';
      task.error = '请先在「设置与诊断」配置插件服务器地址';
    }
    tasks[id] = task;
    notifyListeners();
    if (task.url.isNotEmpty) _spawn(task);
  }

  Future<void> startComponent({
    required String serverBase,
    required Map<String, dynamic> component,
    required Map<String, dynamic> versionInfo,
  }) async {
    final id = 'comp_${component['id']}';
    final existing = tasks[id];
    if (existing != null && existing.unfinished) return;
    final base = _base(serverBase);
    final pkg = (versionInfo['package'] ?? '').toString().trim();
    final executable = (versionInfo['executable'] ?? 'component.bin').toString();
    final absolutePkg = RegExp(r'^https?://', caseSensitive: false).hasMatch(pkg);
    final downloadUrl = absolutePkg
        ? pkg
        : ((base.isEmpty || pkg.isEmpty) ? '' : '$base/components/$pkg');
    final task = DownloadTask(
      id: id,
      kind: 'component',
      itemId: '${component['id']}',
      name: '${component['name'] ?? component['id']}',
      version: '${versionInfo['version'] ?? ''}',
      url: downloadUrl,
      filename: executable.split('/').last,
      total: ((versionInfo['size'] as num?)?.toDouble()) ?? 0,
      createdAt: DateTime.now().millisecondsSinceEpoch,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
      meta: {
        'name': '${component['name'] ?? component['id']}',
        'version': '${versionInfo['version'] ?? ''}',
        'executable': executable,
        'size': (versionInfo['size'] as num?)?.toInt() ?? 0,
        'sha256': '${versionInfo['sha256'] ?? ''}',
      },
    );
    if (!absolutePkg && base.isEmpty) {
      task.status = 'error';
      task.error = '请先在「设置与诊断」配置插件服务器地址';
    } else if (pkg.isEmpty) {
      task.status = 'error';
      task.error = '组件目录缺少下载路径';
    }
    tasks[id] = task;
    notifyListeners();
    if (task.url.isNotEmpty) _spawn(task);
  }

  Future<void> _spawn(DownloadTask task) async {
    task.paused = false;
    task.cancelled = false;
    task.error = '';
    task.received = 0;
    task.status = 'pending';
    task.updatedAt = DateTime.now().millisecondsSinceEpoch;
    notifyListeners();

    final client = http.Client();
    _clients[task.id] = client;
    IOSink? sink;
    File? partFile;
    try {
      task.status = 'downloading';
      notifyListeners();
      final res = await _sendWithRedirects(client, Uri.parse(task.url));
      if (res.statusCode != 200) throw HttpException('服务器返回 HTTP ${res.statusCode}');
      final contentLength = res.contentLength;
      if (contentLength != null && contentLength > 0) task.total = contentLength.toDouble();
      final dir = task.kind == 'component' ? await componentDir() : await pluginDir();
      final file = File('${dir.path}${Platform.pathSeparator}${task.filename}');
      partFile = File('${file.path}.part');
      sink = partFile.openWrite();
      var lastNotify = 0;
      await for (final chunk in res.stream) {
        if (task.paused || task.cancelled) {
          try {
            await sink!.flush();
          } catch (_) {}
          await sink!.close();
          sink = null;
          try {
            if (await partFile!.exists()) await partFile!.delete();
          } catch (_) {}
          partFile = null;
          task.status = task.paused ? 'paused' : 'cancelled';
          task.updatedAt = DateTime.now().millisecondsSinceEpoch;
          notifyListeners();
          return;
        }
        sink!.add(chunk);
        task.received += chunk.length;
        final nowMs = DateTime.now().millisecondsSinceEpoch;
        if (nowMs - lastNotify > 150) {
          lastNotify = nowMs;
          task.updatedAt = nowMs;
          notifyListeners();
        }
      }
      await sink!.flush();
      await sink!.close();
      sink = null;
      if (task.paused || task.cancelled) {
        try {
          if (await partFile!.exists()) await partFile!.delete();
        } catch (_) {}
        partFile = null;
        task.status = task.paused ? 'paused' : 'cancelled';
        task.updatedAt = DateTime.now().millisecondsSinceEpoch;
        notifyListeners();
        return;
      }
      final expectedSha = (task.meta['sha256'] ?? '').toString().trim().toLowerCase();
      if (expectedSha.isNotEmpty) {
        final actualSha = StoreService.sha256Bytes(await partFile!.readAsBytes());
        if (actualSha != expectedSha) {
          throw Exception('文件 sha256 校验失败，请重试');
        }
      }
      if (await file.exists()) await file.delete();
      await partFile!.rename(file.path);
      partFile = null;
      if (task.total <= 0) task.total = task.received;
      task.savePath = file.path;
      Map<String, dynamic> installInfo = <String, dynamic>{};
      if (task.kind == 'plugin') {
        final installed = await PluginRuntimeService.instance.installFromZpK(
          id: task.itemId,
          version: task.version,
          zpkPath: file.path,
          meta: task.meta,
        );
        installInfo = <String, dynamic>{
          'installDir': installed.installDir,
          'entry': installed.entry,
          'runnable': installed.runnable,
          'manifest': installed.manifest,
        };
      }
      task.status = 'completed';
      task.updatedAt = DateTime.now().millisecondsSinceEpoch;
      _onCompleted(task, installInfo);
      notifyListeners();
    } catch (err) {
      try {
        await sink?.close();
      } catch (_) {}
      if (partFile != null && await partFile.exists()) {
        try {
          await partFile.delete();
        } catch (_) {}
      }
      if (task.paused) {
        task.status = 'paused';
      } else if (task.cancelled) {
        task.status = 'cancelled';
      } else {
        task.status = 'error';
        task.error = err.toString();
      }
      task.updatedAt = DateTime.now().millisecondsSinceEpoch;
      notifyListeners();
    } finally {
      _clients.remove(task.id)?.close();
    }
  }

  Future<http.StreamedResponse> _sendWithRedirects(http.Client client, Uri uri) async {
    var current = uri;
    for (var i = 0; i < 6; i++) {
      final req = http.Request('GET', current);
      req.headers['User-Agent'] = 'StarBox-Android/1.0';
      final res = await client.send(req).timeout(const Duration(seconds: 30));
      if (res.statusCode == 301 || res.statusCode == 302 || res.statusCode == 303 || res.statusCode == 307 || res.statusCode == 308) {
        final location = res.headers['location'];
        try {
          await res.stream.drain<void>();
        } catch (_) {}
        if (location == null || location.trim().isEmpty) {
          throw HttpException('服务器返回重定向但缺少目标地址');
        }
        current = current.resolve(location.trim());
        continue;
      }
      return res;
    }
    throw HttpException('下载重定向次数过多');
  }

  void _onCompleted(DownloadTask task, [Map<String, dynamic> extra = const {}]) {
    final store = StoreService.instance;
    final meta = Map<String, dynamic>.from(task.meta);
    meta.addAll(extra);
    meta['filePath'] = task.savePath;
    if (task.kind == 'plugin') {
      store.markPluginInstalled(task.itemId, meta);
      store.log('插件安装完成：${task.name} v${task.version} -> ${task.savePath}');
    } else {
      store.markComponentDownloaded(task.itemId, meta);
      store.log('组件下载完成：${task.name} v${task.version} -> ${task.savePath}');
    }
  }

  void pause(String id) {
    final task = tasks[id];
    if (task == null || !task.active) return;
    task.paused = true;
    _clients.remove(id)?.close();
    task.status = 'paused';
    task.updatedAt = DateTime.now().millisecondsSinceEpoch;
    notifyListeners();
  }

  void resume(String id) {
    final task = tasks[id];
    if (task == null || task.status != 'paused') return;
    if (task.url.isEmpty) {
      task.status = 'error';
      task.error = '下载地址为空';
      notifyListeners();
      return;
    }
    _spawn(task);
  }

  void retry(String id) {
    final task = tasks[id];
    if (task == null) return;
    if (task.status != 'error' && task.status != 'cancelled') return;
    if (task.url.isEmpty) {
      task.error = '下载地址为空，请先在设置中配置服务器地址后重新下载';
      task.status = 'error';
      notifyListeners();
      return;
    }
    _spawn(task);
  }

  void cancel(String id) {
    final task = tasks[id];
    if (task == null) return;
    if (task.status == 'completed' || task.status == 'error' || task.status == 'cancelled') return;
    task.cancelled = true;
    task.paused = false;
    _clients.remove(id)?.close();
    task.status = 'cancelled';
    task.received = 0;
    task.updatedAt = DateTime.now().millisecondsSinceEpoch;
    notifyListeners();
  }

  void removeTask(String id) {
    final task = tasks[id];
    if (task != null && task.unfinished) cancel(id);
    tasks.remove(id);
    notifyListeners();
  }

  void clearFinished() {
    tasks.removeWhere((_, t) => !t.unfinished);
    notifyListeners();
  }

  void clearAll() {
    for (final id in tasks.keys.toList()) {
      if (tasks[id]!.unfinished) cancel(id);
    }
    tasks.clear();
    notifyListeners();
  }
}
