# 验收脚本（Playwright）

依赖：`pip install playwright`，浏览器使用本机 Chromium
（脚本内写死 `/usr/local/bin/chromium`，其他机器改 `executable_path`）。

先在仓库根起静态服务：

```bash
python3 -m http.server 8099
```

再跑：

```bash
python3 verify/accept_room.py     # 一起听双端同步（需测试账号，见脚本顶部）
```

截图输出到 `verify/shots/`（不入库）。脚本会请求线上 relay，
属于真实接口冒烟，请勿高频运行。
