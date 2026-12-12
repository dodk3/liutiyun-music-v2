# 流体云音乐 · 后端部署（把 QQ 扫码跑通）

后端是**零依赖**的单文件 Node 服务，Node >= 18 就能跑。它同时干四件事：账号、社区、网易云代理、QQ 搜索 / 取流 / 扫码登录。

## 0. 先明确一件事

QQ 扫码必须由后端完成：拿二维码 → 轮询扫码状态 → 收 `qm_keyst` Cookie → 换完整播放地址。
GitHub Pages 只有静态文件，做不了；所以要么在本机跑，要么丢到一个能跑 Node 的公网服务上。

---

## 1. 局域网（最快，5 分钟）

```bash
# 仓库根目录
node relay/server.js
```

启动会打印：

```
本机    http://127.0.0.1:8088
局域网  http://192.168.1.20:8088
```

手机连同一个 Wi-Fi，**直接用 `http://192.168.x.x:8088` 打开**（不要从 GitHub Pages 进，那里是 https，连不上 http 后端）。
页面由后端自己托管，同源，会自动接上后端 → 我的 → QQ 音乐 → 二维码直接出。

端口被占：`PORT=9000 node relay/server.js`

---

## 2. 公网（手机用 5G 也能扫码）

需要 https，原因同上（https 页面不能请求 http 后端）。三种都行：

### A. 有服务器 / VPS
```bash
git clone https://github.com/dodk3/liutiyun-music-v2
cd liutiyun-music-v2
PORT=8088 nohup node relay/server.js > relay.log 2>&1 &
```
再用 Nginx / Caddy 反代 8088，给它一个 https 域名，例：

```nginx
server {
  server_name liutiyun.example.com;
  location / { proxy_pass http://127.0.0.1:8088; proxy_set_header Host $host; }
}
```

拿到 https 地址后，在 GitHub Pages 打开的页面里进「我的 → 服务与接口」，把后端地址填成 `https://liutiyun.example.com`；或者直接用带参数的链接：

```
https://dodk3.github.io/liutiyun-music-v2/?relay=https://liutiyun.example.com
```

### B. Render / Railway / Zeabur 这类平台（无服务器）
仓库里已经放了 `render.yaml` 和 `Dockerfile`：

- **Render**：New → Blueprint → 选这个仓库 → 自动按 `render.yaml` 建服务（`node relay/server.js`，挂 1G 盘存数据）。部署完拿到 `https://xxx.onrender.com`。
- **Zeabur / Railway**：直接选仓库，Dockerfile 已就绪，端口环境变量 `PORT` 平台会给。
- 免费实例会休眠，第一次打开要等几秒；二维码本身不受影响。

> 注意：这些平台的磁盘是临时的，除非挂了持久盘（render.yaml 里已挂），账号/社区数据重启会清空。QQ 扫码登录不受影响。

### C. Docker（任意机器）
```bash
docker build -t liutiyun-relay .
docker run -d -p 8088:8088 -v $(pwd)/relay/data:/app/relay/data --name liutiyun liutiyun-relay
```

---

## 3. 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8088` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `relay/data` | 数据目录（users / posts / sessions） |
| `NETEASE` | `https://zm.wwoyun.cn` | 网易云 API 地址 |
| `QQ_META` | `https://api.vkeys.cn` | QQ 搜索 / 歌词元数据 |

也可以写 `relay/config.json`：`{"port":8088,"host":"0.0.0.0","netease":"...","qqMeta":"..."}`（环境变量优先）。

---

## 4. 怎么确认接上了

- 浏览器打开 `后端地址/api/ver` → `{"ok":true,"name":"liutiyun-relay","ver":"3.3.5",...}`
- 打开 `后端地址/api/ping` → `{"ok":true,...}`
- App 里「我的 → 后端」显示 `... · relay v3.3.5` 就对了
- 显示「填了地址但连不上」= 那串地址不是这个服务（常见错误：把网易云 API 地址填进来了）

## 5. 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/ver` | 版本 / 能力探测 |
| GET | `/api/ping` | 存活检查（前端靠它判断是否连上） |
| POST | `/api/auth/register` `/api/auth/login` `/api/auth/logout` | 账号，scrypt 加盐，token 30 天 |
| GET | `/api/auth/me` | 当前用户 |
| GET/POST | `/api/comm/list` `/api/comm/post` `/api/comm/like` `/api/comm/del` | 社区 |
| ANY | `/api/ncm/*` | 网易云 API 代理（解决 CORS） |
| GET | `/api/qq/search?k=&n=` | QQ 搜索 |
| GET | `/api/qq/lyric?id=` | QQ 歌词 |
| GET | `/api/qq/url?mid=&id=&ck=` | 取播放地址，返回 `{url,trial,cap,logged,vip,note}`；未登录只给 60s 试听 |
| GET | `/api/qq/qr` | 申请登录二维码（base64 + sid） |
| GET | `/api/qq/check?sid=` | 轮询扫码状态，成功返回 Cookie |
| GET | `/api/img?u=` | 封面图片代理（白名单域名，带 CORS 头，给 canvas 取色用） |

## 6. 常见问题

- **接口 404**：地址不是这个后端（多在「服务与接口」里填成了网易云 API 地址）。
- **二维码出不来但 /api/ver 正常**：老版本服务，`relay/server.js` 换成本仓库最新的再重启。
- **扫码成功但没有完整版**：登录的 QQ 不是绿钻/付费用户，`/api/qq/url` 会返回 `vip:false`，前端会给「会员专享」提示。
- **播放 403 / 无声**：QQ 直链有时效，重进一次播放即可；跨域被拦说明该用后端同源地址打开页面。
