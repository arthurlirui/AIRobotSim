# AIRobotSim Demo 视频设计说明

> 项目 **AIRobotSim v1.0.0**（版本号见仓库根 `VERSION` 文件）的系统能力演示视频
> 设计与制作记录。所有视频画面文字统一使用项目名 + 版本号品牌标识，
> 不出现底层引擎等第三方名称；场景名称使用自定义中文命名。

录制日期：2026-11-27 ｜ 工具链：`~/tools/carla-scripts/demos/` ｜ conda 环境：`carla`

## 统一规格

| 项 | 规格 |
|---|---|
| 画布 | 800×674（上 800×450 主画面 + 下 400×225×2 副面板） |
| 帧率 / 时长 | 15 fps，45–100 s |
| HUD | Noto Sans CJK 中文渲染（PIL 叠加），顶部标题栏 + 底部状态行 + 右下品牌水印 `AIRobotSim v1.0.0` |
| 共用模块 | `demo_kit.py`：品牌常量、中文文字渲染、标题栏、录像封装、编队生成 |

## 八个 Demo

### Demo 1 · 城市街道多机器人编队运动

- **展示能力**：多机器人共享城市路网、编队行驶、交通混行
- **脚本**：`demo1_urban_fleet.py` → `output_demos/demo1_urban_fleet.mp4`
- **场景**：4 台机器人（彩色编队）+ 20 辆社会车辆，Traffic Manager 自动驾驶；
  35 m 高空俯瞰主视角（跟随领航）
- **副面板**：领航追尾视角 + 编队遥测（逐台速度 / 与领航间距 / 航向）
- **成片**：45 s / 675 帧

### Demo 2 · 无线通信系统：城市组网与城际中继部署

- **展示能力**：AIRobotSim `comm/` 模块的集群网络仿真（NR 信道 + 多跳中继路由）
  与三维链路可视化联动——链路质量不是画出来的，是 comm 模块逐帧计算的
- **脚本**：`demo2_comm_deployment.py` → `output_demos/demo2_comm_deployment.mp4`
- **场景**：3 座基站（城区 A 两座 + 城区 B 一座，间距 186 m 城际回传）
  + 5 台移动机器人接入；每帧把 CARLA 位姿喂给 `CommNetworkSimulator.step()`，
  链路按 SNR 着色（绿 >15 dB / 黄 5–15 dB / 红 <5 dB），
  每 5 s 发起一次"城区 A → 城区 B"端到端投递，多跳路径青色高亮
- **副面板**：链路统计（在线链路 / 可靠率 / 平均 SNR / 投递数 / 端到端时延）
  + 网络拓扑（活动中继路径、连通分量）
- **成片**：50 s / 750 帧；10 次城际投递成功 6 次——4 次失败真实反映了
  移动节点驶出中继范围时的链路中断（`drop_reason=link_down`）

### Demo 3 · 社区服务机器人任务执行仿真

- **展示能力**：任务级机器人 autonomy——持续路网行驶 + 任务队列调度
  （行驶 → 停靠执行 → 继续上路）+ 行人混行环境
- **脚本**：`demo3_community_tasks.py` → `output_demos/demo3_community_tasks.mp4`
- **场景**：小型配送机器人（Traffic Manager 自动驾驶，限速 30%）完成
  3 个社区配送任务：快递驿站 → 社区超市 → 居民楼下；每行驶一段
  （首段 10 s，其后各 15 s）停靠一处任务点原地执行 3 s，全部完成后
  定格收尾；10 名行人在人行道 AI 游走模拟人流
- **副面板**：俯瞰视角 + 任务队列（✓ 已完成 / ● 执行中 / ○ 待执行）
- **成片**：52 s / 781 帧，3 个任务全部完成（10 s → 28 s → 46 s 依次到达）

### Demo 4 · 多场景自动驾驶任务仿真

- **展示能力**：同一自动驾驶任务在三种环境条件下的连续执行 + 传感器跨条件鲁棒性
- **脚本**：`demo4_driving_scenarios.py` → `output_demos/demo4_driving_scenarios.mp4`
- **场景**（每 18 s 切换）：晴天城市道路（正午强光）→ 暴雨低能见度
  （80% 降水 + 35 dB 浓雾 + 满湿滑）→ 夜间道路（低照度，自动开大灯）
- **副面板**：深度相机（turbo 伪彩 0–60 m）+ 语义分割（CityScapes 调色板）
- **成片**：54 s / 810 帧

### Demo 5 · 多传感器融合感知仿真

- **展示能力**：多模态传感器同步感知——RGB / LiDAR / 语义分割三路视图
  同帧对齐，对应系统 `sensors/` 模块的多相机模型体系
- **脚本**：`demo5_sensor_fusion.py` → `output_demos/demo5_sensor_fusion.mp4`
- **场景**：ego 自动驾驶 + 20 辆交通流 + 8 名行人（为语义分割提供
  "行人"类别目标）
- **副面板**：32 线 LiDAR 鸟瞰点云（±25 m，按高度 viridis 着色，车头朝上，
  实时点数）+ 语义分割
- **成片**：50 s / 750 帧

### Demo 6 · 城市数字孪生昼夜循环

- **展示能力**：环境光照条件仿真——50 秒延时完成"正午 → 夜晚"的完整
  昼夜过渡，光照阶段自动切换，入夜后全城车辆自动开灯
- **脚本**：`demo6_day_night_cycle.py` → `output_demos/demo6_day_night_cycle.mp4`
- **场景**：24 辆交通流持续运行；太阳高度角 60° → -35° 线性下沉、
  方位角同步西移；五个光照阶段依次呈现（正午顶光 → 午后斜阳 →
  黄昏金色时刻 → 暮色蓝调时刻 → 夜晚人工光照）
- **副面板**：街景近景视角 + 环境状态面板（模拟时钟 12:00 → 23:00、
  太阳角度、车灯状态、进度条）
- **成片**：50 s / 750 帧；32.6 s 处自动触发全城车灯

### Demo 7 · 深圳路网城市数字孪生驾驶仿真

- **展示能力**：**真实城市路网数据接入**——OSM 衍生的深圳福田 CBD 路网经
  OpenDRIVE 运行时加载（零源码构建），实现真实路网拓扑上的驾驶仿真
- **脚本**：`~/tools/shenzhen-demo/`（`make_xodr.py` 生成器 +
  `demo7_shenzhen_roads.py` 录制）→ `output_demos/demo7_shenzhen_roads.mp4`
- **数据链路**：GitHub `bear20252026/gtashenzhen` 的 OSM 衍生深圳数据集
  （62,088 条道路 + 83,182 栋建筑，覆盖深圳核心区 62×35 km）→
  提取福田原点 ±1.2 km 范围 **392 条可驾驶道路 / 97.3 km** →
  手写 OpenDRIVE 生成器（直线段逼近中心线，格式对齐 CARLA 可解析样例）→
  `client.generate_opendrive_world()` 运行时加载（771 个生成点）
- **场景**：1,080 栋真实建筑线框体量（真实轮廓 + 高度，最高 376 m）；
  ego 沿真实道路中心线 pursuit 追踪驾驶（不依赖 Traffic Manager——
  无 junction 的运行时路网上 TM 会冲出道路末端）；12 辆 NPC 交通流
  （TM + 每秒重生看门狗）；HUD 实时显示经纬度（原点 N22.5431° E114.0579°）
- **副面板**：车端追尾视角 + 路网统计（道路/建筑/在线车辆/重生次数/经纬度）
- **成片**：60 s / 900 帧；11 次 NPC 越界重生（看门狗正常工作）

### Demo 8 · 十类机器人任务全景（城市 / 社区 / 家庭）

- **展示能力**：10 种不同运动形态的机器人完成各自任务——乘用 / 重货 /
  轻货 / 应急 / 消防 / 警务 / 微型四轮 / 两轮 / 双足人形 / 四旋翼，
  横跨城市、社区、家庭三类空间尺度
- **脚本**：`examples/demos/demo8_city_segments.py`（1–8 段）+
  `demo8_home_robots.py`（9–10 段）+ `demo8_merge.py` →
  `output_demos/demo8_robot_missions.mp4`
- **城市/社区段（1–8）**：真实深圳福田路网，每段 ~20 s（段落卡 → 前往 →
  作业停靠 → 完成返程），按形态匹配道路等级，pursuit 追踪驾驶
- **家庭段（9–10）**：**AIRobotSim 原生内核驱动**（不依赖外部引擎）——
  G1 人形由 biped IK 步态驱动（审查修复后 base_height=0.58 保证 IK 可达），
  室内巡检无人机由 UAV 速度模型驱动；逐连杆三维线框渲染 + 俯瞰路径小图
- **设计详情**：见 [robot-mission-demos.md](robot-mission-demos.md)
  （10 机器人 × 环境 × 任务矩阵）与 [code-review.md](code-review.md)
  （审查发现如何影响实现）

## English Demo Descriptions

> Introductory copy for the AIRobotSim v1.0.0 demo series — suitable for the
> project page, release notes, or video descriptions.

**Series intro.** *The AIRobotSim demo series showcases an experimental platform
where real-world fidelity — reconstructed scenes, real city road networks,
physical-layer communication models — meets reproducible, observable
simulation. Each demo is a self-contained experiment: every metric on screen
is computed live by the platform's simulation kernels, not pre-baked.*

**Demo 1 · Urban Multi-Robot Fleet Motion.**
Four autonomous robots operate as a coordinated fleet on a shared urban road
network, mixed with twenty human-driven vehicles under full traffic conditions.
A 35-meter overhead vantage reveals the fleet's formation geometry, while a
live telemetry panel tracks per-robot speed and inter-robot spacing in real
time. The demo exercises the platform's multi-agent orchestration layer — the
baseline infrastructure for studying formation control, traffic integration,
and fleet-level decision-making before any physical deployment.

**Demo 2 · Wireless Communication Deployment: Urban Networking and
Inter-City Relaying.**
Three base stations and five mobile robotic nodes form a self-organizing
hybrid network whose link quality is computed frame-by-frame by the platform's
physical-layer channel models (3.5 GHz NR) — every colored link, SNR value,
and relay path on screen is live simulation output, not scripted visuals.
Inter-city packets traverse multi-hop relay paths that appear, carry traffic,
and break as nodes move: six of ten end-to-end deliveries succeed, and the
four failures are genuine link outages. This is a first step toward treating
communication constraints as a first-class dimension of swarm coordination
research — where message delivery, not idealized information sharing, shapes
collective behavior.

**Demo 3 · Community Service Robot: Task Execution.**
A delivery-class service robot executes a queue of real-world tasks — pickup
station, community mart, residential drop-off — on pedestrian-shared roads:
continuous navigation, curb-side docking, on-site task execution, and
resumption, amid AI-driven pedestrian flows. The task panel tracks the queue
from pending to served. The demo distills task-level autonomy into its
essential loop (navigate → dock → serve → proceed), the architectural pattern
for last-mile logistics, community services, and human-shared-space robotics.

**Demo 4 · Multi-Scenario Autonomous Driving.**
One driving task runs continuously across three environmental regimes — clear
noon, heavy rain with dense fog and saturated surface wetness, and night with
automatic low-beam activation. Synchronized depth and semantic-segmentation
panels expose how each sensing modality degrades and recovers across
conditions. Reproducible environmental stress is the premise of all-weather
autonomy evaluation: the same trajectory, the same actors, only the world
changes.

**Demo 5 · Multi-Sensor Fusion Perception.**
Three synchronized sensing modalities — RGB vision, a 32-beam LiDAR point
cloud rendered as a height-coded bird's-eye scan (±25 m), and semantic
segmentation — are aligned frame-by-frame over a single ego trajectory in
dense urban traffic with pedestrians. The demo mirrors the platform's
extensible sensor-model family and anticipates multi-modal fusion research in
which complementary modalities must be registered, cross-validated, and fused
under real scene complexity.

**Demo 6 · Urban Digital Twin: Day-Night Cycle.**
A fixed aerial vantage compresses a full diurnal cycle into fifty seconds:
solar elevation sweeps from noon down to −35°, five lighting regimes evolve
continuously — and the entire vehicle fleet switches on headlights
automatically as the sun crosses the horizon. Fully programmable environment
state (solar geometry, atmosphere, weather) is the building block for
long-horizon, time-varying scenario simulation and closed-loop policy
training under non-stationary lighting.

**Demo 7 · Shenzhen Road Network: Real-City Digital Twin Driving.**
A drivable digital twin of Shenzhen's Futian CBD is assembled entirely from
open real-world data: 392 roads spanning 97.3 km and 1,080 building massing
volumes with true footprints and heights are runtime-loaded from OSM-derived
geometry via OpenDRIVE — no engine rebuild required. Vehicles follow real
road topology (the HUD reports live WGS84 coordinates), with building-scale
urban context rendered from real outlines. This establishes the data pipeline
that scales simulation from synthetic towns to arbitrary real cities: any
city with open map data becomes a candidate testbed.

## 制作要点与踩坑

- **中文 HUD**：OpenCV 自带字体不支持中文，用 PIL + Noto Sans CJK 渲染后
  叠加回 BGR 画布（`demo_kit.put_text`，带描边阴影保证任意背景可读）
- **品牌规范**：`demo_kit.py` 中 `PROJECT`/`VERSION` 常量统一管理，
  地图名等可能含第三方字样的信息一律不上屏，场景用自定义中文名
- **CARLA 1.0 车型库变化**：旧版常见蓝图（如 `vehicle.microlino`）已不存在，
  `find` 失败抛 `IndexError`（非 `KeyError`）；实际可用车型以
  `bp_lib.filter('vehicle.*')` 运行时列举为准（demo3 改用 `vehicle.mini.cooper`）
- **BasicAgent 在人流密集场景不可靠**：全局规划器（A* + 局部避让）在行人
  穿行 + 路口等待的现实交通中会被长期卡停（实测 50 m 任务走了 80 s，
  第二个任务被连续堵停 50 s、7 次重规划无效）。任务型 demo 改用
  Traffic Manager 驾驶 + 沿途动态设点停靠的方案后 52 s 稳定完成全部任务——
  **demo 设计原则：画面要展示的是任务执行过程，驾驶底盘用最稳的方案**

## 与系统功能模块的对应

| Demo | 对应 AIRobotSim 模块 |
|---|---|
| 1 多机器人编队 | `robots/mobile_base`（多平台运动）、`simlab/world`（多智能体编排） |
| 2 通信部署 | `comm/channel`（NR 信道）、`comm/network`（拓扑 / Dijkstra 中继 / 投递） |
| 3 社区任务 | `algorithms/navigation`（全局 + 局部规划）、`rl/envs`（任务环境） |
| 4 多场景驾驶 | `sensors/`（深度 / 语义多模态）、环境条件渐变（`core/terrain_generator` 同思路） |
| 5 传感器融合 | `sensors/`（LiDAR / 深度 / 语义 / 热像等多模态体系） |
| 6 昼夜循环 | 环境光照仿真（与 `core/terrain_generator` 的环境条件设计同源） |
| 7 深圳路网 | 真实路网数据接入（OSM → OpenDRIVE 运行时加载），呼应平台"真实场景"定位 |

## 重制方法

```bash
conda activate carla
# 先启动服务端：~/tools/Carla-1.0-Linux-Shipping/CarlaUnreal.sh
cd ~/tools/carla-scripts/demos
python demo1_urban_fleet.py        # 或 demo2/3/4/5/6，各自独立可跑
# 产物在 output_demos/，关键帧 *_key*.png 同目录
```
