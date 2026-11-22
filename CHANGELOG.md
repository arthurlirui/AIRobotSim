# 更新日志 (Changelog)

本项目的所有显著变更都记录在此文件中。

版本遵循 [语义化版本 (Semantic Versioning)](https://semver.org/lang/zh-CN/)。**1.0.0 之前**处于研究迭代期:`0.MINOR` 每递增一次代表一个里程碑模块合入,期间 API 可能调整;`PATCH` 用于修复。版本与功能的完整对照表见 [docs/functional-design.md §7](docs/functional-design.md)。

---

## [Unreleased] — v0.8.0 规划:Phase 1 城市地图底座

> 详见 [城市级总体设计 §8.2](docs/city-digital-twin-design.md) 路线图。

### 新增（环境）
- **CARLA 0.9.16 测试环境**（2026-11-22）:安装于 `/srv/mergerfs-disks/disk03/carla/`（主包 + 21 张地图 + conda 环境 `carla`），已通过地图加载 / 教程脚本 / 交通流 / 动态天气 / 三传感器截图全链路验证;安装记录、配置、已知问题与维护清单见 [docs/carla-environment.md](docs/carla-environment.md)

### 计划新增
- `citymap/`:OSM 加载(`osm_loader`)、建筑白模(`building_model`)、路网(`road_network`)、城市级 3DGS 分块 LoD(`gs_city`)、语义区域(`semantics`)、统一查询门面(`citymap_api.CityMap`)
- `sensors/lidar.py`:激光雷达物理模型(扫描几何 + 距离噪声 + 丢点 + 雨雾衰减)
- 前端 `app/` 城市模式:白模 / 路网 / LoD 渲染
- `tests/test_citymap.py`、`tests/test_sensors_lidar_imu_gps.py`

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

[Unreleased]: https://github.com/placeholder/AIRobotSim/compare/v0.7.0...HEAD
