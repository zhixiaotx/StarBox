import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import '../models/plugin.dart';
import 'settings_service.dart';

class DownloadTask {
  final String pluginId;
  final String name;
  final String version;
  final String url;
  double received;
  double total;
  String status; // pending / downloading / completed / error
  String error;
  String savePath;
  int updatedAt;

  DownloadTask({
    required this.pluginId,
    required this.name,
    required this.version,
    required this.url,
    this.received = 0,
    this.total = 0,
    this.status = 'pending',
    this.error = '',
    this.savePath = '',
    this.updatedAt = 0,
  });

  double get percent {
    if (status == 'completed') return 1;
    if (total <= 0) return 0;
    return (received / total).clamp(0.0, 1.0);
  }

  bool get active => status == 'pending' || status == 'downloading';

  Map<String, dynamic> toRecord() => {
        'pluginId': pluginId,
        'name': name,
        'version': version,
        'path': savePath,
        'size': received.toInt(),
        'time': updatedAt,
      };
}

/// 插件包下载管理：通过 HTTP 流式下载 .zpk 到应用文档目录并记录历史。
class DownloadService extends ChangeNotifier {
  DownloadService._();
  static final DownloadService instance = DownloadService._();

  final Map<String, DownloadTask> tasks = {};
  final Map<String, http.Client> _clients = {};
  List<Map<String, dynamic>> history = [];
  bool _historyLoaded = false;

  Future<void> ensureHistory() async {
    if (_historyLoaded) return;
    _historyLoaded = true;
    history = await SettingsService.instance.getDownloadRecords();
    notifyListeners();
  }

  List<DownloadTask> get all => tasks.values.toList()..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));

  Future<Directory> downloadDir() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}${Platform.pathSeparator}星匣工具箱${Platform.pathSeparator}zpk');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<void> start(PluginModel plugin, String serverBase) async {
    final existing = tasks[plugin.id];
    if (existing != null && existing.active) return;
    final base = serverBase.trim().replaceAll(RegExp(r'/+$'), '');
    if (base.isEmpty) {
      _setError(plugin, '请先在「我的 → 服务器地址」设置插件服务器地址');
      return;
    }
    final url = '$base/market/zpk/${plugin.packageName}';
    final task = DownloadTask(
      pluginId: plugin.id,
      name: plugin.name,
      version: plugin.version,
      url: url,
      total: plugin.size.toDouble(),
      updatedAt: DateTime.now().millisecondsSinceEpoch,
    );
    tasks[plugin.id] = task;
    notifyListeners();

    final client = http.Client();
    _clients[plugin.id] = client;
    IOSink? sink;
    File? partFile;
    try {
      task.status = 'downloading';
      notifyListeners();
      final req = http.Request('GET', Uri.parse(url));
      final res = await client.send(req).timeout(const Duration(seconds: 20));
      if (res.statusCode != 200) throw HttpException('服务器返回 HTTP ${res.statusCode}');
      if (res.contentLength > 0) task.total = res.contentLength.toDouble();

      final dir = await downloadDir();
      final file = File('${dir.path}${Platform.pathSeparator}${plugin.packageName}');
      partFile = File('${file.path}.part');
      sink = partFile.openWrite();
      int lastNotify = 0;
      await for (final chunk in res.stream) {
        sink.add(chunk);
        task.received += chunk.length;
        final now = DateTime.now().millisecondsSinceEpoch;
        if (now - lastNotify > 150) {
          lastNotify = now;
          task.updatedAt = now;
          notifyListeners();
        }
      }
      await sink.flush();
      await sink.close();
      sink = null;
      if (await file.exists()) await file.delete();
      await partFile.rename(file.path);
      partFile = null;
      if (task.total <= 0) task.total = task.received;
      task.savePath = file.path;
      task.status = 'completed';
      task.updatedAt = DateTime.now().millisecondsSinceEpoch;
      history.removeWhere((e) => e['pluginId'] == plugin.id);
      history.insert(0, task.toRecord());
      await SettingsService.instance.saveDownloadRecords(history);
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
      task.status = 'error';
      task.error = err.toString();
      task.updatedAt = DateTime.now().millisecondsSinceEpoch;
      notifyListeners();
    } finally {
      _clients.remove(plugin.id)?.close();
    }
  }

  void cancel(String pluginId) {
    _clients.remove(pluginId)?.close();
    final task = tasks[pluginId];
    if (task != null && task.active) {
      task.status = 'error';
      task.error = '已取消';
      task.updatedAt = DateTime.now().millisecondsSinceEpoch;
      notifyListeners();
    }
  }

  void _setError(PluginModel plugin, String message) {
    tasks[plugin.id] = DownloadTask(
      pluginId: plugin.id,
      name: plugin.name,
      version: plugin.version,
      url: '',
      status: 'error',
      error: message,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
    );
    notifyListeners();
  }

  Future<void> clearHistory() async {
    history = [];
    await SettingsService.instance.saveDownloadRecords([]);
    notifyListeners();
  }

  String encodeRecord(Map<String, dynamic> record) => jsonEncode(record);
}
