import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:http/http.dart' as http;

import '../models/plugin.dart';
import 'settings_service.dart';

/// 插件目录服务：默认读取随包内置的 assets/catalog.json，也可以从本地服务器刷新。
class CatalogService extends ChangeNotifier {
  CatalogService._();
  static final CatalogService instance = CatalogService._();

  List<PluginModel> plugins = [];
  List<CategoryModel> categories = [];
  String source = '内置目录';
  bool loading = false;

  Future<void> load({bool preferRemote = true}) async {
    loading = true;
    notifyListeners();
    bool loadedRemote = false;
    if (preferRemote) {
      loadedRemote = await _tryLoadRemote();
    }
    if (!loadedRemote) {
      await _loadBundled();
    }
    loading = false;
    notifyListeners();
  }

  Future<void> _loadBundled() async {
    try {
      final raw = await rootBundle.loadString('assets/catalog.json');
      _apply(jsonDecode(raw) as Map<String, dynamic>);
      source = '内置目录';
    } catch (_) {
      plugins = [];
      categories = [];
      source = '目录加载失败';
    }
  }

  Future<bool> _tryLoadRemote() async {
    try {
      final base = await SettingsService.instance.getServerBase();
      if (base.isEmpty) return false;
      final uri = Uri.parse('${base.replaceAll(RegExp(r'/+$'), '')}/market/catalog.json');
      final res = await http.get(uri).timeout(const Duration(seconds: 4));
      if (res.statusCode != 200) return false;
      _apply(jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>);
      source = '在线目录';
      return true;
    } catch (_) {
      return false;
    }
  }

  void _apply(Map<String, dynamic> data) {
    plugins = (data['plugins'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => PluginModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
    categories = (data['categories'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => CategoryModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  List<PluginModel> featured() {
    final list = plugins.where((p) => p.featured || p.id == 'com.mysph.sphdl').toList();
    list.sort((a, b) {
      final aw = a.id == 'com.mysph.sphdl' ? 1000000 : a.sortWeight;
      final bw = b.id == 'com.mysph.sphdl' ? 1000000 : b.sortWeight;
      return bw.compareTo(aw);
    });
    if (list.length >= 8) return list.sublist(0, 8);
    final ids = list.map((e) => e.id).toSet();
    final rest = plugins.where((p) => !ids.contains(p.id)).toList()
      ..sort((a, b) => b.downloads.compareTo(a.downloads));
    return [...list, ...rest].take(8).toList();
  }
}
