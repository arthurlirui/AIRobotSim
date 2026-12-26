# AIRobotSim 项目主页

创业公司风格的介绍性主页：Next.js 16 + Tailwind v4 + React Three Fiber 深色主题。设计动机、页面叙事与技术决策见 **[项目主页设计](../docs/site-homepage-design.md)**。

## 页面结构

单页滚动叙事，区块编号与导航锚点一一对应：

| # | 区块 | 内容 |
|---|---|---|
| — | 公告条 | 版本发布公告（`content/metadata.json` 的 `announcement`，可关闭） |
| — | Hero | R3F 程序化数字孪生城市（着色器窗户 / 车流 / 粒子 / 环绕镜头）+ 统计条 |
| 01 | 工作原理 | 4 步流程 + 粘性观测面窗口（滚动联动切换面板） |
| 02 | 核心能力 | 6 张 Bento 卡片（3DGS / URDF / 传感器 / 通信 / 路网 / Agent 编排） |
| 03 | 演示视频 | 10 个视频卡片墙，按 `category` 分类筛选，点击弹层播放 |
| 04 | 在线体验 | 浏览器外框内嵌可交互 Three.js demo（iframe），标签页切换：城市数字孪生 / 六轴机械臂 / 3D 化学实验室 |
| 05 | 技术架构 | 仿真内核 → 数据契约 → 前端 → 智能编排 管线 + 技术栈词条 |
| 06 | 常见问题 | FAQ 手风琴（`content/faq.json`）+ GitHub Issues CTA |

配套只读 JSON API（构建时静态化）：`/api/videos`、`/api/demos`、`/api/metadata`。

## 本地开发

```bash
cd site
npm install

# 生成媒体资产（视频转码 H.264 + 封面帧 + 三个在线 demo）
python3 scripts/prepare_videos.py   # 依赖 pip install imageio-ffmpeg
python3 scripts/prepare_demo.py     # 城市生成 + 机械臂拷贝 + chemlab 构建（--skip-chemlab 跳过 npm 构建）

npm run dev       # http://localhost:3000
```

> `public/videos/`、`public/demos/` 为生成产物（.gitignore 已忽略），clone 后需先跑上面两个脚本。
> 视频源在 `examples/demos/output_demos/`，由仓库根的 demo 工具链生成，参见 `docs/demo-videos.md`。

### 在线 demo 来源（`public/demos/`）

| 目录 / 文件 | 来源 | 说明 |
|---|---|---|
| `threejs_city_demo.html` + `vendor/` | `examples/demos/make_threejs_city_demo.py` 生成 | 程序化城市数字孪生，城市 JSON 内嵌、自包含 |
| `robot-arm-simulator/` | 拷贝自 `demo/Robot-Arm-Simulator` | 六轴机械臂仿真（ES 模块 + 自带 `vendor/` Three.js），静态文件直接可跑 |
| `chemlab/` | `chemlab/` 经 Vite 构建（`--base=./`） | 3D 虚拟化学实验室；需要 npm，可 `--skip-chemlab` 跳过 |
| `smart-factory/` | 拷贝自 `demo/Smart-Factory` | InstancedMesh vs 逐 Mesh 渲染对比（vendored Three.js，无需构建） |
| `smart-factory-twin/` | 拷贝自 `demo/Smart-Factory-Advanced` | 双六轴机械臂数字孪生产线（vendored Three.js，无需构建） |
| `city-simulation/` | 拷贝自 `demo/City-Simulation` | 8 城/地标场景下拉切换 + 行人 + TreeGen 植被（vendored Three.js + TreeGen，无需构建） |
| `push-alphabet/` | 拷贝自 `demo/Push-Alphabet` | 双臂 UR5e 字母推排：Push-X 字母 MPC 的浏览器适配（接触库 + Rapier 2D 孪生射击规划，双语 HUD，无需构建） |

demo 清单与文案在 `content/demos.json`（`lib/content.ts` 的 `DemoItem` 含可选 `poster` / `hint` / `footnote` 字段）；
`components/DemoMatrix.tsx` 把全部 demo 部署成主页上的实时小窗口矩阵：小窗口进入视口才挂载 iframe
（IntersectionObserver 懒加载），点击任意小窗口弹出全屏沉浸弹层（弹层打开时小窗口 iframe 卸载，
把 GPU 让给弹层；iframe 以 `key` 重挂载避免多个 WebGL 上下文并存）。

## 结构

```
app/                    页面与 API routes
components/             公告条 / Hero(R3F 城市) / HowItWorks / Features / DemoWall /
                        LiveDemo / Pipeline / Faq / Navbar / Footer …
content/*.json          站点内容数据（视频、demo、FAQ、元数据，改文案不用动代码）
lib/content.ts          内容数据访问层（类型 + getter + 双语 pick）
lib/strings.ts          全站 UI 中英文字典（en / zh 结构一致，类型约束）
lib/i18n.tsx            语言上下文（默认 en，localStorage 持久化，<html lang> 同步）
scripts/prepare_*.py    媒体资产生成脚本
scripts/screenshot_check.mjs + verify_shots.py   无头浏览器回归验证
nginx/                  反代配置（HTTPS 段已注释备用）
```

## 双语（中 / 英）

**默认语言为英语**（开发、部署、SEO metadata 均为 en），顶栏 `EN / 中文` 胶囊按钮切换，
选择持久化在 `localStorage`（`airobotsim.lang`）并同步 `<html lang>`；SSR 恒按 en 输出，
挂载后应用已存偏好，避免水合不匹配。文案分两层维护：

- **UI 字符串**（区块标题、步骤说明、面板日志等）：`lib/strings.ts`，`en` / `zh`
  两个对象结构由 TypeScript 严格对齐，改文案或加字段时两边都要补。
- **内容数据**（视频、demo、FAQ、站点元数据）：`content/*.json` 中以 `<field>`（中文）
  + `<field>_en`（英文）成对维护，渲染经 `pick(obj, field, lang)`，英文缺失自动回退中文。

## 内容更新

- **视频**：编辑 `content/videos.json`（文案、标签、`category` 分类、时长；英文对应
  `*_en` 字段），新视频加入 `scripts/prepare_videos.py` 的 `VIDEOS` 列表后重新运行。
- **FAQ / 公告 / 统计数字 / GitHub 链接**：`content/faq.json`、`content/metadata.json`。
- **区块顺序与编号**：`app/page.tsx` + `lib/strings.ts` 各区块的 `kicker` 小标。
- **ICP 备案号**：`lib/strings.ts` 中 `footer.icp` 占位，备案下来后替换。

## 腾讯云部署（CVM Ubuntu）

```bash
# 服务器上（假设代码在 ~/AIRobotSim）
cd ~/AIRobotSim/site
python3 scripts/prepare_videos.py && python3 scripts/prepare_demo.py
docker compose up -d --build     # site:3000 + nginx:80/443
```

流程要点：

1. **ICP 备案**（国内 CVM 绑域名必须，2-4 周）—— 备案期间可先用 `http://IP` 直连验证。
2. **HTTPS**：腾讯云控制台申请免费 DV 证书，下载 PEM 放 `nginx/certs/`（fullchain.pem +
   privkey.pem），启用 `nginx/nginx.conf` 注释的 443 段后
   `docker compose exec nginx nginx -s reload`。Let's Encrypt webroot 验证的话需自行挂载
   certbot 卷（见 nginx.conf 内注释）。
3. **视频上 COS + CDN**（推荐）：把 `public/videos/` 上传 COS 存储桶，开启 CDN 加速域名，
   然后把 `content/videos.json` 里的 `src` 改成 CDN URL；这样 CVM 只出页面流量。

## 无头回归

```bash
npm run build && npm run start -- -p 3100 &
node scripts/screenshot_check.mjs    # 截图 + 弹层/筛选交互断言（输出 /tmp/site-shots/）
python3 scripts/verify_shots.py      # 像素统计断言（非空白/非纯色）
```

`scripts/screenshot_check.mjs` 依赖仓库外 `~/tools/city-shot` 的 puppeteer（与城市 demo
截屏工具链共用），断言：WebGL canvas 存在、视频弹层可打开、分类筛选生效、控制台无报错。
