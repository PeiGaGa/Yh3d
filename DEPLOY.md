# 连深海洋互动屏 3D 同步版部署说明

正式环境由两部分组成：

1. Nginx 托管 `dist` 静态页面；
2. 一个轻量 Node.js 进程提供 `/api` 登录接口和 `/ws` WebSocket 同步。

Node.js 只转发少量 JSON 页面状态，不渲染海水，因此服务器不需要 GPU。8 核 16G、5M 带宽足够。

## 1. 上传与构建

将 `src3d` 上传到服务器，例如：

```text
/var/www/lianshen-screen-3d
```

不必上传 `node_modules` 和 `dist`。服务器使用 Node.js 20.19+：

```bash
cd /var/www/lianshen-screen-3d
npm ci
npm run build
npm test
```

构建产物位于 `/var/www/lianshen-screen-3d/dist`。

## 2. 启动同步服务

同步服务默认只监听 `127.0.0.1:7788`。建议用 systemd 常驻运行。

创建 `/etc/lianshen-screen.env`：

```ini
SYNC_PORT=7788
SZ_PASSWORD=0755
LYG_PASSWORD=0518
```

限制环境文件权限：

```bash
chmod 600 /etc/lianshen-screen.env
```

创建 `/etc/systemd/system/lianshen-screen-sync.service`。如果 `node` 不在 `/usr/bin/node`，请将 `ExecStart` 替换为 `command -v node` 返回的实际路径。

```ini
[Unit]
Description=Lianshen Screen WebSocket Sync
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/lianshen-screen-3d
EnvironmentFile=/etc/lianshen-screen.env
ExecStart=/usr/bin/node /var/www/lianshen-screen-3d/server/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

启用服务：

```bash
systemctl daemon-reload
systemctl enable --now lianshen-screen-sync
systemctl status lianshen-screen-sync
curl http://127.0.0.1:7788/api/health
```

健康检查应返回 `{"ok":true}`。

## 3. Nginx 配置

将域名和目录替换为实际值：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}

server {
    listen 80;
    server_name example.com;

    root /var/www/lianshen-screen-3d/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /api/ {
        proxy_pass http://127.0.0.1:7788;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }

    location = /ws {
        proxy_pass http://127.0.0.1:7788;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 75s;
        proxy_send_timeout 75s;
    }
}
```

检查并重载：

```bash
nginx -t
systemctl reload nginx
```

随后为域名配置 HTTPS。页面在 HTTPS 下会自动使用 WSS，Nginx 配置无需更改 `/ws` 地址。

## 4. 正式访问地址

假设域名为 `https://screen.example.com/`：

- 深圳大屏（免密）：`https://screen.example.com/?location=sz`
- 深圳 iPad：`https://screen.example.com/?control=true&location=sz`
- 连云港大屏（免密）：`https://screen.example.com/?location=lyg`
- 连云港 iPad：`https://screen.example.com/?control=true&location=lyg`
- 独立展示：`https://screen.example.com/`

大屏和 iPad 不需要在同一局域网，只要都能访问该 HTTPS 域名即可。

## 5. 发布更新

```bash
cd /var/www/lianshen-screen-3d
npm ci
npm run build
npm test
systemctl restart lianshen-screen-sync
systemctl reload nginx
```

同步状态和控制端登录会话保存在 Node.js 进程内存中；重启同步服务后，iPad 控制端需要重新登录，大屏会自动重新连接。这是当前简化方案的预期行为。

## 6. 验收清单

- 无参数地址无需登录，原页面可独立操作。
- `sz` 和 `lyg` 大屏无需登录即可全屏显示，无黑边、无滚动条。
- iPad 控制端登录后操作页面，大屏在短时间内同步。
- 第二台同地点控制端登录后，第一台立即回到登录页并显示接管提示。
- 深圳操作不会改变连云港页面。
- 大屏遥控器方向键、数字键、确认键和返回键可用。
- 断网时页面保持运行，恢复网络后重新同步。
- 中国方案背景仍为 `qualityFutureBackground.jpg`。
- 浏览器不请求 `流动海水.gif`，服务器不需要 GPU。

## 给部署 AI 的指令

> 请部署当前 `src3d` 项目。使用 Node.js 20.19+ 执行 `npm ci && npm run build && npm test`，将 `dist` 配置为 Nginx 网站根目录；使用 systemd 常驻运行 `node server/index.js`，监听 `127.0.0.1:7788`；Nginx 将 `/api/` 和 `/ws` 反向代理到 7788，其中 `/ws` 必须启用 WebSocket Upgrade。配置 HTTPS，并通过 `SZ_PASSWORD`、`LYG_PASSWORD` 设置两地密码。不要部署 `src` 或 `sea3d`，不要运行 Vite 开发服务器作为正式服务，不需要服务器 GPU。部署后按本文验收清单逐项测试。
