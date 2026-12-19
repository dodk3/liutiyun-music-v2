#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
一键发版号：同步 index.html 的 build 号、全部 ?v= 资源版本、sw.js 缓存名，
然后重新生成 pro.html。

用法：
  python3 scripts/bump.py 7.4.1            # 指定语义版本，日期默认今天
  python3 scripts/bump.py 7.4.1 20261220   # 指定 build 日期
  python3 scripts/bump.py                  # 只把资源 ?v 与 SW 缓存 +1，不改语义版本

注意：新增的 js/css 还需手动加进 sw.js 的 SHELL 列表（脚本只改缓存名）。
"""
import datetime
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SW = ROOT / "sw.js"


def main():
    sem = sys.argv[1] if len(sys.argv) > 1 else None
    date = sys.argv[2] if len(sys.argv) > 2 else datetime.date.today().strftime("%Y%m%d")

    html = INDEX.read_text(encoding="utf-8")

    m = re.search(r"\?v=(\d+)", html)
    if not m:
        print("找不到 ?v= 版本号")
        sys.exit(1)
    old_v = int(m.group(1))
    new_v = old_v + 1
    html = re.sub(r"\?v=\d+", "?v=%d" % new_v, html)

    if sem:
        new_build = "%s-%s" % (sem, date)
        html2, n = re.subn(
            r'(<meta name="build" content=")[^"]+(")',
            lambda mm: mm.group(1) + new_build + mm.group(2),
            html, count=1)
        if n == 0:
            print("找不到 build meta")
            sys.exit(1)
        html = html2
        print("build ->", new_build)

    INDEX.write_text(html, encoding="utf-8")

    sw = SW.read_text(encoding="utf-8")
    sw2, n = re.subn(r"liuti-v\d+-\d+", "liuti-v7-%d" % new_v, sw, count=1)
    if n:
        SW.write_text(sw2, encoding="utf-8")
        print("sw cache -> liuti-v7-%d" % new_v)
    else:
        print("警告：未匹配到 SW CACHE 名，未改 sw.js")

    print("asset ?v: %d -> %d" % (old_v, new_v))

    pro = ROOT / "scripts" / "make-pro.py"
    if pro.exists():
        subprocess.run([sys.executable, str(pro)], check=True)

    print("\n完成。检查无误后提交：")
    print("  git add -A && git commit -m 'release v%s (?v=%d)'" % (sem or "bump", new_v))
    print("  git push origin main && bash scripts/sync-pro-repo.sh")


if __name__ == "__main__":
    main()
