class PluginModel {
  final String id;
  final String name;
  final String version;
  final String description;
  final String author;
  final String category;
  final String categoryName;
  final List<String> tags;
  final bool featured;
  final int sortWeight;
  final bool standalone;
  final List<String> permissions;
  final String icon;
  final String packagePath;
  final int size;
  final String sha256;
  final int downloads;
  final String runtime;
  final String entry;

  const PluginModel({
    required this.id,
    required this.name,
    required this.version,
    required this.description,
    required this.author,
    required this.category,
    required this.categoryName,
    required this.tags,
    required this.featured,
    required this.sortWeight,
    required this.standalone,
    required this.permissions,
    required this.icon,
    required this.packagePath,
    required this.size,
    required this.sha256,
    required this.downloads,
    this.runtime = '',
    this.entry = '',
  });

  factory PluginModel.fromJson(Map<String, dynamic> json) {
    return PluginModel(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      version: (json['version'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      author: (json['author'] ?? '星匣工作室').toString(),
      category: (json['category'] ?? 'other').toString(),
      categoryName: (json['categoryName'] ?? '其他工具').toString(),
      tags: (json['tags'] as List? ?? const []).map((e) => e.toString()).toList(),
      featured: json['featured'] == true,
      sortWeight: (json['sortWeight'] as num?)?.toInt() ?? 0,
      standalone: json['standalone'] == true,
      permissions: (json['permissions'] as List? ?? const []).map((e) => e.toString()).toList(),
      icon: (json['icon'] ?? '').toString(),
      packagePath: (json['package'] ?? '').toString(),
      size: (json['size'] as num?)?.toInt() ?? 0,
      sha256: (json['sha256'] ?? '').toString(),
      downloads: (json['downloads'] as num?)?.toInt() ?? 0,
      runtime: (json['runtime'] ?? '').toString(),
      entry: (json['entry'] ?? '').toString(),
    );
  }

  bool get isAndroidWeb => runtime == 'android-web';

  String get packageName => packagePath.split('/').last;

  String get sizeText {
    if (size < 1024) return '$size B';
    if (size < 1024 * 1024) return '${(size / 1024).toStringAsFixed(1)} KB';
    return '${(size / 1024 / 1024).toStringAsFixed(2)} MB';
  }
}

class CategoryModel {
  final String id;
  final String name;
  final int count;

  const CategoryModel({required this.id, required this.name, required this.count});

  factory CategoryModel.fromJson(Map<String, dynamic> json) {
    return CategoryModel(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      count: (json['count'] as num?)?.toInt() ?? 0,
    );
  }
}
