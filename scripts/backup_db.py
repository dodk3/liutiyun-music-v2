#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
流体云音乐 · SQLite 全库逻辑备份

通过 tiana CLI 导出指定实例的全部用户表：
  - schema.sql   建表/索引/视图定义
  - data/*.json  每张表的完整数据（UTF-8、缩进）
  - data.sql     可选的 INSERT 语句（恢复到【空库】用）
  - manifest.json 备份时间、实例、各表行数

打包为 backups/db/<前缀>-<时间戳>.tar.gz，并按份数清理旧包。

配置优先级：命令行参数 > 环境变量 > backups/backup.env。
注意：脚本不会读取或打印登录 Token；tiana 自行使用登录态/TIANA_TOKEN。

用法：
  python3 scripts/backup_db.py
  python3 scripts/backup_db.py --instance sqlite-xxxx --ca-file /path/ca.pem
  python3 scripts/backup_db.py --branch production --keep 20
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ENV = ROOT / "backups" / "backup.env"
DEFAULT_OUT = ROOT / "backups" / "db"


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        os.environ.setdefault(k, v)


def parse_cli_json(stdout: str):
    text = (stdout or "").strip()
    if not text:
        return []
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"(\[.*\]|\{.*\})", text, re.S)
        if not m:
            raise
        return json.loads(m.group(1))


def run_sql(tiana: str, instance: str, ca_file: str, branch: str,
            sql: str, timeout: int) -> list:
    cmd = [tiana]
    if ca_file:
        cmd += ["--ca-file", ca_file]
    cmd += ["sqlite", "shell"]
    if branch:
        cmd += ["--branch", branch]
    cmd += [instance, "-e", sql, "--format", "json"]

    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if p.returncode != 0:
        detail = (p.stderr or p.stdout or "").strip()[-800:]
        raise RuntimeError(f"tiana 退出码 {p.returncode}：{detail}")
    data = parse_cli_json(p.stdout)
    if isinstance(data, dict):
        # 某些版本可能返回 {"rows": [...]} 形态
        for key in ("rows", "result", "data"):
            if isinstance(data.get(key), list):
                return data[key]
        return [data]
    return data if isinstance(data, list) else []


def quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


def sql_value(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (dict, list)):
        v = json.dumps(v, ensure_ascii=False)
    return "'" + str(v).replace("'", "''") + "'"


def build_insert_sql(table: str, rows: list) -> str:
    if not rows:
        return ""
    cols = list(rows[0].keys())
    col_sql = ", ".join(quote_ident(c) for c in cols)
    lines = [f"INSERT INTO {quote_ident(table)} ({col_sql}) VALUES"]
    value_rows = []
    for r in rows:
        value_rows.append("  (" + ", ".join(sql_value(r.get(c)) for c in cols) + ")")
    return lines[0] + "\n" + ",\n".join(value_rows) + ";\n"


def cleanup_old(out_dir: Path, prefix: str, keep: int) -> None:
    if keep <= 0:
        return
    packs = sorted(out_dir.glob(f"{prefix}-*.tar.gz"),
                   key=lambda p: p.stat().st_mtime, reverse=True)
    for old in packs[keep:]:
        old.unlink(missing_ok=True)
        print(f"  清理旧备份 {old.name}")


def main() -> int:
    load_env_file(DEFAULT_ENV)

    ap = argparse.ArgumentParser(description="流体云 SQLite 全库备份")
    ap.add_argument("--instance", default=os.environ.get("TIANA_SQLITE_INSTANCE", ""),
                    help="tiana SQLite 实例 ID（或环境变量 TIANA_SQLITE_INSTANCE）")
    ap.add_argument("--branch", default=os.environ.get("TIANA_SQLITE_BRANCH", ""),
                    help="分支名，省略为默认 main")
    ap.add_argument("--ca-file", default=os.environ.get("TIANA_CA_FILE", ""),
                    help="部署 CA PEM 路径（如网关为私有 CA）")
    ap.add_argument("--tiana", default=os.environ.get("TIANA_BIN", "tiana"),
                    help="tiana 可执行文件路径")
    ap.add_argument("--out", default=os.environ.get("TIANA_BACKUP_DIR", str(DEFAULT_OUT)),
                    help="备份输出目录")
    ap.add_argument("--keep", type=int,
                    default=int(os.environ.get("TIANA_BACKUP_KEEP", "10")),
                    help="保留最近多少个压缩包，0 表示不清理")
    ap.add_argument("--timeout", type=int, default=120, help="单条 SQL 超时秒")
    args = ap.parse_args()

    if not args.instance:
        print("错误：未指定实例 ID。请用 --instance 或在 backups/backup.env 设置 "
              "TIANA_SQLITE_INSTANCE（参考 scripts/backup.env.example）。", file=sys.stderr)
        return 2

    ts = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    prefix = "liuti-v4"
    out_dir = Path(args.out)
    stage = out_dir / f"{prefix}-{ts}"
    data_dir = stage / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    print(f"连接实例 {args.instance}" + (f" 分支 {args.branch}" if args.branch else " (main)"))

    tables_rows = run_sql(
        args.tiana, args.instance, args.ca_file, args.branch,
        "SELECT name FROM sqlite_master WHERE type='table' "
        "AND name NOT LIKE 'sqlite_%' ORDER BY name;", args.timeout)
    tables = [r.get("name") for r in tables_rows if r.get("name")]
    print(f"发现 {len(tables)} 张表：{', '.join(tables)}")

    schema_rows = run_sql(
        args.tiana, args.instance, args.ca_file, args.branch,
        "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL "
        "AND type IN ('table','index','view','trigger') ORDER BY type,name;",
        args.timeout)
    schema_sql = "\n\n".join(r.get("sql", "") for r in schema_rows if r.get("sql"))
    (stage / "schema.sql").write_text(schema_sql + ";\n", encoding="utf-8")

    insert_all = ["PRAGMA foreign_keys=OFF;", "BEGIN TRANSACTION;", ""]
    manifest_tables = []

    for t in tables:
        safe = t.replace('"', '""')
        rows = run_sql(
            args.tiana, args.instance, args.ca_file, args.branch,
            f'SELECT * FROM "{safe}";', args.timeout)
        (data_dir / f"{t}.json").write_text(
            json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
        insert_sql = build_insert_sql(t, rows)
        if insert_sql:
            insert_all.append(insert_sql)
        manifest_tables.append({"name": t, "rows": len(rows),
                                "json": f"data/{t}.json"})
        print(f"  {t}: {len(rows)} 行")

    insert_all += ["COMMIT;", ""]
    (stage / "data.sql").write_text("\n".join(insert_all), encoding="utf-8")

    manifest = {
        "app": "liuti-cloud-music",
        "created_at": dt.datetime.now().isoformat(timespec="seconds"),
        "instance": args.instance,
        "branch": args.branch or "main",
        "table_count": len(tables),
        "tables": manifest_tables,
    }
    (stage / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    pack = out_dir / f"{prefix}-{ts}.tar.gz"
    with tarfile.open(pack, "w:gz") as tar:
        tar.add(stage, arcname=stage.name)

    # 打包成功后删除临时目录
    for f in sorted(stage.rglob("*"), reverse=True):
        if f.is_file():
            f.unlink()
    for d in sorted([stage, data_dir], reverse=True):
        try:
            d.rmdir()
        except OSError:
            pass

    size_kb = pack.stat().st_size / 1024
    print(f"\n备份完成：{pack}  ({size_kb:.1f} KB)")
    cleanup_old(out_dir, prefix, args.keep)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001
        print(f"备份失败：{e}", file=sys.stderr)
        sys.exit(1)
