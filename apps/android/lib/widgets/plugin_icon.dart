import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../theme.dart';

class PluginIcon extends StatelessWidget {
  final PluginModel plugin;
  final double size;

  const PluginIcon({super.key, required this.plugin, this.size = 48});

  @override
  Widget build(BuildContext context) {
    final initial = plugin.name.trim().isEmpty ? '★' : plugin.name.trim().substring(0, 1);
    final fallback = Center(
      child: Text(
        initial,
        style: TextStyle(
          color: const Color(0xFFCFD6FF),
          fontSize: size * 0.38,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.26),
        gradient: const LinearGradient(
          colors: [Color(0x407C6CFF), Color(0x2222D3EE)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        border: Border.all(color: StarBoxColors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: plugin.icon.isEmpty
          ? fallback
          : Image.asset(
              'assets/${plugin.icon}',
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => fallback,
            ),
    );
  }
}
