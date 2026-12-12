# 流体云音乐 V3.3.5

一个手机优先的音乐 Web App：网易云 + QQ 音乐双源搜索与播放，自带账号体系和社区时间线，配套一个**零依赖 Node 后端**（账号 / 社区 / QQ 扫码 / API 代理 / 静态站点，一台机器全包）。

- 线上页面：<https://dodk3.github.io/liutiyun-music-v2/>
- 备用入口：<https://dodk3.github.io/liutiyun-music-v2/latest.html>

> 使用前先花 30 秒跑起后端，然后在「我的 → 服务与接口」填地址（或直接带参数打开 `?relay=http://你的IP:8088`）。
> 没连后端也能听歌、搜歌；账号与社区会退化成"只在这台设备"的本地模式，QQ 扫码不可用。

---

## 这一版改了什么

| # | 需求 | 现在的样子 |
|---|---|---|
| 0 | 全新 UI + 开场动画 + 黑白主题 | 液态开场、极光背景、玻璃卡片；右上角 ☾/☀ 一键切换 |
| 1 | 歌单点进去看歌，限流 8000 | 点歌单进入详情页，分页每批 500 首滚动加载，硬上限 8000 首 |
| 2 | 搜索重构 | **先搜索**，结果同时向两个源要，再用顶部标签切「网易云 / QQ音乐」，标签带结果数 |
| 3 | 社区（集成全用户） | 帖子落后端：跨账号、跨设备共享；带作者色块头像、点赞、只删自己的、可挂当前播放的歌 |
| 4 | 前端登录：先注册后登录 | 注册（昵称/账号/密码，scrypt 加盐）→ 登录 → 保持登录态 30 天 |
| 5 | 播放器重做（歌词/评论 + 动态 UI） | 左右两页滑动：封面页 + 歌词/评论页；封面取色驱动光斑与渐变，随歌变化 |
| 6 | QQ 音乐扫码登录 | 后端实时向 `ssl.ptlogin2.qq.com` 申请二维码，**用另一台手机的 QQ 扫**，拿到 `qm_keyst` 换播放地址 |
| 7 | 去掉微信 | 前端、后端、配置里的微信入口全部移除 |
| 8 | 后端构建 | `relay/server.js`：账号 + 会话 + 社区 + QQ + 网易云代理 + 静态托管，零依赖 |

---

## 目录

```
index.html            # 主页面（GitHub Pages 入口）
latest.html           # 同内容副本（旧链接兜底）
assets/app.css        # 全部样式（深浅主题变量、播放器、弹层、社区、我的）
assets/app-core.js    # 数据层：配置 / 账号 / 接口 / 播放器 / 登录 / 社区
assets/app-ui.js      # 视图层：渲染与交互、播放器翻页与取色
relay/server.js       # 后端（零依赖 Node ≥18）
relay/config.json     # 端口 / 网易云主机 / QQ 元数据主机
relay/data/           # 运行时数据：users.json、posts.json、sessions.json（自动生成）
```

---

## 跑后端

```bash
cd relay
node server.js            # 默认 0.0.0.0:8088
PORT=9000 node server.js  # 换端口
```

启动后会打印本机与局域网地址，手机连同一个 Wi-Fi 打开 `http://192.168.x.x:8088` 即可（页面和后端同源，不用再填地址）。
想让它常驻：`nohup node server.js > server.log 2>&1 &`，或交给 systemd / pm2。

数据全部是 JSON 文件，备份就是拷 `relay/data/`。

后端部署细节（本地 / 服务器 / Render / Docker / 环境变量 / 排错）见 **[relay/DEPLOY.md](relay/DEPLOY.md)**。

### 放到公网（可选）

GitHub Pages 是 https，浏览器会拦截指向 `http://` 局域网的请求。要公网可用，把 `relay/` 放到任意一台有公网 IP 或域名的机器（或 Docker / VPS / 内网穿透），配 https 后：

```bash
node server.js
# 打开 https://你的域名/?relay=https://你的域名
```

也可以直接把整个仓库放到这台机器上跑，前后端同源，连 `?relay` 都不用。

---

## 后端接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/ping` | 健康检查：版本、用户数、帖子数 |
| POST | `/api/auth/register` | `{username, password, nickname}` → `{token, user}` |
| POST | `/api/auth/login` | `{username, password}` → `{token, user}` |
| GET | `/api/auth/me` | 需 `Authorization: Bearer <token>` |
| POST | `/api/auth/logout` | 注销当前 token |
| GET | `/api/comm/list?limit=60` | 全站时间线（带 token 时返回 `liked/mine`） |
| POST | `/api/comm/post` | `{text, song}`，需登录 |
| POST | `/api/comm/like` | `{id}`，点赞/取消，需登录 |
| POST | `/api/comm/del` | `{id}`，只能删自己的 |
| GET | `/api/ncm/*` | 原样代理网易云 API（`/api/ncm/cloudsearch?keywords=`…） |
| GET | `/api/qq/search?k=&n=` | QQ 搜索（走 vkeys 元数据） |
| GET | `/api/qq/lyric?id=` | QQ 歌词 |
| GET | `/api/qq/url?mid=&ck=&uin=` | 取 QQ 播放地址，返回 `{url, trial, cap, logged, vip, note}`；未登录回 60 秒试听 |
| GET | `/api/qq/qr` | 生成 QQ 登录二维码 `{sid, img(base64 png)}` |
| GET | `/api/qq/check?sid=` | 轮询：`wait / scanned / ok / expired`，ok 时回 Cookie |

账号密码：`scrypt(password, salt)` 存哈希，永不落明文；会话 token 30 天过期，存在 `sessions.json`。

---

## 播放器怎么用

- 点任意歌曲 → 全屏播放器；**左滑**（或点底部小圆点）到第二页看歌词和评论。
- 封面会取主色，生成漂浮光斑和渐变底色，跟着歌换；歌词当前行放大高亮，点一行可跳转。
- 底部：进度条（可拖）、顺序/单曲/随机、上一首/播放/下一首、♡ 收藏（收藏出现在「我的」）。
- QQ 曲目**没登录先试听 60 秒**：播放器标签实时倒计时（「试听 · 剩 41s」），到 60 秒自动暂停并弹出「用 QQ 扫码登录」卡片；登录后若账号有会员权限，同一首会直接换成完整版继续播。
- 登录了但不是会员：同样只能试听 60 秒，卡片文案会变成「这个账号没有该曲目的完整权限，需要开通会员」。

## 登录 / 账号

1. **社区账号**（自己的账号体系）：右上角「登录」→ 先「注册」填昵称/账号/密码 → 之后用同一账号登录。连了后端就是全站共享账号；没连后端是本机账号。
2. **网易云**：我的 → 网易云音乐 → 扫码，Cookie 存本机，用于歌单、VIP 曲目、评论。
3. **QQ 音乐**：我的 → QQ 音乐 → 后端生成二维码 → **用另一台手机的 QQ 扫**（同一台手机扫自己屏幕基本扫不到）。

---

## 已知限制

- QQ 播放依赖登录 Cookie。匿名只能拿试听地址；付费/会员曲目需要对应会员。
- QQ 元数据走第三方（`api.vkeys.cn`），搜索/歌词可用，直链仍需自己后端换。
- 网易云接口是用户自有主机 `https://zm.wwoyun.cn`，如失效在「服务与接口」里改。
- 社区是单机 JSON 存储，适合个人/小圈子；要多人高并发请换数据库。
- 旧版社区数据在已下线的旧后端上，无法迁移；新版从空开始。

## 更新记录

- **V3.3**（2026-12-12）：QQ 未登录 60 秒试听（倒计时 + 到点自动停 + 登录引导卡）；`/api/qq/url` 明确返回 `trial/cap/logged/vip/note`，自动把播放地址升级为 https；QQ 登录成功后自动用完整地址重播当前曲目；移除了音频元素的 `crossorigin`，避免 QQ CDN 跨域失败；GitHub 论坛帖已撤下。
- **V3.2**（2026-12-12）：删掉微信；后端上线（账号/会话/社区/QQ/代理）；前端注册+登录；社区改成全用户共享并支持点赞、删自己的、挂歌；播放器重做为双页滑动 + 封面取色光斑 + 歌词高亮 + 评论；设置页支持后端地址与 `?relay=` 直连。
- **V3.1**：`latest.html` 同步新版，静态资源加版本号破缓存。
- **V3.0**：全新 UI、开场动画、黑白主题、歌单详情、搜索先查后选源、QQ 扫码、局域网 relay。

### V3.3.5
- 后端：`/api/ver` 版本探测、`/api/img` 封面代理（带 CORS，给 canvas 取色）、QQ 二维码接口补全、`uin` 从 Cookie 自动解析、Ping 版本号改为真实值。
- 后端：支持环境变量 `PORT/HOST/DATA_DIR/NETEASE/QQ_META`，新增 `relay/package.json`、`Dockerfile`、`render.yaml`，可直接部署到 Render / Zeabur / Railway。
- 前端：QQ 未连后端 / 地址填错 / 后端旧版 三种情况分开提示，并把当前地址原样显示出来。
- 前端：修复 QQ 封面因 `crossorigin` 而不显示；封面取色失败时回退哈希配色；试听进度条加 60s 分界线；登录卡加「换一张二维码」。
