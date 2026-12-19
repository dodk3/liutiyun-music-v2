# 流体云音乐 Liuti Cloud Music

一个手机、平板和桌面端自适应的网页音乐播放器：逐字歌词、动态取色、边缘频谱、循环次数、邮箱验证码账号和电影感出场动效。

[![在线体验](https://img.shields.io/badge/在线体验-GitHub%20Pages-2ea44f?style=for-the-badge)](https://dodk3.github.io/tongziling/)
[![版本](https://img.shields.io/badge/version-11.3.0-6d7cff?style=for-the-badge)]()
[![PWA](https://img.shields.io/badge/PWA-可安装-7c5cff?style=for-the-badge)]()

> 项目仅用于前端交互、音频可视化和 Web 技术学习。仓库不存储、不上传任何受版权保护的音频文件；音乐接口与播放内容均来自第三方服务，版权归原平台和权利人所有。

## 截图

| 桌面播放器 | 移动端播放器 | 邮箱账号 |
| --- | --- | --- |
| ![桌面播放器](docs/screenshots/pc-player.png) | ![移动端播放器](docs/screenshots/mobile-player.png) | ![邮箱注册](docs/screenshots/email-auth.png) |

## 功能亮点

- **响应式播放页**：桌面端左封面、右歌词与底部控制条；移动端支持封面/歌词分页滑动。
- **逐字歌词**：支持翻译、罗马音、歌词偏移、字号调节和点击跳转。
- **动态氛围**：封面主色提取、流动背景、播放状态动效和 PC 左缘实时频谱。
- **播放控制**：顺序/随机/单曲循环、单曲循环指定次数、进度拖拽、音量和播放队列。
- **邮箱账号体系**：QQ/邮箱验证码、密码登录、验证码登录、实时密码强度提示。
- **电影感出场**：播放器打开时的虹膜展开、封面推进扫光、景深粒子、声波扩散和分层入场，尊重系统“减少动态效果”。
- **PWA 离线外壳**：静态资源缓存、可添加到主屏幕，适配手机安全区。

## 快速预览

直接打开在线版本：

<https://dodk3.github.io/tongziling/>

本地静态运行：

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```

账号、云同步、评论和部分音乐代理能力需要兼容的服务端接口；纯静态模式可以浏览界面和使用本地播放能力。

## 目录结构

```text
index.html               # 主入口
assets/app-core.js       # 数据层、账号 API、播放器状态与工具函数
assets/app-ui.js         # 页面渲染、事件和交互
assets/v11-*.css/js      # V11 播放器、歌词、浏览页和视频动效
assets/v13-entrance.*  # V11.3 虹膜、粒子与电影感出场
assets/auth.css          # 邮箱账号弹层样式
sw.js                    # Service Worker 离线缓存
manifest.webmanifest     # PWA 安装配置
```

## 账号接口约定

当前前端使用邮箱体系：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v4/auth/email/code` | 发送注册/登录验证码 |
| POST | `/api/v4/auth/email/register` | 邮箱验证码注册并设置密码 |
| POST | `/api/v4/auth/email/login` | 邮箱密码登录 |
| POST | `/api/v4/auth/email/code-login` | 邮箱验证码登录 |

密码策略为 8–64 位、必须包含字母和数字，并拦截常见弱密码及包含邮箱用户名的密码。服务端建议使用 PBKDF2、scrypt 或 Argon2 存储密码哈希。

## AI 生成说明

本项目的自有代码、自动化测试脚本、提交说明和文档均由豆包 AI 编程助手生成；作者负责提出需求、产品方向、交互设计、效果验收、问题反馈和最终确认。项目中使用的第三方库、接口和素材仍遵循其各自的开源协议与服务条款。

主要辅助工具与技术包括：豆包 AI 编程助手、Git/GitHub、GitHub Pages、Playwright/Chromium 自动化截图与回归、Python 本地静态服务；账号服务端使用 Go 开发并部署在 Tiana Cloud。

<p>
  <img src="https://img.shields.io/badge/Doubao%20AI-Assisted-7C5CFF?style=for-the-badge" alt="Doubao AI">
  <img src="https://img.shields.io/badge/Git-F05032?style=for-the-badge&logo=git&logoColor=white" alt="Git">
  <img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub">
  <img src="https://img.shields.io/badge/GitHub%20Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white" alt="Playwright">
  <img src="https://img.shields.io/badge/Chromium-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chromium">
  <img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/Go-00ADD8?style=for-the-badge&logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/Tiana%20Cloud-6D5CFF?style=for-the-badge" alt="Tiana Cloud">
</p>

## 说明

- 本仓库关闭 Issues、Discussions、Wiki 和 Projects，仅作为作品展示。
- 不接受刷 Star、机器人 Star 或任何诱导性 Star 行为。
- 如果第三方接口、歌词或音频资源失效，需要替换为你自己有权使用的服务。
