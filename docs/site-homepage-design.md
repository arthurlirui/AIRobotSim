# 项目主页设计（site/）

> AIRobotSim 对外介绍性主页的设计与实现记录：一个创业公司风格的单页站点，
> 首屏 Three.js 3D 城市、10 个能力演示视频墙、可交互在线 demo，
> 挂载腾讯云用于展示。落地代码在仓库 `site/` 目录，使用说明见
> [site/README.md](../site/README.md)。

设计日期：2026-12-05 ｜ 状态：已上线本地验证，待腾讯云部署

---

## 1. 定位与约束

主页是 **marketing site**，与 `app/` 仿真控制台（工作台）严格分离——它的任务是
"30 秒内让访客明白这是什么、有多酷"，不承载任何仿真功能。两者独立部署、独立演进。

三类核心展示物，全部复用仓库既有资产：

| 展示物 | 来源 |
|---|---|
| 首屏 3D 城市 | R3F 程序化生成，复用 `make_threejs_city_demo.py` 验证过的城市数据管线思路 |
| 10 个演示视频 | `examples/demos/output_demos/`（CARLA 8 个 + Three.js 城市 + 人形行走） |
| 在线交互 demo | `threejs_city_demo.html`，importmap 重写为站点相对路径后 iframe 嵌入 |

## 2. 技术选型

**主推方案（已落地）：Next.js 16 + Tailwind CSS v4 + React Three Fiber**

| 层 | 选型 | 理由 |
|---|---|---|
| 框架 | Next.js 16（App Router，standalone 输出） | 酷炫 landing 生态集中在 React 阵营；Route Handlers 兼做后端，一个部署单元 |
| 动效 | motion（原 Framer Motion）+ Lenis（`anchors: true`） | whileInView 进入动画 + 平滑滚动，避免 GSAP 的额外心智负担 |
| 3D | React Three Fiber + drei（Grid）+ 自写 GLSL | 声明式与组件树共生；建筑窗户/雾效用 InstancedMesh + ShaderMaterial，单 draw call 渲染全城 |
| 后端 | Next.js Route Handlers | 只读 JSON API（`/api/videos` `/api/demos` `/api/metadata`），构建时静态化 |
| 字体 | `geist` npm 包自托管 | 国内网络拉不到 Google Fonts，自托管规避构建期外网依赖 |

备选方案（未采用）：Astro 5 + vanilla Three.js——首屏性能更优，但动效组件生态远少于
React 阵营；Vue 系（与控制台统一技术栈）——同样受限于模版生态，且主页与控制台是
独立部署单元，混用无技术冲突。

**视频方案（已定）：自托管 + COS/CDN**——mp4 由 nginx/Next 静态服务直出（支持
Range 断点请求），流量上来后迁 COS + CDN，只改 `content/videos.json` 的 `src` 前缀。

## 3. 页面叙事

单页滚动，六个编号区块 + 公告条：

```
公告条 → Hero(3D城市) → 01 工作原理 → 02 核心能力 → 03 演示视频
       → 04 在线体验 → 05 技术架构 → 06 常见问题 → Footer
```

叙事线：**"它运行，你观测"**——先讲工作流（Agent 编排 → 仿真启动 → 观测 → 审批，
右侧粘性窗口随滚动切换 4 个模拟面板），再铺能力（Bento），用视频墙证明，
让访客上手玩（在线 demo），最后架构与 FAQ 收束。

### Hero 场景实现要点

- 程序化城市：19×19 格网，每 4 格留街道，确定性随机（mulberry32）保证每次同构；
  中心高、边缘矮的天际线分布。
- 建筑着色器：`InstancedMesh` + 自定义 ShaderMaterial——窗户从局部坐标的
  fract 网格计算，按 hash 点亮（青/暖双色），部分窗户随时间闪烁；高楼顶部
  霓虹描边；距离雾与场景 fog 对齐。**注意 uniform 更新必须走 ref**（React
  Compiler 禁止修改 useMemo 产物）。
- 车流：64 个 instanced 小方块沿街道双向移动，4 色循环（instanceColor）。
- 镜头：缓慢环绕 + 鼠标视差（`state.pointer`），`lerp(1 - 0.001^dt)` 帧率无关阻尼。

## 4. 内容与数据契约

内容全部外置 JSON（`site/content/`），改文案不动代码：

- `videos.json`：10 条视频（`category` 驱动筛选、`duration`/`engine` 显示徽标）
- `demos.json`：在线体验 iframe 源
- `faq.json`：FAQ 手风琴
- `metadata.json`：统计数字、GitHub 链接、`announcement` 公告条

`lib/content.ts` 提供类型化 getter；直接 `import` JSON 使构建期打包，
standalone 输出无需文件追踪。

**媒体资产生成**（`site/scripts/`，产物 gitignore、按需再生）：

- `prepare_videos.py`：mp4v → H.264（yuv420p + faststart，~200MB→83MB）+ 封面帧，
  输出时长清单回填 `videos.json`；ffmpeg 用 imageio-ffmpeg 静态构建（含 libx264）。
- `prepare_demo.py`：demo HTML importmap `/physics-lab/vendor/three.module.js` →
  `./vendor/three.module.js`，vendor 随拷贝，实现站点自包含。

## 5. 部署架构（腾讯云）

```
用户 → 域名（ICP 备案，2-4 周）
  └→ CVM Ubuntu · docker compose
       ├─ nginx :80/:443   HTTPS 终止（腾讯云免费 DV 证书）、gzip、反代
       └─ next-server :3000（standalone，页面 + API + 静态媒体）
视频（规模化后）→ COS + CDN，videos.json 的 src 改外链
```

## 6. 质量门禁

- `npm run lint`（ESLint + React Compiler 规则）+ `npm run build`（Turbopack，全路由静态化）
- 无头回归：`screenshot_check.mjs`（Puppeteer，复用城市 demo 截屏工具链）断言
  WebGL canvas 渲染、视频弹层可开、分类筛选生效、控制台零报错；
  `verify_shots.py` 对截图做像素统计（亮度方差 + 色彩数）防空白/纯色回归。

## 7. 已知限制与后续

- 在线体验区 iframe 内 demo 与主站视觉风格独立（原生 Three.js r160），未做主题统一。
- OG/社交分享图未配置；备案号在 Footer 占位。
- 视频弹层为 16:9 容器，CARLA demo 画幅（800×674）上下有黑边——如需满幅可按
  视频实际宽高比动态设 aspect-ratio。
