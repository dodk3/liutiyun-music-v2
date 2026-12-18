#!/usr/bin/env python3
"""把 index.html 生成为 pro.html（同一套功能，只换皮肤）。
用法：python3 scripts/make-pro.py
任何对 index.html 的改动，跑一次这个脚本，Pro 版自动同步，不会漂移。"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'index.html').read_text(encoding='utf-8')
out = src
out = out.replace('<html lang="zh-CN" data-theme="dark">',
                  '<html lang="zh-CN" data-theme="dark" data-skin="pro">', 1)
out = out.replace('<title>流体云音乐 V4</title>', '<title>流体云 Pro · 沉浸</title>', 1)
out = out.replace('<meta name="build" content="', '<meta name="build" content="pro-', 1)
out = out.replace('<link rel="stylesheet" href="assets/wide.css?v=34">',
                  '<link rel="stylesheet" href="assets/wide.css?v=34">\n<link rel="stylesheet" href="assets/pro.css?v=34">', 1)
# Pro 固定深色：不跟随系统浅色
out = out.replace('<body>', '<body class="skin-pro">', 1)
out = out.replace('流体云<small>V4</small>', '流体云<small>PRO</small>', 1)
(root / 'pro.html').write_text(out, encoding='utf-8')
print('pro.html generated', len(out), 'bytes')
