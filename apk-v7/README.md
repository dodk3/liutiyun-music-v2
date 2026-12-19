# 流体云 v7 Android 壳（com.liutiyun.music）

纯命令行构建，无 Gradle：

```bash
bash build.sh
# 产物：liutiyun-v7.apk
```

工具链默认复用本机 12 月工程的 JDK17 与 build-tools 34，可用环境变量
`JAVA_HOME` / `ANDROID_SDK` 覆盖。

## 能力

- WebView 承载线上主站，UA 带 `LiutiMusic/7.3`
- `LiutiNative` 桥：`media / lyric / lyricEx / lyricFloat / hasOverlay /
  requestOverlay / btName / isVivo / version`
- 桌面悬浮歌词：当前行 + 下一行双行、进度条、三档字号、拖动、锁定位置
- 4×2 桌面小组件：歌名 / 歌手 / 上一首 / 播放暂停 / 下一首
- 前台播放服务 + 系统通知 + 锁屏媒体会话

## 签名说明（重要）

本仓不提交签名密钥。v7 使用新生成的自签证书，与线上 v6 证书不同，
**不能覆盖安装旧版**，需先卸载旧版再安装（本地数据随卸载清除）。
密钥仅保存在构建机 `apk-v7/liutiyun-v7.jks`，后续版本请继续使用同一密钥。
