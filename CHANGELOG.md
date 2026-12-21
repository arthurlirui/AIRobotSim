# 更新日志 (Changelog)

本项目的所有显著变更都记录在此文件中。

版本遵循 [语义化版本 (Semantic Versioning)](https://semver.org/lang/zh-CN/)。**1.0.0 之前**处于研究迭代期:`0.MINOR` 每递增一次代表一个里程碑模块合入,期间 API 可能调整;`PATCH` 用于修复。版本与功能的完整对照表见 [docs/functional-design.md §7](docs/functional-design.md)。

---

## [1.2.0] — 2026-12-21:技术路线巡览与站点体验升级

### 新增(站点)
- **技术路线巡览**(`site/components/RouteExplainerDemo.tsx`、`site/content/route-demo.json`、`site/lib/use-video-playback.ts`):六个真实 Demo 片段串成一条 27 秒技术路线,支持章节跳转、双语解说、真实媒体控制、可见性暂停、自动播放失败兜底和移动端触控尺寸;训练段明确标注为“已记录实验结果”,不伪装成现场训练
- **巡览视频生产与验证**(`site/scripts/build_route_demo.py`、`site/scripts/verify_route_demo.mjs`、`demo/City-Online/scripts/capture_route_demo.cjs`):同一 JSON 驱动合成与页面章节;Chromium 真实媒体管线验证覆盖播放、暂停、离屏保留进度、章节跳转、语言切换、移动端无横向溢出、重播、媒体失败与降级路径
- **视频准备脚本**(`site/scripts/prepare_videos.py`)新增 `route-explainer` 与 `--only` 过滤

### 变更
- 版本号统一升级到 **1.2.0**:`VERSION`、`site/package.json`、`site/package-lock.json`、站点元数据、导航徽标与 README
- 站点公告更新为 v1.2.0
- `site/lib/io-fallback.ts` 暴露 `window.__airobotsimIOFallback`,供媒体播放器区分真实可见性与兜底可见性

---

## [未发布] — 设计文档

### 新增(设计)
- **UE 桌面端总体设计**([docs/ue-desktop-design.md](docs/ue-desktop-design.md)):桌面端软件系统选定**路线 B**——以 CARLA 1.0(UE 5.8)fork 为宿主工程、自研代码收敛为 6 个 AIR* UE 插件,Python 内核保留为伴生进程与仿真权威(零重写);**3DGS 采用 `SplatBackend` 多插件共存架构**(XGRIDS LCC4Unreal 首选——UE 5.4–5.8 与 CARLA 1.0 引擎版本对齐、PLY/SPZ/SOG/LCC2 多格式、深度输出与碰撞网格、官方声明支持 CARLA;开源光栅化后端与 Mesh 兜底管线共存,按格式/规模/能力三级路由);覆盖 README 关键功能与主页 13 个 demo 能力域(三维环境地图加载 / 机器人模拟 / 无线电模拟 / 交通模拟 / 数字孪生);含 D0–D4 分期路线图(D0 为 LCC×CARLA 兼容性、Windows 构建、URDF Importer 三项风险消除实验)、8 项风险登记与 7 条 ADR

### 新增(功能,桌面端 Phase D0 工程底座)
- **`desktop/` 工作区**([desktop/README.md](desktop/README.md)):
  - **AIRBridge 协议**(`desktop/proto/airsim_bridge.proto`):内核 ↔ UE 帧同步的权威契约,逐字段对齐 `server/app.py` WS 消息与 `server/payloads.py` 帧负载;`RobotSnapshot` 补充 `joint_angles/foot_positions/foot_contacts`(UE 骨骼驱动,与 `RobotState` 同构);`payloads._finite` 的 NaN/Inf→None 语义用 proto3 `optional` 显式存在性表达
  - **Python 映射层**(`desktop/kernel/airsim_bridge/`):payload dict ↔ proto 双向编解码 + 生成的 pb2(protoc 产物随仓库提交)
  - **冒烟入口**(`desktop/kernel/run_kernel.py`):SimSession → `1 created + N frame` 长度前缀二进制信封流,stdout 管道模式全链路可解码
  - **6 个 AIR* UE 插件骨架**(`desktop/Unreal/Plugins/`):AIRSplatPlugin 含 `IAIRSplatBackend` 接口 + `FAIRSplatCapabilities` 能力声明 + `UAIRSplatRouterSubsystem` 三级路由(格式→规模→能力);AIRBridge/AIRRobotics/AIRComm/AIRTwin/AIRConsole 为模块骨架,全部零改动上游目录(保留 CARLA fork rebase 能力)
  - **D0 实验手册**(`desktop/d0/runbook.md`):Linux 箱四项风险消除实验(源码构建+插件注入 / LCC×CARLA 兼容性 / URDF Importer 核验 / Windows 构建探针),每项含命令、通过判据与降级路径
  - **测试**:`tests/test_bridge_proto.py`(合成帧往返 / NaN→None 语义 / 骨骼字段保真 / created+command 往返 / 真实 SimSession 集成),已并入 `tests.run_all`

---

## [1.0.0] — 2026-11-23:城市级智慧城市模拟器与数字孪生平台(Phase 1–4 全部交付)

> 本条目合并了四个里程碑的实现记录(阶段划分见 [功能设计 §7](docs/functional-design.md),实现效果见 [功能截图](docs/screenshots/README.md)):v0.8.0 城市地图底座 → v0.9.0 行驶智能体与交通 → v0.10.0 数字孪生形态 → v1.0.0 智能与生态深化。

### 新增(环境)
- **CARLA 0.9.16 测试环境**(2026-11-22):安装于 `/srv/mergerfs-disks/disk03/carla/`(主包 + 21 张地图 + conda 环境 `carla`),已通过地图加载 / 教程脚本 / 交通流 / 动态天气 / 三传感器截图全链路验证;安装记录、配置、已知问题与维护清单见 [docs/carla-environment.md](docs/carla-environment.md)

### 新增(功能,Phase 1 核心)
- **`citymap/` 城市地图模块**:
  - `osm_loader.py` — OSM XML 解析(建筑 / 路网),WGS84→本地 ENU(可选 pyproj 高精度投影,默认等距圆柱近似),楼高由 `building:levels`/`height` 标签或面积估计
  - `road_network.py` — 有向路网图(保留 OSM 共享节点 → 真实路口拓扑)、最近节点/边吸附、Dijkstra 路由(距离或时间权)、car/foot/cycle 可行子图
  - `building_model.py` — 挤出建筑白模(墙体 + 屋顶三角网格),向量化 Möller–Trumbore 射线求交 + bbox 预筛选、点内含碰撞、屋顶高度查询
  - `gs_city.py` — 分块 3DGS 城市:块索引 + 跨块射线行进 + LoD 就绪,单块零改动复用 `GaussianSplatEnv`
  - `semantics.py` — 语义区域(禁飞 / 走廊 / 作业 / 弱覆盖),高度带 + 多边形
  - `citymap_api.py` — `CityMap` 统一门面:与 `GaussianSplatEnv` 同构查询接口(通信 LOS / 交互模块换引用即可升级城市尺度)、批量 `ray_cast_batch`(含地面回波)、坐标往返、`from_flat` 零数据降级
- **传感器扩展**(`sensors/`):
  - `lidar.py` — 旋转激光雷达:方位 × 通道扫描几何(机体坐标系约定)、距离噪声(加性+比例)、丢点、雨雾衰减、强度近似
  - `imu.py` — 三轴加速度计 + 陀螺仪:比力 / 角速度解算、bias 随机游走、白噪声、真值 bias 访问器
  - `gps.py` — GNSS:天空星座采样 + 射线遮挡、楼宇峡谷丢星 / HDOP 恶化 / 多径偏差、RTK 模式、<4 星无解
- **测试**:`tests/test_citymap.py`、`tests/test_sensors_lidar_imu_gps.py`,已并入 `tests.run_all`
- **样例数据**:`assets/city/mini_city.osm` — 3×3 网格路网 + 16 栋建筑合成城市(路口共享节点,`tests/generate_mini_city.py`)
- **功能截图**:`docs/screenshots/`(城市俯视+路由 / 3D 白模 / 激光扫描 / GNSS 峡谷 / 语义区域,`tests/generate_city_screenshots.py`)

### 新增(功能,Phase 1 收尾:前端城市模式与交通流)
- **`citylab/` 数字孪生编排包(首个模块)**:`traffic_coupler.py` — `TrafficAgent` 轻量街道代理 + `BuiltinFlowCoupler`(Layer 0 零依赖微观交通流:路网随机 OD 路由 + Krauss 简化跟驰 + 到达即重生成;`TrafficCoupler` 抽象基类为 SUMO Layer 1 / CARLA Layer 2 预留接口)
- **仿真编排**:`simlab/scenario.py` 支持 `env: {city: {source: "mini"|路径|flat}}`,构建 `CityMap` 世界(查询接口与 `GaussianSplatEnv` 同构,World/机器人/算法/通信零改动接入);`CityMap.splats` 兼容属性提供建筑角点障碍真值
- **控制台后端**:`server/payloads.py` 新增 `city_payload`(白模足迹 + 路网线段)与 `traffic_payload`;`created` 消息携带 `city` 字段,每帧新增 `traffic` 帧类型(`SimSession.step_traffic`)
- **控制台前端**(`app/`):
  - `SimViewport.vue` 城市渲染:挤出白模(按高度着色 + 描边)+ 黄色路网条带 + 交通流车辆(自发光材质,城市尺度可辨认)+ 城市尺度相机/雾自适应
  - `SimView.vue` 新增「城市街景(mini city + 交通流)」场景与交通流车辆数滑杆
- **测试**:`tests/test_server_api.py` 新增城市会话冒烟测试(城市几何断言 / 交通流 12 车运动断言 / 非城市会话回归)
- **控制台截图**:`docs/screenshots/console_city_view.png` / `console_city_full.png` / `console_procedural_view.png`(`tests/generate_console_screenshots.py`,Playwright 驱动真实浏览器操作:选城市场景 → 连接 → 播放 → 截图)

### 修复
- **REINFORCE 学习停滞**(`rl/policy.py` + `rl/algo.py`):初始 `log_std=0`(std=1)使 tanh 压缩后的动作大量饱和在 ±1,梯度因子 `(1-mu²)` 趋零导致后期回报停在 -1.0(原 `test_rl` 确定性失败);策略新增 `init_log_std=-0.5` 参数(默认启用),REINFORCETrainer 的学习率与 ImitationTrainer 统一为 5e-3,测试预算调整为 40 次迭代。对照实验(30 次迭代,late-phase 回报):基线 -1.21 → 修复后 +0.14 且方差更小

### 新增(功能,Phase 2 开工:行驶智能体与交通规划)
- **自动驾驶汽车** `robots/vehicle.py`:`BicycleVehicle` 运动学自行车模型(前轮转向 / 轴距 / 转向角与加速度限幅 / 曲率一致航向积分),继承 `MobileRobot`;`World._apply_actions` 新增 `(speed, steer_deg)` 驾驶动作分支
- **驾驶栈** `algorithms/driving.py`(kind=`driving`,注册 `simlab.registry`):
  - `DrivingStackBase` — 感知→规划→控制契约(route + lane_map 观测,(speed, steer) 动作)
  - `LaneKeepStack` — Pure Pursuit 横向控制(逐段弧长投影视线点 + 曲率感知减速);修复了"最近顶点"视线点在弯道导致的目标落后/绕圈缺陷
  - `AStarFrenetStack` — 路网全局路由 + Pure Pursuit 跟踪 + 纵向运动学刹车曲线 v=√(2a(c−d)),对路线内静止障碍安全刹停
- **交通规划算法族** `algorithms/traffic.py`(kind=`traffic`,5 个算法注册):
  - `DijkstraRouter` — 车辆全局路由(输出 route + 里程)
  - `FixedCycleSignal` / `AdaptiveSignal` — 固定配时基线 vs 排队加权自适应配时(对向绿灯对 + 最小绿灯防饿死);4 臂路口仿真中非对称需求下平均延误降低 55%
  - `CorridorAllocator` — UAV 低空走廊分配,穿越禁飞区自动抬升到顶界以上
  - `V2XCoordinator` — 通信约束下的路口通行次序(在线车辆按距离排序,失联车辆降级 + 保守让行)
- **测试**:`tests/test_vehicle.py`(自行车模型解析解 / 城市路线车道保持 400m 横向误差 0.00m / 700m 三转弯路线 0.11m / 障碍前 4.6m 刹停)、`tests/test_algorithms_traffic.py`(注册表 / 路由 / 配时决策 / 延误对比 / 走廊 / V2X),均并入 `tests.run_all`
- **截图**:`docs/screenshots/city_vehicle_route.png`(mini city 路网上的车辆轨迹 + 速度曲线)、`traffic_signal_comparison.png`(排队时序 / 绿灯相位时间线 / 延误对比),`tests/generate_phase2_screenshots.py`

### 新增(功能,Phase 4:CG 地图处理、CARLA L2 实机耦合与城市级 RL)
- **`algorithms/map_processing.py`**(kind=`mapproc`,四算法注册):
  - `GaussianSegmenter` — 高斯基元语义分类(动态残影/植被/地面/建筑,含"绿色低位优先判植被"的规则顺序修复)
  - `DynamicFilter` — 动态残影剔除(低透明度 + 空间孤立),原地返回静态底座,幂等
  - `GaussianMeshExtractor` — 2.5-D 顶面网格(高斯中心分箱取顶,碰撞/导航可用的水密高度场)
  - `RoadMarkingExtractor` — 亮色地面要素 → 就近聚类(并查集)+ PCA 主轴 → 折线(Lanelet2 矢量底图几何)
- **`citylab/carla_coupler.py` — CARLA Layer 2 实机耦合**:对运行中的 CARLA 0.9.16 服务器(Town10HD_Opt)实车验证——生成 12 辆车、位姿镜像为 TrafficAgent、车尾相机截图、干净拆除;实测 11/11 车辆移动、均速 9.3 m/s。修复了 CARLA API 单位误判(Python API 返回米,非 UE 内部厘米);TM 端口可配(与共存客户端隔离);`create_layered_coupler` 实现 CARLA→SUMO→内置的三层自动降级
- **城市级 RL** `rl/city_envs.py`:`CitySignalEnv` 多路口信号控制环境(**时变需求**:半程 NS 高峰→半程 EW 高峰,自适应控制的真实优势场景)、塑形奖励(即时服务奖励 + 队列压力 + 切换惩罚——纯延迟奖励会使 REINFORCE 塌缩到"永不切换"局部最优)、`SignalPolicy` 线性 softmax + REINFORCE(回报标准化优势)。实测:训练 -0.89 → +0.30,贪心策略比固定周期好 28%
- **测试**:`tests/test_phase4.py` 7 组(mapproc 注册/分割/过滤/网格/标线/RL 对比/CARLA 兜底)并入 `tests.run_all`
- **截图**:`map_processing.png`(重建→分割/静态底座/网格/矢量标线四联图)、`city_rl_training.png`(训练曲线 + 队列对比 + 学到的相位调度)、`carla_coupling.png`(CARLA 实机耦合追尾相机帧)

### 新增(功能,Phase 3 收尾:孪生形态控制台)
- **server 孪生模式**:`twin` 配置(SimSession 构建 TwinWorld——活跃块调度 + TwinSync 校准 + KPI 聚合);`created` 消息携带 `twin_sync` 偏差,每帧新增 **`kpi` 帧类型**;修复 SimSession 重写时丢失 `_build_traffic` 的回归
- **前端控制台**:城市场景新增「数字孪生模式」开关 + 逐边真实路况注入;实时 **KPI 面板**(交通均速/流量率/车辆数/任务进度/能耗/CO₂)
- **截图**:`console_twin_mode.png`(控制台孪生模式全页:KPI 面板实测均速 5.43 m/s、流量率 75%、进度 5.2%)
- **测试**:`test_server_api` 新增孪生会话测试(kpi 帧断言 + twin_sync 偏差 + 非孪生回归),7/7 通过

### 新增(功能,Phase 3 开工:数字孪生编排层与感知规划算法族)
- **`citylab/twin_world.py` — TwinWorld**:城市级孪生世界(继承 `simlab.World`)——tile 活跃块调度(机器人所在 tile + Moore 邻域内的交通代理步进,块外冻结:实测 50 车中 31 冻结 / 活跃照常移动)、三时钟模式(faster / realtime 对齐墙钟 / step)、交通校准钩子
- **`citylab/twin_sync.py` — TwinSync**:真实数据注入与校准——按路网的边级实时车速(`speed_ratio` 校准孪生交通)、环境参数(雨雾衰减等)、OD 需求;可选 MQTT 接入(paho 缺失时优雅降级);`export_diff` 真实 vs 孪生偏差报告
- **`citylab/kpi.py` — CityKPI**:城市级指标聚合(交通均速/流量率、任务进度、通信可用性、感知算法指标聚合、物理能耗模型 P=Crr·m·g·v+½ρCdA·v³ + CO₂ 当量)带时间序列
- **修复**:`BuiltinFlowCoupler.setup` 未初始化 `agent.pos`(所有车从原点出发,tile 过滤下全城冻结)——现在放置后立即同步位置
- **`algorithms/sensor_planning.py`**(kind=`sensorplan`):`NextBestViewPlanner`(覆盖栅格 + 信息增益选点,NBV 探索覆盖率 0.34→0.83)、`CoveragePlanner`(牛耕式全覆盖,100% 完成)、`CooperativeSensingSwarm`(3 机分区协同,100% 完成)
- **`algorithms/vision.py`**(kind=`vision`):`ProjectionDetector`(前视单目深度 → 连通域 2.5D 检测框 + 世界系反投影,57m 墙面检出 53.2m)、`VisualOdometry`(2D ICP 扫描匹配里程计,直接 SVD 求解,4m 行驶最大漂移 0.00m)
- **测试**:`tests/test_twin.py` 6 组(tiles/KPI/可复现、TwinSync 校准、tile 冻结、NBV、覆盖/协同、检测/VO)并入 `tests.run_all`
- **截图**:`docs/screenshots/twin_dashboard.png`(孪生仪表盘:活跃块 + 交通流 + KPI 时序 + TwinSync 偏差表)、`sensor_planning.png`(NBV 覆盖增长 + 3 机分区协同)

### 新增(功能,Phase 2 完成:传感器套件、SUMO 耦合层与前端 ego 驾驶)
- **传感器套件** `sensors/rig.py`:`SensorRig` 多传感器同步采集(相机族 / 激光雷达 / IMU / GPS 自动分派,统一时间戳,标定摘要);配套修复 `CityMap.collision` 返回 splat 代理索引 + `_nearby_indices` 使相机渲染管线在城市环境零改动工作
- **交通耦合 Layer 1** `citylab/sumo_coupler.py`:`road_network_to_sumo` 路网 → SUMO plain XML(nod/edg,y 翻转 + km/h 换算 + 优先级映射)、`SumoCoupler` TraCI 适配、`create_traffic_coupler` 自动后端选择(SUMO 可用→Layer 1,否则 Layer 0 兜底);`BuiltinFlowCoupler` 补充 Krauss 离散安全速度硬约束(消除追尾可能性)
- **前端 ego 驾驶**:控制台城市场景新增「自动驾驶 ego 车辆」(起点/终点可配),`BicycleVehicle` 以车型渲染,`astar_frenet` 驾驶栈经 WS 实时驱动;server catalog 暴露 `driving` 算法族,scenario 支持 `type: "vehicle"` 机器人
- **测试**:`tests/test_sensors_rig.py`(标定摘要 / 同步采集 / 运动体采集 / 确定性)、`tests/test_citylab.py`(Layer 0 流 / 跟驰安全间距 / SUMO 导出 / 后端兜底),均并入 `tests.run_all`
- **截图**:`docs/screenshots/console_ego_drive.png` / `console_ego_full.png` — 控制台中 ego 车辆在城市街景与交通流中实时行驶(实测横向误差 0.000 m)

## [0.7.0] — 2026-11-22:城市级蓝图(当前版本)

本项目从"单场景机器人集群实验平台"正式升级为**城市级智慧城市模拟器与数字孪生平台**的蓝本:完成愿景/使命与总体设计,给出可直接开发的功能级(API)设计,建立版本体系。

### 新增
- **设计文档体系**(`docs/`):
  - `city-digital-twin-design.md` — 城市级模拟器与数字孪生总体设计:愿景使命、五层架构、"模拟器 + 孪生"双形态、地图/传感器/算法/机器人四模块设计、`citylab/` 孪生编排、差距分析与四阶段路线图
  - `functional-design.md` — 功能设计:`citymap/` / `sensors/` 扩展 / `robots/vehicle.py` / `algorithms/` 四个新算法族 / `citylab/` / 控制台协议扩展的 API 级契约与验收断言
  - `opensource-tools-survey.md` — 开源工具调研(2026-11):CARLA 1.0 / SUMO 1.28 / Cesium 3D Tiles / Lanelet2 / OpenDRIVE / 城市级 3DGS(CityGaussian、BlitzGS、LoBE-GS)等 10 个能力域选型 + 8 条 ADR
- **版本体系**:`VERSION` 文件 + 本 CHANGELOG(0.1.0–0.6.0 按提交历史回溯建档)
- README 重写:城市级愿景与使命、文档索引、模块一览补全(`algorithms` / `simlab` / `server` / `app`)

### 变更
- 平台定位表述更新:当前仓库 = 城市级蓝图的已落地内核(单场景 3DGS + 多机器人集群端到端可用)

## [0.6.0] — 统一仿真控制台

### 新增
- `server/`:FastAPI 仿真控制台后端 — REST(`/api/catalog`、`/api/scenarios/run`、`/api/comm/*`、`/api/design/*`)+ WebSocket(`/ws/sim` 可逐步步进会话)
- `server/payloads.py`:仿真对象 → JSON 帧负载(机器人位姿 / 激光雷达 / 通信链路 / 算法指标 / 地形)
- `app/`:Vue 3 + Pinia + Three.js + Vite 前端 — 实时仿真(WebSocket 实时流 + 3D 视口,播放/暂停/单步/倍速)、通信实验、构型设计三个标签页
- `tests/test_server_api.py`:REST + WebSocket 冒烟测试
- 浏览器端虚拟实验室脚手架:`chemlab/`(Three.js + Vite)、`physics-lab/`(Three.js + cannon-es)

## [0.5.0] — 算法平台

### 新增
- `algorithms/`:四族算法统一抽象与参考实现 — SLAM(占栅格 / 位姿图)、导航(势场 / A*+DWA)、集群(Boids / 领航-跟随 / 共识)、检测(欧氏聚类 / 射线包络);统一生命周期 `setup → step → teardown → metrics`
- `simlab/`:仿真编排内核 — `World`(单一仿真世界)、`Scenario` / `Episode`(配置化实验)、`Benchmark`(多种子批跑 + 报告)、`Metrics`、`AlgorithmRegistry`(`@register(kind, name)`)、`VectorizedSwarm`(向量化集群步进)、`Orchestrator`(进程级并行)
- `tests/test_algorithm_platform.py`

## [0.4.0] — 元器件级构型设计

### 新增
- `design/`:元器件库(Link / Joint / Actuator / ContactPoint / SensorMount)、`RobotDesign` 校验 + JSON 序列化 + 随机构型生成、`SimRobot`(树状 FK / 雅可比 / 阻尼 IK / PD 执行器 / 3DGS 接触)、`GaitController`(通用步态,足端落在重建地形上)
- `docs/design-module-design.md`、`tests/test_design.py`

## [0.3.0] — 感知、学习与完整通信

### 新增
- `sensors/`:相机光学模型族 — 单目 RGB(shot/read 噪声)、双目深度(视差模型 σ∝Z²)、iToF(相位卷绕 + 多径 + confidence)、热成像(NETD + 固定模式噪声)、近红外(1/Z² 衰减 + 红边)
- `rl/`:Gym 风格导航环境(可选通信耦合奖励)、高斯 MLP 策略、REINFORCE(带基线)+ DAgger 风格模仿学习
- `comm/` 扩展:几何遮挡信道(Layer 1,复用 `GaussianSplatEnv.ray_cast`)、Sionna RT 射线追踪(Layer 2,可选)、THz 分子吸收(100 GHz–1 THz)、FSO(Gamma-Gamma 湍流 + 指向误差)、光纤、调制库(BPSK/QPSK/M-QAM/OOK)与链路预算(SNR/Shannon/BER)、预置实验场景(集群中继 / mmWave 遮挡 / THz 短距 / FSO 指向)
- `robots/mobile_base.py`:轮式(差速驱动)与无人机(四旋翼)
- `tests/test_sensors.py`、`tests/test_rl.py`、`tests/test_mobile_robots.py`、`tests/test_comm_sionna.py` 等

## [0.2.0] — 通信仿真基座

### 新增
- `comm/`:适配器模式统一信道接口 `ChannelModel.generate(tx, rx, t) → ChannelState`;Layer 0 统计信道(自由空间 / 对数距离 / 3G·4G / 5G NR / mmWave);集群网络仿真(节点 / 动态拓扑 / Dijkstra 中继路由 / 事件 / 快照)
- `tests/test_comm_channel.py`、`tests/test_comm_network.py`

## [0.1.0] — 仿真内核

### 新增
- `core/`:数学工具、`GaussianSplatEnv`(3DGS 体积占据模型:高度 / 碰撞 / 法向 / ray_cast)、地形高度场、URDF 解析
- `robots/`:足式机器人基类 + 双足(G1)/ 四足(Go2)/ 六足(Hexplorer)+ URDF 工厂
- `control/`:步态规划(walk/trot/wave/tripod…)、整体运动控制
- `interaction/`:地形适应、碰撞响应、射线"激光雷达"感知、`InteractionEvent` 交互事件模型
- `assets/`:Three.js 渲染前端(`preview.html`)、JSON 动画数据管线、Unitree URDF 库、legged_gym 参考
- 程序化地形生成器 9 种(flat/rough/slope/stairs/obstacles/stepping_stones/gap/pit/wave)+ 课程网格

---

[1.0.0]: https://github.com/placeholder/AIRobotSim/compare/v0.7.0...v1.0.0
