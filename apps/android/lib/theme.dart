import 'package:flutter/material.dart';

class StarBoxColors {
  static const bg = Color(0xFF0B0D14);
  static const panel = Color(0xFF131725);
  static const card = Color(0xFF161B2A);
  static const border = Color(0x14FFFFFF);
  static const accent = Color(0xFF7C6CFF);
  static const accent2 = Color(0xFF22D3EE);
  static const text = Color(0xFFE9ECF7);
  static const muted = Color(0xFF8D95AD);
  static const faint = Color(0xFF5F6780);
}

ThemeData buildStarBoxTheme() {
  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: const ColorScheme.dark(
      primary: StarBoxColors.accent,
      onPrimary: Colors.white,
      secondary: StarBoxColors.accent2,
      onSecondary: Color(0xFF04222A),
      surface: StarBoxColors.panel,
      onSurface: StarBoxColors.text,
      background: StarBoxColors.bg,
    ),
    scaffoldBackgroundColor: StarBoxColors.bg,
  );
  return base.copyWith(
    appBarTheme: const AppBarTheme(
      backgroundColor: StarBoxColors.bg,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(color: StarBoxColors.text, fontSize: 20, fontWeight: FontWeight.w700),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: StarBoxColors.panel,
      hintStyle: const TextStyle(color: StarBoxColors.faint, fontSize: 13.5),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: StarBoxColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: StarBoxColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: StarBoxColors.accent, width: 1.4),
      ),
    ),
    navigationBarTheme: const NavigationBarThemeData(
      backgroundColor: Color(0xFF0E111C),
      surfaceTintColor: Colors.transparent,
      indicatorColor: Color(0x337C6CFF),
      height: 66,
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: const Color(0xFF1C2236),
      contentTextStyle: const TextStyle(color: StarBoxColors.text),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    dividerTheme: const DividerThemeData(color: StarBoxColors.border, thickness: 1),
  );
}

/// 统一的深色卡片容器
class StarCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;

  const StarCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap});

  @override
  Widget build(BuildContext context) {
    final content = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: StarBoxColors.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: StarBoxColors.border),
      ),
      child: child,
    );
    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: content,
      ),
    );
  }
}
