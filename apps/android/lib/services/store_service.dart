import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 星匣工具箱安卓端本地数据服务
/// 与电脑端 / 网页端保持同一套功能矩阵：账号工作台、插件/组件记录、应用中心、
/// 本地账户与会员、卡密、邀请、聊天室、公告需求反馈、宠物与诊断日志。
class StoreService extends ChangeNotifier {
  StoreService._();
  static final StoreService instance = StoreService._();
  factory StoreService() => instance;

  static const String prefKey = 'starbox.android.v1';
  static const String appVersion = '1.0.0';
  static const String defaultServerBase = 'https://zhixiaotx.github.io/StarBox';

  static const List<Map<String, dynamic>> platformPresets = [
    {'id': 'custom', 'name': '自定义任意网站', 'tag': '自定义', 'url': 'https://www.baidu.com', 'loginUrl': 'https://www.baidu.com', 'domainKey': '', 'iconColor': '#6366f1', 'iconEmoji': '🌐'},
    {'id': 'fanqievideo', 'name': '番茄短剧/视频创作者中心', 'tag': '番茄短剧', 'url': 'https://pugc.yueduwuxian.com/fqvideo/home', 'loginUrl': 'https://pugc.yueduwuxian.com/fqvideo/home', 'domainKey': 'yueduwuxian.com', 'iconColor': '#ef4444', 'iconEmoji': '🍅'},
    {'id': 'douyin_creator', 'name': '抖音创作者服务平台', 'tag': '抖音', 'url': 'https://creator.douyin.com/', 'loginUrl': 'https://creator.douyin.com/', 'domainKey': 'douyin.com', 'iconColor': '#10b981', 'iconEmoji': '🎵'},
    {'id': 'kuaishou_creator', 'name': '快手创作者服务平台', 'tag': '快手', 'url': 'https://cp.kuaishou.com/profile', 'loginUrl': 'https://cp.kuaishou.com/', 'domainKey': 'kuaishou.com', 'iconColor': '#f59e0b', 'iconEmoji': '⚡'},
    {'id': 'channels_weixin', 'name': '微信视频号助手', 'tag': '视频号', 'url': 'https://channels.weixin.qq.com/', 'loginUrl': 'https://channels.weixin.qq.com/', 'domainKey': 'weixin.qq.com', 'iconColor': '#07c160', 'iconEmoji': '💬'},
    {'id': 'xiaohongshu_creator', 'name': '小红书创作者服务平台', 'tag': '小红书', 'url': 'https://creator.xiaohongshu.com/login', 'loginUrl': 'https://creator.xiaohongshu.com/login', 'domainKey': 'xiaohongshu.com', 'iconColor': '#ff2442', 'iconEmoji': '📕'},
    {'id': 'bilibili_creator', 'name': 'Bilibili 创作中心', 'tag': 'B站', 'url': 'https://member.bilibili.com/platform/home', 'loginUrl': 'https://passport.bilibili.com/login', 'domainKey': 'bilibili.com', 'iconColor': '#00aeec', 'iconEmoji': '📺'},
    {'id': 'wechat_mp', 'name': '微信公众平台', 'tag': '公众号', 'url': 'https://mp.weixin.qq.com/', 'loginUrl': 'https://mp.weixin.qq.com/', 'domainKey': 'weixin.qq.com', 'iconColor': '#07c160', 'iconEmoji': '🟢'},
    {'id': 'zhihu_creator', 'name': '知乎创作者平台', 'tag': '知乎', 'url': 'https://www.zhihu.com/creator', 'loginUrl': 'https://www.zhihu.com/signin', 'domainKey': 'zhihu.com', 'iconColor': '#0066ff', 'iconEmoji': '💡'},
    {'id': 'baijiahao', 'name': '百度百家号创作者中心', 'tag': '百家号', 'url': 'https://baijiahao.baidu.com/builder/rc/home', 'loginUrl': 'https://baijiahao.baidu.com/', 'domainKey': 'baidu.com', 'iconColor': '#2932e1', 'iconEmoji': '🔷'},
    {'id': 'taobao_seller', 'name': '淘宝千牛/商家后台', 'tag': '千牛淘宝', 'url': 'https://myseller.taobao.com/', 'loginUrl': 'https://login.taobao.com/', 'domainKey': 'taobao.com', 'iconColor': '#ff5000', 'iconEmoji': '🛍️'}
  ];

  static const List<String> suggestedFieldsPreset = [
    '负责人', '账号密码', '粉丝数量', '账号等级', '提现支付宝', '收益状态',
    '备用邮箱', '实名信息', '代理IP/节点', '二次验证码(2FA)', '签约主体'
  ];

  List<String> get suggestedFields => suggestedFieldsPreset;

  static const List<Map<String, dynamic>> plans = [
    {'id': 'month', 'name': '月度会员', 'days': 30, 'price': 0, 'desc': '本地离线版全部功能，有效期 30 天'},
    {'id': 'quarter', 'name': '季度会员', 'days': 90, 'price': 0, 'desc': '本地离线版全部功能，有效期 90 天'},
    {'id': 'year', 'name': '年度会员', 'days': 365, 'price': 0, 'desc': '本地离线版全部功能，有效期 365 天'},
    {'id': 'lifetime', 'name': '永久会员', 'days': 36500, 'price': 0, 'desc': '本地离线版全部功能，长期有效'}
  ];

  static const List<Map<String, String>> localAnnouncements = [
    {'id': 'ann-001', 'tag': '公告', 'date': '2026-12-31', 'title': '星匣工具箱本地完整版上线', 'body': '多账号工作台、插件中心、组件中心、应用中心、下载中心、本地工具箱与个人中心已全部内置，三端功能一致，本地离线可用。'},
    {'id': 'ann-002', 'tag': '提示', 'date': '2026-12-31', 'title': '账号工作台使用指引', 'body': '添加账号后点开账号即可在内嵌浏览器中登录，登录完成可捕获 Cookie 或粘贴保存；也可以使用 Cookie 工具箱批量导出。'},
    {'id': 'ann-003', 'tag': '组件', 'date': '2026-12-31', 'title': '运行组件已提前下载到本地', 'body': 'FFmpeg、yt-dlp、QuickJS 等组件已随软件预先准备，在组件中心一键下载对应文件后，电脑端插件即可直接调用。'}
  ];

  static const String _cardAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  static const String _cardSalt = 'starbox-local-card-v1';
  static const Map<String, String> _cardPlanCodes = {'month': 'M', 'quarter': 'Q', 'year': 'Y', 'lifetime': 'L'};
  static const Map<String, String> _cardCodePlans = {'M': 'month', 'Q': 'quarter', 'Y': 'year', 'L': 'lifetime'};

  SharedPreferences? _prefs;
  final Random _rng = Random.secure();
  Map<String, dynamic> _data = _defaultData();
  bool _inited = false;

  Map<String, dynamic> get raw => _data;
  bool get inited => _inited;

  static Map<String, dynamic> _defaultData() {
    return {
      'accounts': <dynamic>[],
      'groups': [
        {'id': 'default', 'name': '默认分组', 'color': '#7c6cff', 'icon': '📁'}
      ],
      'customPlatforms': <dynamic>[],
      'fieldTemplates': <dynamic>[],
      'users': <dynamic>[],
      'currentUserId': '',
      'pet': {'enabled': false, 'style': 'star', 'name': '小星'},
      'device': {'id': '', 'name': 'Android 设备', 'platform': 'android'},
      'misc': {
        'readAnnouncements': <dynamic>[],
        'requests': <dynamic>[],
        'feedback': <dynamic>[],
        'chat': <dynamic>[],
        'apps': <dynamic>[]
      },
      'settings': {'mode': 'keeper', 'serverBase': defaultServerBase},
      'pluginSettings': <String, dynamic>{},
      'pluginKv': <String, dynamic>{},
      'installedPlugins': <dynamic>[],
      'downloadedComponents': <dynamic>[],
      'logs': <dynamic>[]
    };
  }

  Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
    try {
      final text = _prefs!.getString(prefKey);
      if (text != null && text.trim().isNotEmpty) {
        final parsed = jsonDecode(text);
        if (parsed is Map) {
          final base = _defaultData();
          parsed.forEach((k, v) => base[k.toString()] = v);
          _data = base;
        }
      }
    } catch (_) {
      _data = _defaultData();
    }
    _ensureShape();
    final settings = _data['settings'] as Map<String, dynamic>;
    final savedBase = _s(settings['serverBase']).trim();
    final legacyBases = <String>{
      '',
      'http://10.0.2.2:8787',
      'http://127.0.0.1:8787',
      'http://localhost:8787',
    };
    if (legacyBases.contains(savedBase) || legacyBases.contains(savedBase.replaceAll(RegExp(r'/+$'), ''))) {
      settings['serverBase'] = defaultServerBase;
      _data['settings'] = settings;
    }
    final dev = _data['device'] as Map<String, dynamic>;
    if ((dev['id'] ?? '').toString().isEmpty) {
      dev['id'] = 'and_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}_${_randomChars(6)}';
    }
    _inited = true;
    _write();
  }

  void _ensureShape() {
    final def = _defaultData();
    def.forEach((k, v) {
      if (!_data.containsKey(k) || _data[k] == null) {
        _data[k] = v;
      }
    });
    if ((_data['groups'] as List).isEmpty) {
      _data['groups'] = def['groups'];
    }
    final misc = _data['misc'] as Map<String, dynamic>;
    (def['misc'] as Map<String, dynamic>).forEach((k, v) {
      if (!misc.containsKey(k) || misc[k] == null) misc[k] = v;
    });
    final settings = _data['settings'] as Map<String, dynamic>;
    (def['settings'] as Map<String, dynamic>).forEach((k, v) {
      if (!settings.containsKey(k) || settings[k] == null) settings[k] = v;
    });
  }

  void _write() {
    final prefs = _prefs;
    if (prefs == null) return;
    prefs.setString(prefKey, jsonEncode(_data)).catchError((_) => false);
  }

  void _commit() {
    notifyListeners();
    _write();
  }

  // ---------------------------------------------------------------- 基础工具

  String _id(String prefix) => '${prefix}_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}_${_randomHex(6)}';

  String _randomHex(int len) {
    const chars = '0123456789abcdef';
    final sb = StringBuffer();
    for (var i = 0; i < len; i++) {
      sb.write(chars[_rng.nextInt(16)]);
    }
    return sb.toString();
  }

  String _randomChars(int len, [String alphabet = _cardAlphabet]) {
    final sb = StringBuffer();
    for (var i = 0; i < len; i++) {
      sb.write(alphabet[_rng.nextInt(alphabet.length)]);
    }
    return sb.toString();
  }

  int now() => DateTime.now().millisecondsSinceEpoch;

  String _s(dynamic v) => v == null ? '' : v.toString();

  Map<String, dynamic> _map(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

  List<dynamic> _list(String key) => (_data[key] as List?) ?? <dynamic>[];

  // ---------------------------------------------------------------- 平台 / 分组

  List<Map<String, dynamic>> get customPlatforms =>
      _list('customPlatforms').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  List<Map<String, dynamic>> get platforms => [
        ...platformPresets,
        ...customPlatforms.map((p) => {...p, 'isCustom': true})
      ];

  Map<String, dynamic> platformOf(dynamic account) {
    final pid = _s((account as Map)['platform']);
    for (final p in platforms) {
      if (p['id'] == pid) return p;
    }
    return {
      'id': pid.isEmpty ? 'custom' : pid,
      'name': _s(account['platformName'] ?? pid),
      'tag': _s(account['platformTag'] ?? '自定义'),
      'url': _s(account['targetUrl']),
      'loginUrl': _s(account['loginUrl'] ?? account['targetUrl']),
      'iconColor': '#6366f1',
      'iconEmoji': '🌐'
    };
  }

  Map<String, dynamic> addPlatform(Map<String, dynamic> input) {
    final name = _s(input['name']).trim();
    final url = _s(input['url']).trim();
    if (name.isEmpty) throw Exception('请输入平台名称');
    if (!url.startsWith('http://') && !url.startsWith('https://')) throw Exception('请输入合法的网址（http:// 或 https://）');
    final item = {
      'id': input['id'] ?? _id('plat'),
      'name': name,
      'tag': _s(input['tag']).trim().isEmpty ? name.substring(0, min(4, name.length)) : _s(input['tag']).trim(),
      'url': url,
      'loginUrl': url,
      'domainKey': '',
      'iconEmoji': _s(input['iconEmoji']).trim().isEmpty ? '🌐' : _s(input['iconEmoji']).trim(),
      'iconColor': _s(input['iconColor']).trim().isEmpty ? '#0ea5e9' : _s(input['iconColor']).trim(),
      'isCustom': true
    };
    _list('customPlatforms').add(item);
    _commit();
    return item;
  }

  void deletePlatform(String id) {
    _list('customPlatforms').removeWhere((e) => _s((e as Map)['id']) == id);
    _commit();
  }

  List<Map<String, dynamic>> get groups =>
      _list('groups').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Map<String, dynamic> groupOf(dynamic account) {
    final gid = _s((account as Map)['groupId']);
    for (final g in groups) {
      if (g['id'] == gid) return g;
    }
    return {'id': 'default', 'name': '默认分组', 'color': '#7c6cff', 'icon': '📁'};
  }

  String groupNameOf(dynamic account) => _s(groupOf(account)['name']);

  int groupCount(String gid) =>
      _list('accounts').where((e) => _s((e as Map)['groupId']) == gid).length;

  Map<String, dynamic> addGroup(Map<String, dynamic> input) {
    final name = _s(input['name']).trim();
    if (name.isEmpty) throw Exception('请输入分组名称');
    if (groups.any((g) => g['name'] == name)) throw Exception('分组名称已存在');
    final g = {
      'id': input['id'] ?? _id('grp'),
      'name': name,
      'color': _s(input['color']).trim().isEmpty ? '#22d3ee' : _s(input['color']).trim(),
      'icon': _s(input['icon']).trim().isEmpty ? '📁' : _s(input['icon']).trim()
    };
    _list('groups').add(g);
    _commit();
    return g;
  }

  void updateGroup(String id, Map<String, dynamic> patch) {
    for (final e in _list('groups')) {
      final g = e as Map;
      if (_s(g['id']) == id) {
        if (id == 'default') throw Exception('默认分组不可修改');
        if (patch.containsKey('name')) {
          final name = _s(patch['name']).trim();
          if (name.isEmpty) throw Exception('分组名称不能为空');
          g['name'] = name;
        }
        if (patch.containsKey('color')) g['color'] = _s(patch['color']);
        if (patch.containsKey('icon')) g['icon'] = _s(patch['icon']);
        _commit();
        return;
      }
    }
  }

  void deleteGroup(String id) {
    if (id == 'default') throw Exception('默认分组不可删除');
    _list('groups').removeWhere((e) => _s((e as Map)['id']) == id);
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (_s(a['groupId']) == id) a['groupId'] = 'default';
    }
    _commit();
  }

  // ---------------------------------------------------------------- 字段模板

  List<String> get fieldTemplates => _list('fieldTemplates').map((e) => _s(e)).toList();

  List<String> saveFieldTemplates(List<String> list) {
    final seen = <String>{};
    final out = <String>[];
    for (final item in list) {
      final k = item.trim();
      if (k.isNotEmpty && seen.add(k)) out.add(k);
    }
    _data['fieldTemplates'] = out;
    _commit();
    return out;
  }

  // ---------------------------------------------------------------- Cookie 解析与导出

  static List<Map<String, dynamic>> sanitizeCookies(List<dynamic> input) {
    final out = <Map<String, dynamic>>[];
    final seen = <String, Map<String, dynamic>>{};
    for (final raw in input) {
      if (raw is! Map) continue;
      final name = (raw['name'] ?? raw['Name'] ?? '').toString().trim();
      if (name.isEmpty) continue;
      final value = (raw['value'] ?? raw['Value'] ?? '').toString();
      final item = <String, dynamic>{'name': name, 'value': value};
      final domain = (raw['domain'] ?? raw['Domain'] ?? '').toString().trim();
      if (domain.isNotEmpty) item['domain'] = domain;
      final path = (raw['path'] ?? raw['Path'] ?? '').toString().trim();
      if (path.isNotEmpty) item['path'] = path;
      if (raw['secure'] == true || raw['Secure'] == true) item['secure'] = true;
      if (raw['httpOnly'] == true || raw['HttpOnly'] == true) item['httpOnly'] = true;
      if (seen.containsKey(name)) {
        final idx = out.indexWhere((c) => c['name'] == name);
        if (idx >= 0) out[idx] = item;
      } else {
        seen[name] = item;
        out.add(item);
      }
    }
    return out;
  }

  static List<Map<String, dynamic>> parseCookieHeader(String header) {
    final text = header.replaceFirst(RegExp(r'^cookie:\s*', caseSensitive: false), '').trim();
    final out = <Map<String, dynamic>>[];
    if (text.isEmpty) return out;
    for (final part in text.split(';')) {
      final seg = part.trim();
      if (seg.isEmpty) continue;
      final idx = seg.indexOf('=');
      if (idx <= 0) continue;
      final name = seg.substring(0, idx).trim();
      final value = seg.substring(idx + 1).trim();
      if (name.isEmpty) continue;
      out.add({'name': name, 'value': value});
    }
    return sanitizeCookies(out);
  }

  static List<Map<String, dynamic>> parseCookieInput(String raw) {
    final text = raw.trim();
    if (text.isEmpty) return [];
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        final v = jsonDecode(text);
        if (v is List) return sanitizeCookies(v);
        if (v is Map && v['cookies'] is List) return sanitizeCookies(v['cookies'] as List);
        if (v is Map) {
          return sanitizeCookies(v.entries.map((e) => {'name': e.key.toString(), 'value': _str(e.value)}).toList());
        }
      } catch (_) {
        // 继续按其他格式解析
      }
    }
    if (text.contains('\n') && text.contains('\t')) {
      final out = <Map<String, dynamic>>[];
      for (final line in const LineSplitter().convert(text)) {
        if (line.trim().isEmpty || line.trimLeft().startsWith('#')) continue;
        final parts = line.split('\t');
        if (parts.length >= 7) {
          out.add({
            'name': parts[5].trim(),
            'value': parts[6].trim(),
            'domain': parts[0].trim(),
            'path': parts[2].trim(),
            'secure': parts[3].trim().toUpperCase() == 'TRUE'
          });
        }
      }
      if (out.isNotEmpty) return sanitizeCookies(out);
    }
    if (text.contains('=')) {
      final header = text.replaceAll(RegExp(r'\r?\n'), '; ');
      return parseCookieHeader(header);
    }
    return [];
  }

  static String _str(dynamic v) => v == null ? '' : v.toString();

  static String cookieHeaderOf(List cookies) {
    return cookies
        .whereType<Map>()
        .where((c) => _str(c['name']).isNotEmpty)
        .map((c) => '${_str(c['name'])}=${_str(c['value'])}')
        .join('; ');
  }

  static List<dynamic> accountCookies(dynamic account) {
    if (account is! Map) return [];
    final c = account['cookies'];
    if (c is List) return c;
    return [];
  }

  static String accountCookieHeader(dynamic account) {
    if (account is! Map) return '';
    final saved = _str(account['cookieHeader']);
    if (saved.isNotEmpty) return saved;
    return cookieHeaderOf(accountCookies(account));
  }

  String formatCookieOutput(List<Map<String, dynamic>> accounts, String format, {String template = '{cookie}---{phone}'}) {
    if (format == 'cookie-phone') {
      return accounts.map((a) => '${accountCookieHeader(a)}---${_s(a['phone'])}').join('\n');
    }
    if (format == 'header') {
      return accounts.map((a) => '# [${_s(a['name'])}]\nCookie: ${accountCookieHeader(a)}').join('\n\n');
    }
    if (format == 'python') {
      return accounts.map((a) {
        final dict = <String, String>{};
        for (final c in accountCookies(a)) {
          if (c is Map) dict[_s(c['name'])] = _s(c['value']);
        }
        return '# ${_s(a['name'])}\ncookies = ${const JsonEncoder.withIndent('  ').convert(dict)}';
      }).join('\n\n');
    }
    if (format == 'json') {
      final all = accounts
          .map((a) => {'accountName': _s(a['name']), 'groupName': groupNameOf(a), 'cookies': accountCookies(a)})
          .toList();
      return const JsonEncoder.withIndent('  ').convert(all);
    }
    return accounts.map((a) {
      return template.replaceAllMapped(RegExp(r'\{(\w+)\}'), (m) {
        final key = m.group(1);
        if (key == 'cookie') return accountCookieHeader(a);
        if (key == 'name') return _s(a['name']);
        if (key == 'phone') return _s(a['phone']);
        if (key == 'uid') return _s(a['uid']);
        if (key == 'platform') return _s(a['platformName'] ?? a['platformTag'] ?? a['platform']);
        if (key == 'group') return groupNameOf(a);
        if (key == 'remark') return _s(a['remark']);
        return m.group(0) ?? '';
      });
    }).join('\n');
  }

  // ---------------------------------------------------------------- 账号工作台

  List<Map<String, dynamic>> get accounts =>
      _list('accounts').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Map<String, dynamic>? accountById(String id) {
    for (final e in _list('accounts')) {
      if (_s((e as Map)['id']) == id) return Map<String, dynamic>.from(e);
    }
    return null;
  }

  Map<String, dynamic> addAccount(Map<String, dynamic> input) {
    final platformId = _s(input['platform']).trim().isEmpty ? 'custom' : _s(input['platform']).trim();
    Map<String, dynamic> platform = platforms.firstWhere(
      (p) => p['id'] == platformId,
      orElse: () => platformPresets.first,
    );
    final url = _s(input['targetUrl']).trim().isEmpty ? _s(platform['url']) : _s(input['targetUrl']).trim();
    if (url.isEmpty) throw Exception('请输入目标网址');
    if (!url.startsWith('http://') && !url.startsWith('https://')) throw Exception('目标网址需以 http:// 或 https:// 开头');
    final gid = _s(input['groupId']).trim().isEmpty ? 'default' : _s(input['groupId']).trim();
    final validGroup = groups.any((g) => g['id'] == gid) ? gid : 'default';
    final tag = _s(platform['tag']);
    var name = _s(input['name']).trim();
    if (name.isEmpty) {
      final count = accounts.where((a) => a['platform'] == platformId).length + 1;
      name = '${tag.isEmpty ? '账号' : tag}${count.toString().padLeft(2, '0')}';
    }
    final cookies = input['cookies'] is List ? sanitizeCookies(input['cookies'] as List) : <Map<String, dynamic>>[];
    final account = <String, dynamic>{
      'id': _id('acc'),
      'name': name,
      'platform': platformId,
      'platformName': _s(platform['name']),
      'platformTag': tag,
      'targetUrl': url,
      'loginUrl': _s(input['loginUrl']).trim().isEmpty ? _s(platform['loginUrl'] ?? url) : _s(input['loginUrl']).trim(),
      'groupId': validGroup,
      'phone': _s(input['phone']).trim(),
      'uid': _s(input['uid']).trim(),
      'remark': _s(input['remark']).trim(),
      'customFields': input['customFields'] is Map ? Map<String, dynamic>.from(input['customFields'] as Map) : <String, dynamic>{},
      'pluginIds': input['pluginIds'] is List ? List<String>.from((input['pluginIds'] as List).map((e) => _s(e))) : <String>[],
      'cookies': cookies,
      'cookieHeader': cookieHeaderOf(cookies),
      'createdAt': now(),
      'lastLoginAt': now(),
      'updatedAt': now()
    };
    _list('accounts').add(account);
    _commit();
    return Map<String, dynamic>.from(account);
  }

  Map<String, dynamic> updateAccount(String id, Map<String, dynamic> patch) {
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (_s(a['id']) != id) continue;
      final copy = <String, dynamic>{};
      for (final key in ['name', 'platform', 'targetUrl', 'loginUrl', 'groupId', 'phone', 'uid', 'remark']) {
        if (patch.containsKey(key)) copy[key] = patch[key];
      }
      if (patch.containsKey('platform')) {
        final pid = _s(patch['platform']);
        final p = platforms.firstWhere((x) => x['id'] == pid, orElse: () => platformPresets.first);
        copy['platformName'] = _s(p['name']);
        copy['platformTag'] = _s(p['tag']);
      }
      if (patch.containsKey('pluginIds') && patch['pluginIds'] is List) {
        copy['pluginIds'] = List<String>.from((patch['pluginIds'] as List).map((x) => _s(x)));
      }
      if (patch.containsKey('customFields') && patch['customFields'] is Map) {
        copy['customFields'] = Map<String, dynamic>.from(patch['customFields'] as Map);
      }
      if (copy.containsKey('name') && _s(copy['name']).trim().isEmpty) throw Exception('账号名称不能为空');
      if (copy.containsKey('targetUrl')) {
        final url = _s(copy['targetUrl']).trim();
        if (url.isNotEmpty && !url.startsWith('http://') && !url.startsWith('https://')) {
          throw Exception('目标网址需以 http:// 或 https:// 开头');
        }
      }
      if (copy.containsKey('groupId') && !groups.any((g) => g['id'] == copy['groupId'])) {
        copy['groupId'] = 'default';
      }
      a.addAll(copy);
      a['updatedAt'] = now();
      _commit();
      return Map<String, dynamic>.from(a);
    }
    throw Exception('账号不存在');
  }

  void deleteAccount(String id) {
    _list('accounts').removeWhere((e) => _s((e as Map)['id']) == id);
    _commit();
  }

  int deleteAccounts(List<String> ids) {
    final before = _list('accounts').length;
    _list('accounts').removeWhere((e) => ids.contains(_s((e as Map)['id'])));
    final removed = before - _list('accounts').length;
    _commit();
    return removed;
  }

  int moveAccountsToGroup(List<String> ids, String gid) {
    if (!groups.any((g) => g['id'] == gid)) throw Exception('目标分组不存在');
    var n = 0;
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (ids.contains(_s(a['id']))) {
        a['groupId'] = gid;
        a['updatedAt'] = now();
        n++;
      }
    }
    _commit();
    return n;
  }

  void setCookiesInput(String id, String text) {
    final cookies = parseCookieInput(text);
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (_s(a['id']) != id) continue;
      a['cookies'] = cookies;
      a['cookieHeader'] = cookieHeaderOf(cookies);
      a['lastLoginAt'] = now();
      a['updatedAt'] = now();
      _commit();
      return;
    }
    throw Exception('账号不存在');
  }

  void setCookiesList(String id, List<dynamic> cookies) {
    final list = sanitizeCookies(cookies);
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (_s(a['id']) != id) continue;
      final existing = sanitizeCookies((a['cookies'] as List?) ?? []);
      final merged = <String, Map<String, dynamic>>{};
      for (final c in existing) merged[_s(c['name'])] = c;
      for (final c in list) merged[_s(c['name'])] = c;
      final out = merged.values.toList();
      a['cookies'] = out;
      a['cookieHeader'] = cookieHeaderOf(out);
      a['lastLoginAt'] = now();
      a['updatedAt'] = now();
      _commit();
      return;
    }
    throw Exception('账号不存在');
  }

  void clearCookies(String id) {
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (_s(a['id']) != id) continue;
      a['cookies'] = <dynamic>[];
      a['cookieHeader'] = '';
      a['updatedAt'] = now();
      _commit();
      return;
    }
  }

  void clearAccountCache(List<String> ids) {
    for (final e in _list('accounts')) {
      final a = e as Map;
      if (!ids.contains(_s(a['id']))) continue;
      a['cookies'] = <dynamic>[];
      a['cookieHeader'] = '';
      a['updatedAt'] = now();
    }
    _commit();
  }

  bool accountHasCookies(dynamic account) => accountCookies(account).isNotEmpty;

  String _importTsvOrCsv(String text) {
    // 规范化 CSV 为 TSV 以便统一解析（支持带引号字段）
    final lines = const LineSplitter().convert(text).where((l) => l.trim().isNotEmpty).toList();
    if (lines.isEmpty) return text;
    final first = lines.first;
    if (first.contains('\t')) return text;
    if (!first.contains(',')) return text;
    final sb = StringBuffer();
    for (final line in lines) {
      final out = <String>[];
      final cur = StringBuffer();
      var inQuote = false;
      for (var i = 0; i < line.length; i++) {
        final ch = line[i];
        if (inQuote) {
          if (ch == '"') {
            if (i + 1 < line.length && line[i + 1] == '"') {
              cur.write('"');
              i++;
            } else {
              inQuote = false;
            }
          } else {
            cur.write(ch);
          }
        } else if (ch == '"') {
          inQuote = true;
        } else if (ch == ',') {
          out.add(cur.toString());
          cur.clear();
        } else {
          cur.write(ch);
        }
      }
      out.add(cur.toString());
      sb.writeln(out.join('\t'));
    }
    return sb.toString();
  }

  List<Map<String, dynamic>> previewImportAccounts(String text) {
    final normalized = _importTsvOrCsv(text.trim());
    final lines = const LineSplitter().convert(normalized).where((l) => l.trim().isNotEmpty).toList();
    if (lines.isEmpty) return [];
    final rows = lines.map((l) => l.split('\t').map((s) => s.trim()).toList()).toList();
    final header = rows.first.map((h) => h.toLowerCase()).toList();
    Map<String, int> idx = {};
    for (var i = 0; i < header.length; i++) {
      final h = header[i];
      if (RegExp(r'账号|名称|name').hasMatch(h)) idx['name'] = i;
      else if (RegExp(r'平台|platform').hasMatch(h)) idx['platform'] = i;
      else if (RegExp(r'网址|链接|url').hasMatch(h)) idx['url'] = i;
      else if (RegExp(r'分组|group').hasMatch(h)) idx['group'] = i;
      else if (RegExp(r'备注|remark').hasMatch(h)) idx['remark'] = i;
      else if (RegExp(r'手机|phone|账号密码').hasMatch(h)) idx['phone'] = i;
      else if (RegExp(r'uid').hasMatch(h)) idx['uid'] = i;
    }
    final hasHeader = idx.isNotEmpty;
    final dataRows = hasHeader ? rows.skip(1).toList() : rows;
    final knownKeys = idx.keys.toSet();
    final extraIndexes = <int>[];
    final extraNames = <String>[];
    if (hasHeader) {
      for (var i = 0; i < header.length; i++) {
        final used = knownKeys.any((k) => idx[k] == i);
        if (!used) {
          extraIndexes.add(i);
          extraNames.add(rows.first[i]);
        }
      }
    }
    if (!hasHeader) {
      idx = {'name': 0, 'platform': 1, 'url': 2, 'group': 3, 'remark': 4, 'phone': 5, 'uid': 6};
    }
    final seenKeys = accounts
        .map((a) => '${_s(a['platform'])}|${_s(a['targetUrl'])}|${_s(a['phone'])}|${_s(a['name'])}')
        .toSet();
    final result = <Map<String, dynamic>>[];
    for (final row in dataRows) {
      String cell(String? key) {
        final i = idx[key];
        if (i == null || i >= row.length) return '';
        return row[i].trim();
      }

      final platformName = cell('platform');
      final url = cell('url');
      final name = cell('name');
      var matched = platformPresets.firstWhere(
        (p) => p['name'] == platformName || p['tag'] == platformName || p['id'] == platformName,
        orElse: () => <String, dynamic>{},
      );
      for (final p in customPlatforms) {
        if (p['name'] == platformName || p['tag'] == platformName || p['id'] == platformName) {
          matched = p;
          break;
        }
      }
      final platformId = matched.isNotEmpty ? _s(matched['id']) : 'custom';
      final targetUrl = url.isNotEmpty ? url : _s(matched['url'] ?? '');
      final customFields = <String, String>{};
      for (var i = 0; i < extraIndexes.length; i++) {
        final ci = extraIndexes[i];
        if (ci < row.length && row[ci].isNotEmpty) customFields[extraNames[i]] = row[ci];
      }
      String? reason;
      if (name.isEmpty && targetUrl.isEmpty) reason = '缺少账号名与网址';
      if (targetUrl.isNotEmpty && !targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        reason = '网址格式不正确';
      }
      final key = '$platformId|$targetUrl|${cell('phone')}|$name';
      final duplicate = seenKeys.contains(key);
      if (duplicate) reason = '已存在相同账号';
      final entry = <String, dynamic>{
        'name': name.isEmpty ? '${matched['tag'] ?? '账号'}${result.length + 1}' : name,
        'platform': platformId,
        'platformName': matched['name'] ?? (platformName.isEmpty ? '自定义任意网站' : platformName),
        'platformTag': matched['tag'] ?? platformName,
        'targetUrl': targetUrl,
        'loginUrl': matched['loginUrl'] ?? targetUrl,
        'groupName': cell('group').isEmpty ? '默认分组' : cell('group'),
        'remark': cell('remark'),
        'phone': cell('phone'),
        'uid': cell('uid'),
        'customFields': customFields,
        'valid': reason == null,
        'duplicate': duplicate,
        'reason': reason ?? ''
      };
      if (reason == null) seenKeys.add(key);
      result.add(entry);
    }
    return result;
  }

  Map<String, int> batchAddAccounts(List<Map<String, dynamic>> entries) {
    var imported = 0;
    var skipped = 0;
    for (final e in entries) {
      if (e['valid'] == false) {
        skipped++;
        continue;
      }
      try {
        var gid = 'default';
        final gname = _s(e['groupName']).trim();
        if (gname.isNotEmpty && gname != '默认分组') {
          final found = groups.firstWhere((g) => g['name'] == gname, orElse: () => {});
          if (found.isEmpty) {
            gid = _s(addGroup({'name': gname})['id']);
          } else {
            gid = _s(found['id']);
          }
        }
        addAccount({
          'name': e['name'],
          'platform': e['platform'],
          'targetUrl': e['targetUrl'],
          'loginUrl': e['loginUrl'],
          'groupId': gid,
          'phone': e['phone'],
          'uid': e['uid'],
          'remark': e['remark'],
          'customFields': e['customFields']
        });
        imported++;
      } catch (_) {
        skipped++;
      }
    }
    return {'imported': imported, 'skipped': skipped};
  }

  String exportAccountsText(List<Map<String, dynamic>> list, String format) {
    if (format == 'csv') {
      final sb = StringBuffer('\uFEFF');
      sb.writeln('账号名,平台,网址,分组,备注,手机号,UID');
      String escCsv(String v) {
        var t = v;
        if (RegExp(r'^[=+\-@\t\r]').hasMatch(t)) t = "'$t";
        if (RegExp(r'[",\r\n]').hasMatch(t)) return '"${t.replaceAll('"', '""')}"';
        return t;
      }

      for (final a in list) {
        sb.writeln([
          escCsv(_s(a['name'])),
          escCsv(_s(a['platformName'] ?? platformOf(a)['name'])),
          escCsv(_s(a['targetUrl'])),
          escCsv(groupNameOf(a)),
          escCsv(_s(a['remark'])),
          escCsv(_s(a['phone'])),
          escCsv(_s(a['uid']))
        ].join(','));
      }
      return sb.toString();
    }
    if (format == 'json') {
      final out = list
          .map((a) => {
                'name': _s(a['name']),
                'platform': _s(a['platform']),
                'platformName': _s(a['platformName']),
                'targetUrl': _s(a['targetUrl']),
                'groupName': groupNameOf(a),
                'remark': _s(a['remark']),
                'phone': _s(a['phone']),
                'uid': _s(a['uid'])
              })
          .toList();
      return const JsonEncoder.withIndent('  ').convert(out);
    }
    if (format == 'cookie-json') {
      final out = list.map((a) {
        final copy = Map<String, dynamic>.from(a);
        copy['groupName'] = groupNameOf(a);
        return copy;
      }).toList();
      return const JsonEncoder.withIndent('  ').convert(out);
    }
    return list.map((a) => '${accountCookieHeader(a)}---${_s(a['phone'])}').join('\n');
  }

  Map<String, dynamic> exportBackup() {
    return {
      'app': '星匣工具箱',
      'version': appVersion,
      'exportedAt': DateTime.now().toIso8601String(),
      'accounts': _list('accounts'),
      'groups': _list('groups'),
      'customPlatforms': _list('customPlatforms'),
      'fieldTemplates': _list('fieldTemplates')
    };
  }

  Map<String, int> importBackup(String text) {
    dynamic parsed;
    try {
      parsed = jsonDecode(text);
    } catch (_) {
      throw Exception('备份内容不是有效的 JSON');
    }
    if (parsed is! Map) throw Exception('备份格式不正确');
    final accounts = parsed['accounts'];
    if (accounts != null && accounts is! List) throw Exception('备份中的账号数据格式不正确');
    _data['accounts'] = accounts is List
        ? accounts.whereType<Map>().map((a) => Map<String, dynamic>.from(a)).toList()
        : <dynamic>[];
    _data['groups'] = parsed['groups'] is List && (parsed['groups'] as List).isNotEmpty
        ? (parsed['groups'] as List).whereType<Map>().map((g) => Map<String, dynamic>.from(g)).toList()
        : [
            {'id': 'default', 'name': '默认分组', 'color': '#7c6cff', 'icon': '📁'}
          ];
    if (!_list('groups').any((g) => _s((g as Map)['id']) == 'default')) {
      _list('groups').insert(0, {'id': 'default', 'name': '默认分组', 'color': '#7c6cff', 'icon': '📁'});
    }
    _data['customPlatforms'] = parsed['customPlatforms'] is List
        ? (parsed['customPlatforms'] as List).whereType<Map>().map((p) => Map<String, dynamic>.from(p)).toList()
        : <dynamic>[];
    _data['fieldTemplates'] = parsed['fieldTemplates'] is List
        ? (parsed['fieldTemplates'] as List).map((e) => _s(e)).where((e) => e.trim().isNotEmpty).toList()
        : <dynamic>[];
    _commit();
    return {
      'accounts': _list('accounts').length,
      'groups': _list('groups').length,
      'customPlatforms': _list('customPlatforms').length,
      'fieldTemplates': _list('fieldTemplates').length
    };
  }

  // ---------------------------------------------------------------- 本地导出文件读写

  Future<Directory> exportsDir() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}${Platform.pathSeparator}starbox_exports');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  Future<String> saveExport(String filename, String content) async {
    final dir = await exportsDir();
    final file = File('${dir.path}${Platform.pathSeparator}$filename');
    await file.writeAsString(content, flush: true);
    log('已保存导出文件：${file.path}');
    return file.path;
  }

  Future<List<String>> listSavedExports() async {
    try {
      final dir = await exportsDir();
      final list = await dir.list().where((e) => e is File).map((e) => e.path.split(Platform.pathSeparator).last).toList();
      list.sort((a, b) => b.compareTo(a));
      return list;
    } catch (_) {
      return [];
    }
  }

  Future<String> readSavedExport(String filename) async {
    final dir = await exportsDir();
    final file = File('${dir.path}${Platform.pathSeparator}$filename');
    return file.readAsString();
  }

  // ---------------------------------------------------------------- 哈希 / 卡密 / 邀请

  static int _rotr(int x, int n) => ((x >> n) | ((x << (32 - n)) & 0xFFFFFFFF)) & 0xFFFFFFFF;

  static const List<int> _shaK = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  static String sha256Hex(String input) => sha256Bytes(utf8.encode(input));

  static String sha256Bytes(List<int> bytes) {
    final bitLen = bytes.length * 8;
    final total = ((bytes.length + 9 + 63) ~/ 64) * 64;
    final data = List<int>.filled(total, 0);
    for (var i = 0; i < bytes.length; i++) {
      data[i] = bytes[i];
    }
    data[bytes.length] = 0x80;
    for (var i = 0; i < 8; i++) {
      data[total - 1 - i] = (bitLen >> (8 * i)) & 0xFF;
    }
    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    final w = List<int>.filled(64, 0);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) {
        final j = off + i * 4;
        w[i] = ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) & 0xFFFFFFFF;
      }
      for (var i = 16; i < 64; i++) {
        final s0 = _rotr(w[i - 15], 7) ^ _rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
        final s1 = _rotr(w[i - 2], 17) ^ _rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & 0xFFFFFFFF;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (var i = 0; i < 64; i++) {
        final s1 = _rotr(e, 6) ^ _rotr(e, 11) ^ _rotr(e, 25);
        final ch = ((e & f) ^ ((~e & 0xFFFFFFFF) & g)) & 0xFFFFFFFF;
        final temp1 = (h + s1 + ch + _shaK[i] + w[i]) & 0xFFFFFFFF;
        final s0 = _rotr(a, 2) ^ _rotr(a, 13) ^ _rotr(a, 22);
        final maj = ((a & b) ^ (a & c) ^ (b & c)) & 0xFFFFFFFF;
        final temp2 = (s0 + maj) & 0xFFFFFFFF;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) & 0xFFFFFFFF;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) & 0xFFFFFFFF;
      }
      h0 = (h0 + a) & 0xFFFFFFFF;
      h1 = (h1 + b) & 0xFFFFFFFF;
      h2 = (h2 + c) & 0xFFFFFFFF;
      h3 = (h3 + d) & 0xFFFFFFFF;
      h4 = (h4 + e) & 0xFFFFFFFF;
      h5 = (h5 + f) & 0xFFFFFFFF;
      h6 = (h6 + g) & 0xFFFFFFFF;
      h7 = (h7 + h) & 0xFFFFFFFF;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toRadixString(16).padLeft(8, '0')).join();
  }

  static int _fnv1a(String str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.codeUnitAt(i);
      h = (h * 0x01000193) & 0xFFFFFFFF;
    }
    return h & 0xFFFFFFFF;
  }

  static int _parseBase36(String input) {
    var value = 0;
    for (final ru in input.toUpperCase().runes) {
      int digit;
      if (ru >= 48 && ru <= 57) {
        digit = ru - 48;
      } else if (ru >= 65 && ru <= 90) {
        digit = ru - 65 + 10;
      } else {
        return -1;
      }
      if (digit >= 36) return -1;
      value = value * 36 + digit;
    }
    return value;
  }

  static String _padBase36(int num, int width) {
    final s = num.toRadixString(36).toUpperCase();
    if (s.length >= width) return s.substring(s.length - width);
    return s.padLeft(width, '0');
  }

  static String _cardChecksum(String body) {
    final a = sha256Hex('$_cardSalt:$body').substring(0, 4);
    final b = _fnv1a('$_cardSalt#$body').toRadixString(36).toUpperCase();
    return '$a$b'.padRight(4, '0').substring(0, 4);
  }

  Map<String, dynamic> generateLocalCard(String planId, [int? days]) {
    final plan = plans.firstWhere((p) => p['id'] == planId, orElse: () => plans.first);
    final totalDays = (days != null && days > 0) ? days : (plan['days'] as int);
    final code = _cardPlanCodes[plan['id']] ?? 'M';
    final body = '$code${_padBase36(totalDays, 3)}${_randomChars(5)}';
    final full = '$body${_cardChecksum(body)}';
    final key = 'SBX-${full.substring(0, 5)}-${full.substring(5, 10)}-${full.substring(10, 13)}';
    return {'code': key, 'planId': plan['id'], 'planName': plan['name'], 'days': totalDays};
  }

  Map<String, dynamic> parseCardKey(String raw) {
    final text = raw.toUpperCase().replaceAll(RegExp(r'\s+'), '');
    final m = RegExp(r'^SBX-([A-Z0-9]{5})-([A-Z0-9]{5})-([A-Z0-9]{3})$').firstMatch(text);
    if (m == null) return {'valid': false, 'error': '卡密格式不正确（示例：SBX-XXXXX-XXXXX-XXX）'};
    final full = '${m.group(1)}${m.group(2)}${m.group(3)}';
    final body = full.substring(0, 9);
    final check = full.substring(9);
    if (_cardChecksum(body) != check) return {'valid': false, 'error': '卡密校验失败，请检查是否输入完整'};
    final planId = _cardCodePlans[body[0]] ?? 'month';
    final days = _parseBase36(body.substring(1, 4));
    if (days <= 0 || days > 36500) return {'valid': false, 'error': '卡密有效期数据无效'};
    final plan = plans.firstWhere((p) => p['id'] == planId, orElse: () => plans.first);
    return {'valid': true, 'planId': planId, 'planName': plan['name'], 'days': days, 'code': text};
  }

  String hashPassword(String password, String salt) => sha256Hex('$salt:$password');

  // ---------------------------------------------------------------- 个人中心

  List<Map<String, dynamic>> get _users =>
      _list('users').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Map<String, dynamic>? _findUserById(String id) {
    for (final e in _list('users')) {
      final u = e as Map;
      if (_s(u['id']) == id) return Map<String, dynamic>.from(u);
    }
    return null;
  }

  Map<String, dynamic>? _currentUserRaw() {
    final id = _s(_data['currentUserId']);
    if (id.isEmpty) return null;
    for (final e in _list('users')) {
      if (_s((e as Map)['id']) == id) return e as Map<String, dynamic>;
    }
    return null;
  }

  int _activeExpiresAt(Map user) {
    final list = user['entitlements'];
    var maxExp = 0;
    if (list is List) {
      for (final e in list) {
        final exp = e is Map ? (e['expiresAt'] as num?)?.toInt() ?? 0 : 0;
        if (exp > maxExp) maxExp = exp;
      }
    }
    return maxExp;
  }

  Map<String, dynamic> _publicUser(Map user) {
    final exp = _activeExpiresAt(user);
    final active = exp > now();
    final list = user['entitlements'];
    String planName = '';
    String planId = '';
    if (list is List) {
      for (final e in list) {
        if (e is Map && ((e['expiresAt'] as num?)?.toInt() ?? 0) == exp) {
          planName = _s(e['planName']);
          planId = _s(e['planId']);
        }
      }
    }
    final daysLeft = active ? max(1, ((exp - now()) / 86400000).ceil()) : 0;
    return {
      'id': _s(user['id']),
      'username': _s(user['username']),
      'nickname': _s(user['nickname']),
      'createdAt': user['createdAt'] ?? 0,
      'inviteCode': _s(user['inviteCode']),
      'invitedBy': _s(user['invitedBy']),
      'membership': {
        'active': active,
        'planId': planId,
        'planName': planName,
        'expiresAt': exp,
        'daysLeft': daysLeft
      },
      'orders': (user['orders'] as List?) ?? [],
      'entitlements': (user['entitlements'] as List?) ?? [],
      'invites': (user['invites'] as List?) ?? []
    };
  }

  Map<String, dynamic> get profile {
    final user = _currentUserRaw();
    final result = <String, dynamic>{
      'loggedIn': user != null,
      'user': user == null ? null : _publicUser(user),
      'membership': user == null
          ? {'active': false, 'planId': '', 'planName': '', 'expiresAt': 0, 'daysLeft': 0}
          : _publicUser(user)['membership'],
      'orders': user == null ? [] : (user['orders'] as List?) ?? [],
      'entitlements': user == null ? [] : (user['entitlements'] as List?) ?? [],
      'invites': user == null ? [] : (user['invites'] as List?) ?? [],
      'plans': plans,
      'pet': _map(_data['pet']),
      'device': _map(_data['device']),
      'inviteCode': user == null ? '' : _s(user['inviteCode']),
      'invitedBy': user == null ? '' : _s(user['invitedBy'])
    };
    return result;
  }

  Map<String, dynamic> register({required String username, String nickname = '', required String password}) {
    final name = username.trim();
    if (!RegExp(r'^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$').hasMatch(name)) {
      throw Exception('用户名需为 2-24 位字母、数字、下划线或中文');
    }
    if (password.length < 6) throw Exception('密码至少 6 位');
    if (_users.any((u) => _s(u['username']).toLowerCase() == name.toLowerCase())) {
      throw Exception('该用户名已注册，请直接登录');
    }
    final salt = _randomHex(16);
    final user = <String, dynamic>{
      'id': _id('user'),
      'username': name,
      'nickname': nickname.trim().isEmpty ? name : nickname.trim(),
      'salt': salt,
      'passwordHash': hashPassword(password, salt),
      'inviteCode': 'SBX${_randomChars(6)}',
      'invitedBy': '',
      'createdAt': now(),
      'entitlements': <dynamic>[],
      'orders': <dynamic>[],
      'invites': <dynamic>[]
    };
    _list('users').add(user);
    _data['currentUserId'] = user['id'];
    log('本地用户注册：$name');
    _commit();
    return profile;
  }

  Map<String, dynamic> login({required String username, required String password}) {
    final name = username.trim();
    for (final e in _list('users')) {
      final u = e as Map;
      if (_s(u['username']).toLowerCase() == name.toLowerCase()) {
        final salt = _s(u['salt']);
        if (hashPassword(password, salt) != _s(u['passwordHash'])) {
          throw Exception('密码不正确，请重新输入');
        }
        _data['currentUserId'] = u['id'];
        log('本地用户登录：$name');
        _commit();
        return profile;
      }
    }
    throw Exception('未找到该本地账号，请先注册');
  }

  void logout() {
    _data['currentUserId'] = '';
    _commit();
  }

  void changePassword({required String oldPassword, required String newPassword}) {
    final u = _currentUserRaw();
    if (u == null) throw Exception('请先登录');
    if (newPassword.length < 6) throw Exception('新密码至少 6 位');
    final salt = _s(u['salt']);
    if (hashPassword(oldPassword, salt) != _s(u['passwordHash'])) {
      throw Exception('当前密码不正确');
    }
    final newSalt = _randomHex(16);
    u['salt'] = newSalt;
    u['passwordHash'] = hashPassword(newPassword, newSalt);
    log('修改密码成功：${u['username']}');
    _commit();
  }

  void _grant(Map user, {required String planId, required String planName, required int days, required String source}) {
    final nowMs = now();
    final prev = _activeExpiresAt(user);
    final base = prev > nowMs ? prev : nowMs;
    final expiresAt = base + days * 86400000;
    final list = (user['entitlements'] as List?) ?? <dynamic>[];
    final entry = {
      'id': _id('ent'),
      'type': 'member',
      'planId': planId,
      'planName': planName,
      'days': days,
      'source': source,
      'expiresAt': expiresAt,
      'createdAt': nowMs
    };
    list.add(entry);
    user['entitlements'] = list;
  }

  void _addOrder(Map user, String title, int amount, String note, String status) {
    final list = (user['orders'] as List?) ?? <dynamic>[];
    list.insert(0, {
      'id': _id('ord'),
      'title': title,
      'amount': amount,
      'note': note,
      'status': status,
      'createdAt': now()
    });
    user['orders'] = list;
  }

  Map<String, dynamic> purchasePlan(String planId) {
    final user = _currentUserRaw();
    if (user == null) throw Exception('请先登录本地账号');
    final plan = plans.firstWhere((p) => p['id'] == planId, orElse: () => plans.first);
    final days = plan['days'] as int;
    _grant(user, planId: plan['id'] as String, planName: plan['name'] as String, days: days, source: 'plan');
    _addOrder(user, '本地会员开通 · ${plan['name']}', 0, '本地离线版免费开通', '已开通');
    log('开通本地会员：${user['username']} ${plan['name']}');
    _commit();
    return profile;
  }

  Map<String, dynamic> redeemCard(String raw) {
    final user = _currentUserRaw();
    if (user == null) throw Exception('请先登录本地账号');
    final res = parseCardKey(raw);
    if (res['valid'] != true) throw Exception(res['error'] ?? '卡密无效');
    _grant(user, planId: res['planId'], planName: res['planName'], days: res['days'] as int, source: 'card');
    _addOrder(user, '卡密兑换 · ${res['planName']}', 0, '卡密 ${res['code']}', '已兑换');
    log('卡密兑换成功：${res['code']}（${res['days']} 天）');
    _commit();
    return profile;
  }

  Map<String, dynamic> applyInvite(String rawCode) {
    final user = _currentUserRaw();
    if (user == null) throw Exception('请先登录本地账号');
    final code = rawCode.trim().toUpperCase();
    if (code.isEmpty) throw Exception('请输入邀请码');
    if (_s(user['invitedBy']).isNotEmpty) throw Exception('你已经绑定过邀请了');
    if (code == _s(user['inviteCode']).toUpperCase()) throw Exception('不能填写自己的邀请码');
    Map? inviter;
    for (final e in _list('users')) {
      final u = e as Map;
      if (_s(u['inviteCode']).toUpperCase() == code) {
        inviter = u;
        break;
      }
    }
    if (inviter == null) throw Exception('邀请码不存在，请确认后重试');
    user['invitedBy'] = code;
    final invites = (inviter['invites'] as List?) ?? <dynamic>[];
    invites.add({
      'userId': user['id'],
      'username': user['username'],
      'nickname': user['nickname'],
      'joinedAt': now()
    });
    inviter['invites'] = invites;
    _grant(user, planId: 'invite', planName: '邀请奖励', days: 7, source: 'invite');
    _addOrder(user, '邀请奖励 · 7 天会员', 0, '受邀加入奖励', '已到账');
    log('邀请绑定成功：${user['username']} -> $code');
    _commit();
    return profile;
  }

  Map<String, dynamic> setPet(Map<String, dynamic> patch) {
    final pet = _map(_data['pet']);
    pet.addAll(patch);
    if (pet['name'] == null || _s(pet['name']).trim().isEmpty) pet['name'] = '小星';
    final name = _s(pet['name']).trim();
    pet['name'] = name.length > 12 ? name.substring(0, 12) : name;
    if (!['star', 'cat', 'robot'].contains(pet['style'])) pet['style'] = 'star';
    pet['enabled'] = pet['enabled'] == true;
    _data['pet'] = pet;
    _commit();
    return Map<String, dynamic>.from(pet);
  }

  // ---------------------------------------------------------------- 公告 / 需求 / 反馈 / 聊天 / 应用

  List<Map<String, dynamic>> get announcements {
    final read = (_map(_data['misc'])['readAnnouncements'] as List?) ?? <dynamic>[];
    return localAnnouncements
        .map((a) => {...a, 'read': read.contains(a['id'])})
        .toList();
  }

  List<Map<String, dynamic>> readAnnouncement(String id) {
    final misc = _map(_data['misc']);
    final read = (misc['readAnnouncements'] as List?) ?? <dynamic>[];
    if (!read.contains(id)) read.add(id);
    misc['readAnnouncements'] = read;
    _data['misc'] = misc;
    _commit();
    return announcements;
  }

  void markAllAnnouncementsRead() {
    final misc = _map(_data['misc']);
    misc['readAnnouncements'] = localAnnouncements.map((a) => a['id']).toList();
    _data['misc'] = misc;
    _commit();
  }

  List<Map<String, dynamic>> get requests => ((_map(_data['misc'])['requests'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  void addRequest({required String category, required String title, required String detail, String contact = ''}) {
    if (title.trim().isEmpty) throw Exception('请输入需求标题');
    if (detail.trim().isEmpty) throw Exception('请输入需求详细描述');
    final misc = _map(_data['misc']);
    final list = (misc['requests'] as List?) ?? <dynamic>[];
    list.insert(0, {
      'id': _id('req'),
      'category': category.trim().isEmpty ? '功能需求' : category.trim(),
      'title': title.trim(),
      'detail': detail.trim(),
      'contact': contact.trim(),
      'status': '已记录',
      'createdAt': now()
    });
    misc['requests'] = list;
    _data['misc'] = misc;
    _commit();
  }

  void deleteRequest(String id) {
    final misc = _map(_data['misc']);
    final list = (misc['requests'] as List?) ?? <dynamic>[];
    list.removeWhere((e) => _s((e as Map)['id']) == id);
    misc['requests'] = list;
    _data['misc'] = misc;
    _commit();
  }

  List<Map<String, dynamic>> get feedback => ((_map(_data['misc'])['feedback'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  void addFeedback({String pluginId = '', String pluginName = '', required String content, String contact = ''}) {
    if (content.trim().isEmpty) throw Exception('请输入反馈内容');
    final misc = _map(_data['misc']);
    final list = (misc['feedback'] as List?) ?? <dynamic>[];
    list.insert(0, {
      'id': _id('fb'),
      'pluginId': pluginId,
      'pluginName': pluginName,
      'content': content.trim(),
      'contact': contact.trim(),
      'status': '已记录',
      'createdAt': now()
    });
    misc['feedback'] = list;
    _data['misc'] = misc;
    _commit();
  }

  void deleteFeedback(String id) {
    final misc = _map(_data['misc']);
    final list = (misc['feedback'] as List?) ?? <dynamic>[];
    list.removeWhere((e) => _s((e as Map)['id']) == id);
    misc['feedback'] = list;
    _data['misc'] = misc;
    _commit();
  }

  List<Map<String, dynamic>> get chat => ((_map(_data['misc'])['chat'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  List<Map<String, dynamic>> sendChat(String content) {
    final text = content.trim();
    if (text.isEmpty) throw Exception('消息不能为空');
    if (text.length > 500) throw Exception('消息过长，最多 500 字');
    final p = profile;
    final user = p['user'] is Map ? p['user'] as Map : null;
    final author = user == null ? '本地访客' : _s(user['nickname'] ?? user['username']);
    final misc = _map(_data['misc']);
    final list = (misc['chat'] as List?) ?? <dynamic>[];
    list.add({
      'id': _id('msg'),
      'author': author,
      'self': user != null,
      'content': text,
      'createdAt': now()
    });
    if (list.length > 300) list.removeRange(0, list.length - 300);
    misc['chat'] = list;
    _data['misc'] = misc;
    _commit();
    return chat;
  }

  List<Map<String, dynamic>> clearChat() {
    final misc = _map(_data['misc']);
    misc['chat'] = <dynamic>[];
    _data['misc'] = misc;
    _commit();
    return chat;
  }

  List<Map<String, dynamic>> get apps => ((_map(_data['misc'])['apps'] as List?) ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Map<String, dynamic> addApp({required String name, required String url}) {
    final n = name.trim();
    var u = url.trim();
    if (n.isEmpty) throw Exception('请输入入口名称');
    if (!u.startsWith('http://') && !u.startsWith('https://')) {
      if (RegExp(r'^[\w.-]+\.[A-Za-z]{2,}(/.*)?$').hasMatch(u)) {
        u = 'https://$u';
      } else {
        throw Exception('请输入合法的网页地址（http:// 或 https:// 开头）');
      }
    }
    final misc = _map(_data['misc']);
    final list = (misc['apps'] as List?) ?? <dynamic>[];
    final existing = list.whereType<Map>().where((a) => _s(a['url']) == u).toList();
    if (existing.isNotEmpty) {
      existing.first['name'] = n;
      existing.first['updatedAt'] = now();
    } else {
      list.add({'id': _id('app'), 'name': n, 'url': u, 'type': 'url', 'createdAt': now()});
    }
    misc['apps'] = list;
    _data['misc'] = misc;
    _commit();
    return {'updated': existing.isNotEmpty};
  }

  void removeApp(String id) {
    final misc = _map(_data['misc']);
    final list = (misc['apps'] as List?) ?? <dynamic>[];
    list.removeWhere((e) => _s((e as Map)['id']) == id);
    misc['apps'] = list;
    _data['misc'] = misc;
    _commit();
  }

  // ---------------------------------------------------------------- 插件 / 组件记录

  List<Map<String, dynamic>> get installedPlugins =>
      _list('installedPlugins').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  bool isPluginInstalled(String id) => _list('installedPlugins').any((e) => _s((e as Map)['id']) == id);

  void markPluginInstalled(String id, Map<String, dynamic> info) {
    final list = _list('installedPlugins');
    list.removeWhere((e) => _s((e as Map)['id']) == id);
    list.add({
      'id': id,
      'name': _s(info['name'] ?? id),
      'version': _s(info['version'] ?? ''),
      'author': _s(info['author'] ?? ''),
      'categoryName': _s(info['categoryName'] ?? ''),
      'icon': _s(info['icon'] ?? ''),
      'size': (info['size'] as num?)?.toInt() ?? 0,
      'package': _s(info['package'] ?? ''),
      'filePath': _s(info['filePath'] ?? ''),
      'sha256': _s(info['sha256'] ?? ''),
      'installDir': _s(info['installDir'] ?? ''),
      'entry': _s(info['entry'] ?? ''),
      'runnable': info['runnable'] == true,
      'manifest': info['manifest'] is Map ? Map<String, dynamic>.from(info['manifest'] as Map) : <String, dynamic>{},
      'installedAt': now()
    });
    _commit();
  }

  Map<String, dynamic> pluginSettings(String pluginId) {
    final all = _map(_data['pluginSettings']);
    return _map(all[pluginId]);
  }

  Map<String, dynamic> patchPluginSettings(String pluginId, Map<String, dynamic> patch) {
    final all = _map(_data['pluginSettings']);
    final cur = _map(all[pluginId]);
    cur.addAll(patch);
    all[pluginId] = cur;
    _data['pluginSettings'] = all;
    _commit();
    return cur;
  }

  Map<String, dynamic> resetPluginSettings(String pluginId) {
    final all = _map(_data['pluginSettings']);
    all.remove(pluginId);
    _data['pluginSettings'] = all;
    _commit();
    return <String, dynamic>{};
  }

  String? pluginKvGet(String pluginId, String key) {
    final all = _map(_data['pluginKv']);
    final kv = _map(all[pluginId]);
    final v = kv[key];
    return v == null ? null : v.toString();
  }

  void pluginKvSet(String pluginId, String key, String value) {
    final all = _map(_data['pluginKv']);
    final kv = _map(all[pluginId]);
    kv[key] = value;
    all[pluginId] = kv;
    _data['pluginKv'] = all;
    _commit();
  }

  void pluginKvRemove(String pluginId, String key) {
    final all = _map(_data['pluginKv']);
    final kv = _map(all[pluginId]);
    kv.remove(key);
    all[pluginId] = kv;
    _data['pluginKv'] = all;
    _commit();
  }

  void uninstallPlugin(String id) {
    _list('installedPlugins').removeWhere((e) => _s((e as Map)['id']) == id);
    _commit();
  }

  List<Map<String, dynamic>> get downloadedComponents =>
      _list('downloadedComponents').map((e) => Map<String, dynamic>.from(e as Map)).toList();

  bool isComponentDownloaded(String id) => _list('downloadedComponents').any((e) => _s((e as Map)['id']) == id);

  void markComponentDownloaded(String id, Map<String, dynamic> info) {
    final list = _list('downloadedComponents');
    list.removeWhere((e) => _s((e as Map)['id']) == id);
    list.add({
      'id': id,
      'name': _s(info['name'] ?? id),
      'version': _s(info['version'] ?? ''),
      'executable': _s(info['executable'] ?? ''),
      'size': (info['size'] as num?)?.toInt() ?? 0,
      'sha256': _s(info['sha256'] ?? ''),
      'filePath': _s(info['filePath'] ?? ''),
      'downloadedAt': now()
    });
    _commit();
  }

  void removeComponentRecord(String id) {
    _list('downloadedComponents').removeWhere((e) => _s((e as Map)['id']) == id);
    _commit();
  }

  // ---------------------------------------------------------------- 设置 / 日志 / 诊断

  Map<String, dynamic> get settings => _map(_data['settings']);

  void setSettings(Map<String, dynamic> patch) {
    final s = _map(_data['settings']);
    s.addAll(patch);
    _data['settings'] = s;
    _commit();
  }

  String get serverBase {
    var base = _s(settings['serverBase']).trim();
    if (base.isEmpty) base = defaultServerBase;
    return base.endsWith('/') ? base.substring(0, base.length - 1) : base;
  }

  String get mode => _s(settings['mode']) == 'plugins' ? 'plugins' : 'keeper';

  List<String> get logs => (_list('logs')).map((e) => _s(e)).toList();

  void log(String message, [String level = 'INFO']) {
    final list = _list('logs');
    final ts = DateTime.now().toIso8601String();
    list.add('[$ts] [$level] $message');
    if (list.length > 300) list.removeRange(0, list.length - 300);
    _data['logs'] = list;
    // 日志不单独触发全量重绘，避免页面循环刷新
    _write();
  }

  void clearLogs() {
    _data['logs'] = <dynamic>[];
    _commit();
  }

  Map<String, dynamic> diagnostics() {
    final encoded = utf8.encode(jsonEncode(_data)).length;
    return {
      'app': '星匣工具箱',
      'version': appVersion,
      'platform': 'Android（Flutter 源码包）',
      'environment': 'Android 移动端本地完整版',
      'device': _map(_data['device']),
      'accountCount': accounts.length,
      'groupCount': groups.length,
      'customPlatformCount': customPlatforms.length,
      'installedPluginCount': installedPlugins.length,
      'downloadedComponentCount': downloadedComponents.length,
      'chatCount': chat.length,
      'requestCount': requests.length,
      'feedbackCount': feedback.length,
      'storageBytes': encoded,
      'storageKey': prefKey,
      'mode': mode,
      'serverBase': serverBase,
      'logsCount': logs.length,
      'generatedAt': DateTime.now().toIso8601String()
    };
  }

  String exportDiagnosticsText() {
    final data = diagnostics();
    data['logs'] = logs;
    data['accounts'] = accounts.map((a) => {
          'id': a['id'],
          'name': a['name'],
          'platform': a['platform'],
          'hasCookies': accountHasCookies(a),
          'cookieCount': accountCookies(a).length
        }).toList();
    return const JsonEncoder.withIndent('  ').convert(data);
  }

  Map<String, dynamic> checkUpdates(List<Map<String, dynamic>> catalogPlugins, List<Map<String, dynamic>> catalogComponents) {
    final pluginUpdates = <Map<String, dynamic>>[];
    for (final rec in installedPlugins) {
      for (final p in catalogPlugins) {
        if (p['id'] == rec['id'] && _s(p['version']) != _s(rec['version'])) {
          pluginUpdates.add({'id': p['id'], 'name': p['name'], 'currentVersion': rec['version'], 'latestVersion': p['version']});
        }
      }
    }
    final componentUpdates = <Map<String, dynamic>>[];
    for (final rec in downloadedComponents) {
      for (final c in catalogComponents) {
        if (c['id'] == rec['id']) {
          var latest = _s(c['latest']);
          if (latest.isEmpty && c['versions'] is List && (c['versions'] as List).isNotEmpty) {
            final last = (c['versions'] as List).last;
            latest = last is Map ? _s(last['version']) : '';
          }
          if (latest.isNotEmpty && latest != _s(rec['version'])) {
            componentUpdates.add({'id': c['id'], 'name': c['name'], 'installedVersion': rec['version'], 'latestVersion': latest});
          }
        }
      }
    }
    return {
      'currentVersion': appVersion,
      'pluginUpdates': pluginUpdates,
      'componentUpdates': componentUpdates,
      'checkedAt': now(),
      'note': '本地离线检查：对比已下载插件/组件记录与本地目录版本'
    };
  }
}
