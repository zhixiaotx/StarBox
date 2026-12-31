import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// 简单的本地设置存储：服务器地址、下载记录等。
class SettingsService {
  SettingsService._();
  static final SettingsService instance = SettingsService._();

  static const _kServerBase = 'starbox_server_base';
  static const _kDownloads = 'starbox_downloads';

  SharedPreferences? _prefs;

  Future<SharedPreferences> get _p async {
    _prefs ??= await SharedPreferences.getInstance();
    return _prefs!;
  }

  Future<String> getServerBase() async {
    final p = await _p;
    return p.getString(_kServerBase) ?? 'http://10.0.2.2:8787';
  }

  Future<void> setServerBase(String value) async {
    final p = await _p;
    await p.setString(_kServerBase, value.trim());
  }

  Future<List<Map<String, dynamic>>> getDownloadRecords() async {
    final p = await _p;
    final raw = p.getStringList(_kDownloads) ?? const [];
    final out = <Map<String, dynamic>>[];
    for (final item in raw) {
      try {
        final decoded = jsonDecode(item);
        if (decoded is Map) out.add(Map<String, dynamic>.from(decoded));
      } catch (_) {
        // 忽略损坏记录
      }
    }
    return out;
  }

  Future<void> saveDownloadRecords(List<Map<String, dynamic>> records) async {
    final p = await _p;
    await p.setStringList(_kDownloads, records.map((e) => jsonEncode(e)).toList());
  }
}
