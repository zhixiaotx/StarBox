import 'package:flutter/material.dart';

import '../models/plugin.dart';
import '../services/store_service.dart';
import '../theme.dart';
import 'plugin_icon.dart';

class PluginCard extends StatelessWidget {
  final PluginModel plugin;
  final VoidCallback onTap;

  const PluginCard({super.key, required this.plugin, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return StarCard(
      padding: const EdgeInsets.all(14),
      onTap: onTap,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PluginIcon(plugin: plugin, size: 48),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  plugin.name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, height: 1.35),
                ),
                const SizedBox(height: 2),
                Text(
                  'v${plugin.version} · ${plugin.author}',
                  style: const TextStyle(fontSize: 11.5, color: StarBoxColors.faint),
                ),
                const SizedBox(height: 6),
                Text(
                  plugin.description.isEmpty ? '暂无描述' : plugin.description,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12.5, color: StarBoxColors.muted, height: 1.5),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    _Tag(text: plugin.categoryName),
                    if (plugin.featured) ...[
                      const SizedBox(width: 6),
                      const _Tag(text: '精选', color: Color(0xFFFCD34D), bg: Color(0x1AFBBF24)),
                    ],
                    if (StoreService.instance.isPluginInstalled(plugin.id)) ...[
                      const SizedBox(width: 6),
                      const _Tag(text: '已下载', color: Color(0xFF6EE7B7), bg: Color(0x1F34D399)),
                    ],
                    const Spacer(),
                    Text(
                      plugin.sizeText,
                      style: const TextStyle(fontSize: 11, color: StarBoxColors.faint),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  final String text;
  final Color color;
  final Color bg;

  const _Tag({required this.text, this.color = StarBoxColors.muted, this.bg = const Color(0x0FFFFFFF)});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text(text, style: TextStyle(fontSize: 11, color: color)),
    );
  }
}
