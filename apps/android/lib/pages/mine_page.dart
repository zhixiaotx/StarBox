import 'package:flutter/material.dart';

import '../services/store_service.dart';
import '../theme.dart';
import '../widgets/ui_kit.dart';
import 'extra_pages.dart';

/// 我的 / 个人中心：本地账户、会员套餐、卡密、邀请、设备、宠物挂件，以及常用功能入口。
class MinePage extends StatefulWidget {
  const MinePage({super.key});

  @override
  State<MinePage> createState() => _MinePageState();
}

class _MinePageState extends State<MinePage> {
  final StoreService _store = StoreService.instance;
  final _usernameCtrl = TextEditingController();
  final _nicknameCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _cardCtrl = TextEditingController();
  final _inviteCtrl = TextEditingController();
  final _oldPwdCtrl = TextEditingController();
  final _newPwdCtrl = TextEditingController();
  final _confirmPwdCtrl = TextEditingController();
  final _petNameCtrl = TextEditingController(text: '小星');
  bool _registerMode = false;
  int _tab = 0;
  String _cardPlan = 'month';
  bool _petEnabled = false;
  String _petStyle = 'star';

  @override
  void initState() {
    super.initState();
    final pet = _store.profile['pet'] as Map? ?? {};
    _petEnabled = pet['enabled'] == true;
    _petStyle = '${pet['style'] ?? 'star'}';
    _petNameCtrl.text = '${pet['name'] ?? '小星'}';
  }

  @override
  void dispose() {
    _usernameCtrl.dispose();
    _nicknameCtrl.dispose();
    _passwordCtrl.dispose();
    _cardCtrl.dispose();
    _inviteCtrl.dispose();
    _oldPwdCtrl.dispose();
    _newPwdCtrl.dispose();
    _confirmPwdCtrl.dispose();
    _petNameCtrl.dispose();
    super.dispose();
  }

  String _err(Object e) => '$e'.replaceFirst('Exception: ', '');

  void _submitAuth() {
    try {
      if (_registerMode) {
        _store.register(username: _usernameCtrl.text, nickname: _nicknameCtrl.text, password: _passwordCtrl.text);
        showSnack(context, '注册成功，欢迎使用星匣工具箱');
      } else {
        _store.login(username: _usernameCtrl.text, password: _passwordCtrl.text);
        showSnack(context, '登录成功');
      }
      _passwordCtrl.clear();
    } catch (e) {
      showSnack(context, _err(e));
    }
  }

  Future<void> _logout() async {
    final ok = await showConfirm(context, '退出登录', '确定退出当前本地账号吗？账号数据会保留在本机。', okText: '退出登录');
    if (!ok) return;
    _store.logout();
    setState(() => _registerMode = false);
    if (mounted) showSnack(context, '已退出登录');
  }

  Future<void> _open(Widget page) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => page));
  }

  String _fmtTime(dynamic ts) {
    final v = (ts as num?)?.toInt() ?? 0;
    if (v <= 0) return '—';
    final d = DateTime.fromMillisecondsSinceEpoch(v);
    String p(int x) => x.toString().padLeft(2, '0');
    return '${d.year}-${p(d.month)}-${p(d.day)} ${p(d.hour)}:${p(d.minute)}';
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) {
        final p = _store.profile;
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 30),
          children: [
            if (p['loggedIn'] != true) _authCard() else _profileContent(p),
            const SizedBox(height: 18),
            const Text('常用功能', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            StarCard(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  _linkTile(Icons.settings_outlined, '设置与诊断', '服务器、备份、日志与更新', () => _open(const SettingsPage())),
                  _linkTile(Icons.campaign_outlined, '公告与需求', '公告、软件需求、问题反馈', () => _open(const NoticesPage())),
                  _linkTile(Icons.chat_bubble_outline_rounded, '社区聊天室', '本地社区留言板', () => _open(const ChatPage())),
                  _linkTile(Icons.download_rounded, '下载中心', '插件包 / 组件包下载任务', () => _open(const DownloadsPage())),
                  _linkTile(Icons.widgets_outlined, '组件中心', 'FFmpeg / yt-dlp 等本地组件', () => _open(const ComponentsPage())),
                  _linkTile(Icons.explore_outlined, '应用中心', '快捷入口与平台导航', () => _open(const AppsPage())),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const StarCard(
              padding: EdgeInsets.all(14),
              child: Text(
                '星匣工具箱（StarBox）· 安卓端 V1.0.0\n与电脑端、网页端保持同一套功能矩阵：所有账号 Cookie、本地账户密码哈希与备份数据只保存在本机应用数据中，请妥善保管并定期导出备份。',
                style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.65),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _authCard() {
    return StarCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('星匣个人中心', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          const Text('本地浏览器账户体系：数据保存在本机，离线可用，无需联网。支持本地会员、卡密兑换、邀请好友、订单与授权记录。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
          const SizedBox(height: 12),
          Row(
            children: [
              ChoiceChip(label: const Text('登录'), selected: !_registerMode, onSelected: (_) => setState(() => _registerMode = false)),
              const SizedBox(width: 8),
              ChoiceChip(label: const Text('注册本地账号'), selected: _registerMode, onSelected: (_) => setState(() => _registerMode = true)),
            ],
          ),
          const SizedBox(height: 10),
          TextField(controller: _usernameCtrl, decoration: const InputDecoration(labelText: '用户名', hintText: '2-24 位字母 / 数字 / 下划线 / 中文')),
          if (_registerMode) ...[
            const SizedBox(height: 8),
            TextField(controller: _nicknameCtrl, decoration: const InputDecoration(labelText: '昵称（可选）')),
          ],
          const SizedBox(height: 8),
          TextField(controller: _passwordCtrl, obscureText: true, decoration: const InputDecoration(labelText: '密码', hintText: '至少 6 位')),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _submitAuth,
              style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent, padding: const EdgeInsets.symmetric(vertical: 13), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
              child: Text(_registerMode ? '注册并登录' : '登录', style: const TextStyle(fontWeight: FontWeight.w700)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _profileContent(Map<String, dynamic> p) {
    final user = p['user'] as Map? ?? {};
    final member = p['membership'] as Map? ?? {};
    final active = member['active'] == true;
    final nickname = '${user['nickname'] ?? user['username'] ?? '星'}';
    final tabs = ['会员与卡密', '邀请好友', '账号与设备', '桌宠设置'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        StarCard(
          padding: const EdgeInsets.all(15),
          child: Row(
            children: [
              CircleAvatar(
                radius: 26,
                backgroundColor: const Color(0x337C6CFF),
                child: Text(nickname.trim().isEmpty ? '星' : nickname.trim().substring(0, 1).toUpperCase(), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: Color(0xFFDDD8FF))),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(nickname, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                        starPill(
                          active ? '${member['planName'] ?? '本地会员'} · 剩余 ${member['daysLeft']} 天' : '普通用户 · 本地功能全开',
                          color: active ? const Color(0xFF6EE7B7) : StarBoxColors.muted,
                          bg: active ? const Color(0x1F34D399) : const Color(0x0FFFFFFF),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text('用户名：${user['username'] ?? ''} · 注册于 ${_fmtTime(user['createdAt'])}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                    Text('到期时间：${active ? _fmtTime(member['expiresAt']) : '未开通（可免费开通或使用卡密兑换）'}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                  ],
                ),
              ),
              TextButton(onPressed: _logout, child: const Text('退出', style: TextStyle(fontSize: 12.5, color: StarBoxColors.muted))),
            ],
          ),
        ),
        const SizedBox(height: 12),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: tabs.asMap().entries.map((e) {
              final idx = e.key;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(e.value),
                  selected: _tab == idx,
                  onSelected: (_) => setState(() => _tab = idx),
                  showCheckmark: false,
                  selectedColor: const Color(0x337C6CFF),
                  backgroundColor: StarBoxColors.panel,
                  side: BorderSide(color: _tab == idx ? const Color(0x807C6CFF) : StarBoxColors.border),
                  labelStyle: TextStyle(fontSize: 12.5, color: _tab == idx ? const Color(0xFFDDD8FF) : StarBoxColors.muted, fontWeight: _tab == idx ? FontWeight.w600 : FontWeight.w400),
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 10),
        if (_tab == 0) _memberTab(p),
        if (_tab == 1) _inviteTab(p),
        if (_tab == 2) _accountTab(p),
        if (_tab == 3) _petTab(p),
      ],
    );
  }

  Widget _memberTab(Map<String, dynamic> p) {
    final member = p['membership'] as Map? ?? {};
    final plans = (p['plans'] as List?) ?? StoreService.plans;
    final orders = (p['orders'] as List?) ?? [];
    final entitlements = (p['entitlements'] as List?) ?? [];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        starSectionTitle('会员套餐（本地离线版免费开通）'),
        ...plans.map((plan) {
          final m = plan as Map;
          final activePlan = member['active'] == true && member['planId'] == m['id'];
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: StarCard(
              padding: const EdgeInsets.all(13),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text('${m['name']}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                            const SizedBox(width: 6),
                            if (activePlan) starPill('当前', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text('有效期 ${(m['days'] as num?)?.toInt() == 36500 ? '长期' : '${m['days']} 天'} · ￥0 本地版免费', style: const TextStyle(fontSize: 12, color: StarBoxColors.muted)),
                        Text('${m['desc'] ?? ''}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                      ],
                    ),
                  ),
                  FilledButton(
                    onPressed: () {
                      try {
                        _store.purchasePlan('${m['id']}');
                        showSnack(context, '已开通${m['name']}，到期时间 ${_fmtTime(_store.profile['membership']['expiresAt'])}');
                      } catch (e) {
                        showSnack(context, _err(e));
                      }
                    },
                    style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                    child: const Text('立即开通', style: TextStyle(fontSize: 12.5)),
                  ),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 10),
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('🎟️ 卡密兑换', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              const Text('输入本地卡密（格式：SBX-XXXXX-XXXXX-XXX）。本地离线版卡密由内置算法生成并带校验，可用于体验卡密兑换流程。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.55)),
              const SizedBox(height: 10),
              TextField(controller: _cardCtrl, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(hintText: 'SBX-XXXXX-XXXXX-XXX')),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: _cardPlan,
                      dropdownColor: StarBoxColors.panel,
                      isExpanded: true,
                      items: StoreService.plans
                          .map((x) => DropdownMenuItem(value: '${x['id']}', child: Text('${x['name']}（${(x['days'] as num?) == 36500 ? '长期' : '${x['days']}天'}）', style: const TextStyle(fontSize: 12.5))))
                          .toList(),
                      onChanged: (v) => setState(() => _cardPlan = v ?? 'month'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    onPressed: () {
                      final res = _store.generateLocalCard(_cardPlan);
                      _cardCtrl.text = '${res['code']}';
                      showSnack(context, '已生成本地体验卡密（${res['planName']} ${res['days']} 天），点击「立即兑换」即可使用');
                    },
                    style: OutlinedButton.styleFrom(foregroundColor: StarBoxColors.text, side: const BorderSide(color: StarBoxColors.border)),
                    child: const Text('生成体验卡密', style: TextStyle(fontSize: 12.5)),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () {
                    try {
                      _store.redeemCard(_cardCtrl.text);
                      showSnack(context, '卡密兑换成功，会员有效期至 ${_fmtTime(_store.profile['membership']['expiresAt'])}');
                      _cardCtrl.clear();
                    } catch (e) {
                      showSnack(context, _err(e));
                    }
                  },
                  style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                  child: const Text('立即兑换'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        starSectionTitle('🧾 我的订单（${orders.length}）'),
        if (orders.isEmpty)
          const Text('暂无订单，开通套餐或兑换卡密后会记录在这里。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint))
        else
          ...orders.take(20).map((o) {
            final m = o as Map;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: StarCard(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${m['title']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                          Text('${_fmtTime(m['createdAt'])}${('${m['note'] ?? ''}').isNotEmpty ? ' · ${m['note']}' : ''}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                        ],
                      ),
                    ),
                    starPill('${m['status'] ?? ''}', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                  ],
                ),
              ),
            );
          }),
        const SizedBox(height: 10),
        starSectionTitle('📜 已购授权 / 权益记录（${entitlements.length}）'),
        if (entitlements.isEmpty)
          const Text('暂无授权记录。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint))
        else
          ...entitlements.map((e) {
            final m = e as Map;
            final source = '${m['source'] ?? ''}' == 'card' ? '卡密兑换' : ('${m['source'] ?? ''}' == 'plan' ? '套餐开通' : ('${m['source'] ?? ''}' == 'invite' ? '邀请奖励' : '${m['source'] ?? ''}'));
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: StarCard(
                padding: const EdgeInsets.all(11),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('会员权益 · ${m['planName'] ?? m['planId'] ?? ''}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                          Text('来源：$source · ${m['days']} 天 · 到期 ${_fmtTime(m['expiresAt'])}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.5)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _inviteTab(Map<String, dynamic> p) {
    final code = '${p['inviteCode'] ?? ''}';
    final invitedBy = '${p['invitedBy'] ?? ''}';
    final invites = (p['invites'] as List?) ?? [];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('🎁 我的邀请码', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(color: const Color(0xFF10131D), borderRadius: BorderRadius.circular(11), border: Border.all(color: const Color(0x557C6CFF))),
                child: Row(
                  children: [
                    Expanded(child: SelectableText(code.isEmpty ? '—' : code, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, letterSpacing: 1.5, fontFamily: 'monospace'))),
                    TextButton.icon(
                      onPressed: () => copyText(context, code, '已复制邀请码'),
                      icon: const Icon(Icons.copy_rounded, size: 16),
                      label: const Text('复制', style: TextStyle(fontSize: 12.5)),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              const Text('邀请好友注册本地账号并填写你的邀请码后，会记录在下方邀请列表；被邀请人可获得 7 天本地会员奖励。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
            ],
          ),
        ),
        const SizedBox(height: 12),
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('填写好友邀请码', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _inviteCtrl,
                      enabled: invitedBy.isEmpty,
                      textCapitalization: TextCapitalization.characters,
                      decoration: InputDecoration(hintText: invitedBy.isEmpty ? '输入好友邀请码（如 SBXABC123）' : '已绑定：$invitedBy'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: invitedBy.isNotEmpty
                        ? null
                        : () {
                            try {
                              _store.applyInvite(_inviteCtrl.text);
                              _inviteCtrl.clear();
                              showSnack(context, '邀请码已绑定，已获得 7 天本地会员奖励');
                            } catch (e) {
                              showSnack(context, _err(e));
                            }
                          },
                    style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                    child: Text(invitedBy.isEmpty ? '绑定' : '已绑定'),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        starSectionTitle('👥 已邀请好友（${invites.length}）'),
        if (invites.isEmpty)
          const Text('还没有好友使用你的邀请码。可在同一设备注册第二个本地账号并填写你的邀请码来体验邀请流程。', style: TextStyle(fontSize: 12.5, color: StarBoxColors.faint, height: 1.6))
        else
          ...invites.map((i) {
            final m = i as Map;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: StarCard(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${m['nickname'] ?? m['username'] ?? ''}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                          Text('${m['username'] ?? ''} · ${_fmtTime(m['joinedAt'])}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                        ],
                      ),
                    ),
                    starPill('已加入', color: const Color(0xFFC4BCFF), bg: const Color(0x337C6CFF)),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _accountTab(Map<String, dynamic> p) {
    final user = p['user'] as Map? ?? {};
    final device = p['device'] as Map? ?? {};
    final member = p['membership'] as Map? ?? {};
    final diag = _store.diagnostics();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('🔐 修改密码', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              TextField(controller: _oldPwdCtrl, obscureText: true, decoration: const InputDecoration(labelText: '当前密码')),
              const SizedBox(height: 8),
              TextField(controller: _newPwdCtrl, obscureText: true, decoration: const InputDecoration(labelText: '新密码（至少 6 位）')),
              const SizedBox(height: 8),
              TextField(controller: _confirmPwdCtrl, obscureText: true, decoration: const InputDecoration(labelText: '确认新密码')),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () {
                    if (_newPwdCtrl.text != _confirmPwdCtrl.text) {
                      showSnack(context, '两次输入的新密码不一致');
                      return;
                    }
                    try {
                      _store.changePassword(oldPassword: _oldPwdCtrl.text, newPassword: _newPwdCtrl.text);
                      _oldPwdCtrl.clear();
                      _newPwdCtrl.clear();
                      _confirmPwdCtrl.clear();
                      showSnack(context, '密码修改成功');
                    } catch (e) {
                      showSnack(context, _err(e));
                    }
                  },
                  style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
                  child: const Text('保存新密码'),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('💻 设备管理', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              Row(
                children: [
                  const Icon(Icons.phone_android_rounded, size: 20, color: StarBoxColors.accent2),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${device['name'] ?? 'Android 设备'}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                        Text('设备 ID：${device['id'] ?? '—'} · ${device['platform'] ?? 'android'}', style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
                      ],
                    ),
                  ),
                  starPill('当前设备', color: const Color(0xFF6EE7B7), bg: const Color(0x1F34D399)),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        StarCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('📋 账号与存储', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              _kvRow('用户名', '${user['username'] ?? ''}'),
              _kvRow('昵称', '${user['nickname'] ?? ''}'),
              _kvRow('注册时间', _fmtTime(user['createdAt'])),
              _kvRow('会员状态', member['active'] == true ? '${member['planName']}，到期 ${_fmtTime(member['expiresAt'])}' : '未开通'),
              _kvRow('数据位置', '应用本地 SharedPreferences（键名 ${StoreService.prefKey}，约 ${(_store.diagnostics()['storageBytes'] as num) / 1024} KB）'),
              const SizedBox(height: 4),
              const Text('账号数据仅保存在本机，不进行云同步；更换设备或重装前请到「账号工作台 → 备份 / 导入」导出 JSON 备份。', style: TextStyle(fontSize: 11.5, color: StarBoxColors.faint, height: 1.6)),
            ],
          ),
        ),
      ],
    );
  }

  Widget _petTab(Map<String, dynamic> p) {
    const styles = [('star', '小星星', '⭐'), ('cat', '星喵', '🐱'), ('robot', '星机', '🤖')];
    return StarCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('⭐ 桌面宠物 / 挂件设置', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          const Text('开启后将在应用页面右下角显示一个可关闭的悬浮宠物挂件（安卓端以应用内挂件形式呈现）；关闭后不影响任何功能。', style: TextStyle(fontSize: 12, color: StarBoxColors.muted, height: 1.6)),
          const SizedBox(height: 6),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            activeColor: StarBoxColors.accent,
            title: const Text('启用页面宠物挂件', style: TextStyle(fontSize: 13.5)),
            value: _petEnabled,
            onChanged: (v) => setState(() => _petEnabled = v),
          ),
          const SizedBox(height: 6),
          const Text('宠物形象', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
          const SizedBox(height: 6),
          Row(
            children: styles.map((s) {
              final active = _petStyle == s.$1;
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(12),
                    onTap: () => setState(() => _petStyle = s.$1),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: active ? const Color(0x2E7C6CFF) : StarBoxColors.panel,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: active ? const Color(0x807C6CFF) : StarBoxColors.border),
                      ),
                      child: Column(
                        children: [
                          Text(s.$3, style: const TextStyle(fontSize: 24)),
                          const SizedBox(height: 3),
                          Text(s.$2, style: TextStyle(fontSize: 12, color: active ? const Color(0xFFDDD8FF) : StarBoxColors.muted)),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 12),
          const Text('宠物名字（最多 12 个字）', style: TextStyle(fontSize: 12, color: StarBoxColors.muted)),
          const SizedBox(height: 6),
          TextField(controller: _petNameCtrl, maxLength: 12, decoration: const InputDecoration(counterText: '')),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: () {
                _store.setPet({'enabled': _petEnabled, 'style': _petStyle, 'name': _petNameCtrl.text});
                showSnack(context, _petEnabled ? '宠物挂件已启用' : '宠物挂件已关闭');
              },
              style: FilledButton.styleFrom(backgroundColor: StarBoxColors.accent),
              child: const Text('保存设置'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _kvRow(String key, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 74, child: Text(key, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.faint))),
          Expanded(child: Text(value.isEmpty ? '—' : value, style: const TextStyle(fontSize: 12.5, height: 1.5))),
        ],
      ),
    );
  }

  Widget _linkTile(IconData icon, String title, String subtitle, VoidCallback onTap) {
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 10),
      dense: true,
      leading: Icon(icon, size: 20, color: StarBoxColors.accent2),
      title: Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
      subtitle: Text(subtitle, style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint)),
      trailing: const Icon(Icons.chevron_right_rounded, color: StarBoxColors.faint, size: 20),
      onTap: onTap,
    );
  }
}
