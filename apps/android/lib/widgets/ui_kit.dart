import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme.dart';

void showSnack(BuildContext context, String message) {
  if (!context.mounted) return;
  ScaffoldMessenger.of(context).hideCurrentSnackBar();
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

Future<bool> showConfirm(
  BuildContext context,
  String title,
  String message, {
  String okText = '确定',
  bool danger = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: StarBoxColors.panel,
      title: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      content: Text(message, style: const TextStyle(fontSize: 13.5, color: StarBoxColors.muted, height: 1.6)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消', style: TextStyle(color: StarBoxColors.muted))),
        FilledButton(
          onPressed: () => Navigator.pop(ctx, true),
          style: FilledButton.styleFrom(backgroundColor: danger ? const Color(0xFFDC2626) : StarBoxColors.accent),
          child: Text(okText),
        ),
      ],
    ),
  );
  return result == true;
}

Future<void> copyText(BuildContext context, String text, [String message = '已复制到剪贴板']) async {
  if (text.trim().isEmpty) {
    showSnack(context, '没有可复制的内容');
    return;
  }
  await Clipboard.setData(ClipboardData(text: text));
  if (context.mounted) showSnack(context, message);
}

Future<String?> readClipboardText() async {
  try {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    return data?.text;
  } catch (_) {
    return null;
  }
}

Widget starPill(String text, {Color color = StarBoxColors.muted, Color bg = const Color(0x0FFFFFFF)}) {
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
    child: Text(text, style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w600)),
  );
}

Widget starEmpty(String title, String desc, {IconData icon = Icons.inbox_rounded}) {
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 20),
    child: Column(
      children: [
        Icon(icon, size: 46, color: StarBoxColors.faint),
        const SizedBox(height: 12),
        Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(desc, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.6)),
      ],
    ),
  );
}

Widget starSectionTitle(String title, {Widget? trailing}) {
  return Padding(
    padding: const EdgeInsets.fromLTRB(4, 6, 0, 8),
    child: Row(
      children: [
        Expanded(child: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
        if (trailing != null) trailing,
      ],
    ),
  );
}

Future<String?> showTextInputDialog(
  BuildContext context, {
  required String title,
  String label = '',
  String initial = '',
  String hint = '',
  int maxLines = 1,
  bool pasteButton = true,
}) {
  final controller = TextEditingController(text: initial);
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: StarBoxColors.panel,
      title: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      content: SizedBox(
        width: 520,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (label.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(label, style: const TextStyle(fontSize: 12, color: StarBoxColors.muted))),
            TextField(
              controller: controller,
              maxLines: maxLines,
              minLines: maxLines > 1 ? 3 : 1,
              style: const TextStyle(fontSize: 13),
              decoration: InputDecoration(hintText: hint),
            ),
            if (pasteButton)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () async {
                    final text = await readClipboardText();
                    if (text != null) controller.text = text;
                  },
                  child: const Text('从剪贴板粘贴'),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('取消', style: TextStyle(color: StarBoxColors.muted))),
        FilledButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('确定')),
      ],
    ),
  );
}
