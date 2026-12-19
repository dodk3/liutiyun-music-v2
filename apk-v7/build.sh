#!/usr/bin/env bash
# 流体云 v7 壳：纯命令行构建（无 Gradle），工具链复用 12 月工程的 JDK17 / build-tools 34。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

OLD_TOOL="/home/user/Doubao/chats/38459695581537794/apkbuild"
export JAVA_HOME="${JAVA_HOME:-$OLD_TOOL/jdk17}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_SDK:-$OLD_TOOL/sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"

APP=liutiyun-v7
rm -rf out && mkdir -p out/gen out/classes out/dex

echo "== aapt2 compile res =="
"$BT/aapt2" compile --dir app/res -o out/res.zip

echo "== aapt2 link =="
"$BT/aapt2" link \
  -o out/base.apk \
  -I "$PLATFORM" \
  --manifest app/AndroidManifest.xml \
  -R out/res.zip \
  --java out/gen \
  --auto-add-overlay

echo "== javac =="
javac -nowarn -source 8 -target 8 -encoding UTF-8 \
  -classpath "$PLATFORM" \
  -d out/classes \
  $(find app/src out/gen -name '*.java')

echo "== d8 =="
"$BT/d8" --release --min-api 23 --lib "$PLATFORM" \
  --output out/dex \
  $(find out/classes -name '*.class')

echo "== package =="
cp out/base.apk "out/$APP-unsigned.apk"
(cd out/dex && zip -q -X "../$APP-unsigned.apk" classes.dex)

echo "== zipalign =="
"$BT/zipalign" -f -p 4 "out/$APP-unsigned.apk" "out/$APP-aligned.apk"

if [ ! -f liutiyun-v7.jks ]; then
  echo "== 生成新签名（与旧版不同，无法覆盖安装） =="
  keytool -genkeypair -v \
    -keystore liutiyun-v7.jks -storepass liutiyun2026 -keypass liutiyun2026 \
    -alias liutiyun -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Liutiyun Music, OU=Doubao, O=Liutiyun, L=Zhoushan, ST=Zhejiang, C=CN" >/dev/null 2>&1
fi

echo "== sign =="
"$BT/apksigner" sign \
  --ks liutiyun-v7.jks --ks-pass pass:liutiyun2026 --key-pass pass:liutiyun2026 \
  --ks-key-alias liutiyun \
  --min-sdk-version 23 \
  --out "$APP.apk" "out/$APP-aligned.apk"

"$BT/apksigner" verify --print-certs "$APP.apk" | grep -E "Signer #1 certificate (DN|SHA-256)"
ls -lh "$APP.apk"
echo "DONE: $ROOT/$APP.apk"
