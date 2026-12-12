# 流体云音乐 V3

> 线上地址：**https://dodk3.github.io/liutiyun-music-v2/**
> 自建服务（局域网 / QQ 扫码）：`relay/server.js`

这一版是从界面到数据链路的重做，不再依赖原来那个已经挂掉的 QQ 聚合接口。

## 这次改了什么

**1. 全新 UI + 开场动画 + 黑白主题**
- 新的液态玻璃风格、底部五栏导航、渐变极光背景、卡片化歌单。
- 打开页面先播 1.2 秒的液态 logo 动画（尊重系统「减少动态效果」设置）。
- 右上角 ☾/☀ 一键切换黑色 / 白色，选择记在本地；首次打开跟随系统。

**2. 歌单改成「点进去」的详情页**
- 首页与「歌单」页只显示封面卡片，点进去才是歌曲列表（带滑动转场）。
- 进入后先出第一屏，后台继续翻页拉取，滚到底自动续；**本地限流 8000 首**，到底会显示「已达上限 8000 首」。
- 列表只渲染可视区附近的 80–120 行，8000 首也不会卡。

**3. 搜索页重构：先搜索，再选平台**
- 输入关键词点搜索，**网易云和 QQ 音乐同时查**。
- 结果顶部两个标签显示各自命中数量，点哪个看哪个，另一家有货会提示。
- 哪边失败只影响那一个标签，可单独重试。

**4. QQ 音乐扫码登录（和网易云一样扫二维码）**
- 由 `relay/server.js` 在服务端向 QQ 申请二维码（`ptqrshow` / `ptqrlogin`），页面只拿 `sessionId` 轮询，不接触 Cookie 原文。
- 二维码状态：等待扫码 → 已扫码待确认 → 登录成功 / 已过期。
- 扫码成功后服务端把 `qm_keyst` 等 Cookie 交回前端保存，用来取 QQ 播放地址、播放完整曲目。
- 服务端拿不到 `qm_keyst` 时会有提示，可以直接粘贴 Cookie 补登。

**5. 社区重做**
- 帖子 = 文字 + 可选「正在听的歌」，点歌卡直接播。
- 点赞、删除、时间显示、发布弹层全部重写。
- 本地优先（localStorage），配了自建服务就自动同步到 `relay/data/comm.json`，同一局域网的人都能看到。

**6. 账号与局域网**
- 账号页统一管理：网易云 / QQ 音乐 / 微信，登陆状态、换号、退出。
- 网易云扫码走的还是你自己的 API 主机（默认 `https://zm.wwoyun.cn`），可在「我的 → 设置」改。
- 微信扫码登录走 `qrconnect` + 服务端 `code` 换用户信息，需要在 `relay/config.json` 填 AppID / AppSecret。
- `relay/server.js` 一行命令把页面挂到局域网，手机同 WiFi 直接打开；同时代理你的音乐 API，绕开跨域。

## 目录

```
index.html            页面（静态，可直接托管）
assets/app.css        样式 / 主题变量
assets/app-core.js    配置、接口、播放器、登录、社区
assets/app-ui.js      视图渲染与交互
relay/server.js       自建服务（零依赖 Node）
relay/config.json     接口地址、微信 AppID
```

## 一、直接用线上版

打开 https://dodk3.github.io/liutiyun-music-v2/ 就能网易云搜索、热门歌单、扫码登录、播放、看歌词评论。

QQ 音乐的**搜索和歌词**也能直接用；但 **QQ 播放 / QQ 扫码** 需要下面的自建服务，因为浏览器拿不到 QQ 的 Cookie。

## 二、自建服务（QQ 扫码 + 局域网）

```bash
cd relay
node server.js            # 默认 0.0.0.0:8088
# 端口被占用：PORT=8090 node server.js
```

启动后会打印本机与局域网地址，例如：

```
本机：   http://localhost:8088
局域网： http://192.168.1.20:8088
```

手机连同一个 WiFi，打开那个 `192.168.x.x:8088` 就是完整版（页面由服务自己发，不存在跨域与 https 混用问题）。

**注意**：GitHub Pages 是 `https`，如果从线上页面去连 `http://192.168.x.x:8088`，浏览器会按「混合内容」拦掉。所以局域网玩法请直接用服务的地址打开页面；线上页面里填服务地址只适合服务本身有 https 域名的情况。

## 三、微信扫码登录

1. 微信开放平台 → 网站应用 → 拿到 `AppID` / `AppSecret`。
2. 填进 `relay/config.json`：

```json
{
  "wxAppId": "wx1234567890abcdef",
  "wxAppSecret": "xxxxxxxxxxxxxxxx",
  "publicUrl": "http://192.168.1.20:8088"
}
```

3. 在开放平台把「授权回调域」配成 `publicUrl` 的域名（局域网 IP 只能自己测试用，正式要用域名）。
4. 重启服务，「我的 → 微信 → 扫码登录」，页面会嵌入微信二维码，扫码后回调 `/api/wx/callback` 换取用户信息。

## 四、接口说明

| 用途 | 地址 | 说明 |
| --- | --- | --- |
| 网易云 | `https://zm.wwoyun.cn` | 你的 API 主机，搜索/歌单/取流/歌词/评论/扫码登录 |
| QQ 搜索歌词 | `https://api.vkeys.cn` | 服务端也会代理一份 |
| QQ 播放 / QQ 扫码 / 社区 | 自建服务 | `relay/server.js` |

自建服务暴露的接口：

```
GET  /api/ping                     健康检查
GET  /api/ncm/<path>               代理网易云（/api/ncm/cloudsearch?...）
GET  /api/qq/search?k=&n=          QQ 搜索
GET  /api/qq/lyric?id=             QQ 歌词
GET  /api/qq/url?mid=&ck=          QQ 播放地址（无 Cookie 只给试听片段）
GET  /api/qq/qr                    生成 QQ 扫码会话 {sid,img}
GET  /api/qq/check?sid=            轮询 {state: wait|scanned|ok|expired, cookie}
GET  /api/wx/qr                    微信二维码 {sid,url,img}
GET  /api/wx/check?sid=            微信轮询
GET  /api/comm/list|post|del|like  社区同步
```

## 五、已知限制

- QQ 音乐：未登录时服务端只能拿到 128k 试听片段；VIP 曲目即使登录也可能无地址，会给出明确提示。
- QQ 扫码依赖腾讯 `ptlogin2` 的页面结构，若腾讯改版需要跟着调整 `relay/server.js` 里的 `qqQrCreate` / `qqQrCheck`。
- 网易云接口的可用性取决于你的 API 主机，换地址在「我的 → 设置」里改。
- 8000 首是前端本地限流，超过部分不再加载，避免一次拉十几万首把手机拖死。
