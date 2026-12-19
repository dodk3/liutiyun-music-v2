#!/usr/bin/env bash
# 把当前这一版的 Pro 页 + 引擎同步到独立仓库 dodk3/tongziling-pro
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PRO="$ROOT/../../pro-repo"
TOKEN="$(grep oauth_token "$HOME/.config/gh/hosts.yml" | awk '{print $2}')"

python3 "$ROOT/scripts/make-pro.py"
mkdir -p "$PRO/assets"
cp "$ROOT"/assets/*.css "$ROOT"/assets/*.js "$PRO/assets/"
mkdir -p "$PRO/download" && cp "$ROOT"/download/*.apk "$PRO/download/" 2>/dev/null || true
cp "$ROOT/pro.html" "$PRO/index.html"
touch "$PRO/.nojekyll"

cd "$PRO"
git add -A
git -c user.name=dodk3 -c user.email=dodk3@users.noreply.github.com commit -q -m "sync: $(date +%Y-%m-%d\ %H:%M) 同步主站" || echo "无变化"
git push -q "https://dodk3:${TOKEN}@github.com/dodk3/tongziling-pro.git" main
echo "已同步 → https://dodk3.github.io/tongziling-pro/"
