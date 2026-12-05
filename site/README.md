# AIRobotSim 项目主页

创业公司风格的介绍性主页：Next.js 16 + Tailwind v4 + React Three Fiber 深色主题，首屏 3D 程序化城市、10 个演示视频墙、可交互 Three.js 城市 demo 在线体验，配套只读 JSON API。

## 本地开发

```bash
cd site
npm install

# 生成媒体资产（视频转码 H.264 + 封面帧 + 自包含城市 demo）
python3 scripts/prepare_videos.py   # 依赖 pip install imageio-ffmpeg
python3 scripts/prepare_demo.py     # 依赖 examples/demos/output_demos/threejs_city_demo.html

npm run dev       # http://localhost:3000
```

> `public/videos/`、`public/demos/` 为生成产物（.gitignore 已忽略），clone 后需先跑上面两个脚本。
> 视频源在 `examples/demos/output_demos/`，由仓库根的 demo 工具链生成，参见 `docs/demo-videos.md`。

## 结构

```
app/                    页面与 API routes（/api/videos /api/demos /api/metadata）
components/             Hero(R3F 城市) / Features / DemoWall / LiveDemo / Pipeline …
content/*.json          视频与站点元数据（文案、时长、标签）
scripts/prepare_*.py    媒体资产生成脚本
scripts/screenshot_check.mjs + verify_shots.py   无头浏览器回归验证
nginx/                  反代配置（HTTPS 段已注释备用）
```

## 内容更新

- 新增/修改视频：编辑 `content/videos.json`（文案、标签），把源视频加入
  `scripts/prepare_videos.py` 的 `VIDEOS` 列表后重新运行。
- 站点统计数字、GitHub 链接：`content/metadata.json`。
- ICP 备案号：`components/Footer.tsx` 中占位，备案下来后替换。

## 腾讯云部署（CVM Ubuntu）

```bash
# 服务器上（假设代码在 ~/AIRobotSim）
cd ~/AIRobotSim/site
python3 scripts/prepare_videos.py && python3 scripts/prepare_demo.py
docker compose up -d --build     # site:3000 + nginx:80/443
```

流程要点：

1. **ICP 备案**（国内 CVM 绑域名必须，2-4 周）—— 备案期间可先用 `http://IP` 直连验证。
2. **HTTPS**：腾讯云免费 DV 证书下载 PEM 后放 `nginx/certs/`，启用 `nginx/nginx.conf`
   里注释的 443 段并 `docker compose exec nginx nginx -s reload`。
3. **视频上 COS + CDN**（推荐）：把 `public/videos/` 上传 COS 存储桶，开启 CDN 加速域名，
   然后把 `content/videos.json` 里的 `src` 改成 CDN URL；这样 CVM 只出页面流量。

## 无头验证

```bash
npm run build && npm run start -- -p 3100 &
node scripts/screenshot_check.mjs    # 截图到 /tmp/site-shots/
python3 scripts/verify_shots.py      # 像素统计断言（非空白/非纯色）
```
