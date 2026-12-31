#!/usr/bin/env python3
"""把原安卓 Web 插件（android-web）去品牌化并打包到星匣安卓端 assets。

用法：python scripts/import-android-web-plugins.py [原安卓源码 plugins 目录]
输出：
  apps/android/assets/bundled_plugins/<id>-<version>.zpk
  apps/android/assets/icons/<id>.png
  apps/android/assets/android_plugins.json
"""
import os
import sys
import json
import hashlib
import zipfile
import shutil
import tempfile

SRC_DEFAULT = r'd:/USP 2026/Ai软件反编译/111330工具箱-1.0.7-Android-源码/plugins'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'apps', 'android', 'assets')
TEXT_EXTS = {'.html', '.htm', '.js', '.json', '.css', '.md', '.txt', '.xml', '.svg'}


def debrand(s):
    s = s.replace('com.111330.m.', 'com.starbox.m.')
    s = s.replace('https://111330.com', 'https://starbox.example')
    s = s.replace('111330 AI Studio', '星匣 AI Studio')
    s = s.replace('111330 Android shell', '星匣安卓宿主')
    s = s.replace('111330 安卓工具箱', '星匣工具箱')
    s = s.replace('urn:uuid:11133000-', 'urn:uuid:73746172-')
    s = s.replace('111330.com', '星匣工作室')
    s = s.replace('111330', '')
    return s


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else SRC_DEFAULT
    if not os.path.isdir(src):
        raise SystemExit('原安卓插件目录不存在：' + src)
    out_zpk = os.path.join(OUT, 'bundled_plugins')
    out_icons = os.path.join(OUT, 'icons')
    os.makedirs(out_zpk, exist_ok=True)
    os.makedirs(out_icons, exist_ok=True)
    work = tempfile.mkdtemp(prefix='starbox-android-plugins-')
    plugins = []
    try:
        for d in sorted(os.listdir(src)):
            pdir = os.path.join(src, d)
            manifest_path = os.path.join(pdir, 'manifest.json')
            if not os.path.isdir(pdir) or not os.path.exists(manifest_path):
                continue
            m = json.load(open(manifest_path, encoding='utf-8'))
            new_id = debrand(m['id'])
            outdir = os.path.join(work, new_id)
            for base, _dirs, files in os.walk(pdir):
                rel = os.path.relpath(base, pdir)
                for fn in files:
                    sp = os.path.join(base, fn)
                    dp = os.path.join(outdir, fn) if rel == '.' else os.path.join(outdir, rel, fn)
                    os.makedirs(os.path.dirname(dp), exist_ok=True)
                    if os.path.splitext(fn)[1].lower() in TEXT_EXTS:
                        try:
                            txt = open(sp, encoding='utf-8').read()
                            open(dp, 'w', encoding='utf-8', newline='').write(debrand(txt))
                        except Exception:
                            shutil.copyfile(sp, dp)
                    else:
                        shutil.copyfile(sp, dp)
            m['id'] = new_id
            m['author'] = '星匣工作室'
            for key in ('name', 'description'):
                if isinstance(m.get(key), str):
                    m[key] = debrand(m[key])
            json.dump(m, open(os.path.join(outdir, 'manifest.json'), 'w', encoding='utf-8'),
                      ensure_ascii=False, indent=2)
            version = str(m.get('version', '1.0.0'))
            zpk_name = f'{new_id}-{version}.zpk'
            zpk_path = os.path.join(out_zpk, zpk_name)
            with zipfile.ZipFile(zpk_path, 'w', zipfile.ZIP_DEFLATED) as z:
                for base, _dirs, files in os.walk(outdir):
                    for fn in sorted(files):
                        fp = os.path.join(base, fn)
                        arc = os.path.relpath(fp, outdir).replace(os.sep, '/')
                        z.write(fp, arc)
            icon_src = os.path.join(outdir, m.get('icon', 'icon.png'))
            if not os.path.exists(icon_src):
                icon_src = os.path.join(outdir, 'icon.png')
            icon_rel = ''
            if os.path.exists(icon_src):
                shutil.copyfile(icon_src, os.path.join(out_icons, f'{new_id}.png'))
                icon_rel = f'icons/{new_id}.png'
            data = open(zpk_path, 'rb').read()
            plugins.append({
                'id': new_id,
                'name': m.get('name', new_id),
                'version': version,
                'description': m.get('description', ''),
                'author': '星匣工作室',
                'category': m.get('category', '安卓插件'),
                'categoryName': m.get('category', '安卓插件'),
                'tags': ['安卓内置'],
                'featured': True,
                'sortWeight': 20000,
                'icon': icon_rel,
                'package': f'bundled_plugins/{zpk_name}',
                'size': len(data),
                'sha256': hashlib.sha256(data).hexdigest(),
                'downloads': 0,
                'runtime': 'android-web',
                'entry': m.get('entry', 'index.html'),
            })
            print(new_id, version, len(data))
        json.dump({'schema': 1, 'runtime': 'android-web', 'total': len(plugins), 'plugins': plugins},
                  open(os.path.join(OUT, 'android_plugins.json'), 'w', encoding='utf-8'),
                  ensure_ascii=False, indent=2)
        print('TOTAL', len(plugins))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()
