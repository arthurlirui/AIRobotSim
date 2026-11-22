# 城市级智慧城市模拟器与数字孪生系统 — 总体设计 (CitySim / City Digital Twin)

> **愿景 (Vision)**:让每一座城市都拥有一个可计算、可推演、可交互的数字镜像——在这里,无人机在楼宇间穿行配送、人形机器人在街区间巡检服务、自动驾驶汽车在真实交通流中穿行,所有这些都可以在真实城市的三维重建场景中被**低成本、可重复、可观测**地研究、验证和迭代。
>
> **使命 (Mission)**:构建一个**城市级模拟器 + 城市级数字孪生系统**,以高保真三维重建(3DGS)为空间底座、以真实机器人模型为行为主体、以真实传感器物理模型为感知通道、以城市级算法(感知 / 规划 / 交通 / AI)为智能核心,为智慧未来城市提供从"单机行为"到"城市级群体智能"的全栈仿真与推演能力。
>
> 本文档在现有 AIRobotSim 平台(core / robots / sensors / comm / algorithms / simlab / rl / design / server / app)基础上,给出向城市级系统演进的总体设计、模块设计、与当前进度的差距分析和分阶段路线图。配套的开源工具调研见 [opensource-tools-survey.md](opensource-tools-survey.md)。

---

## 1. 愿景与使命

### 1.1 我们要解决什么问题

智慧未来城市的核心参与者正在从"人"扩展为"人 + 机器人 + 自动驾驶汽车"的混合群体:

- **无人机**承担低空物流、巡检、应急测绘;
- **人形 / 四足机器人**承担园区巡检、楼宇服务、灾害救援;
- **轮式机器人**承担末端配送、室内外转运;
- **自动驾驶汽车**承担出行与货运。

这些异构智能体在城市空间中的**感知、决策、移动、协同**,在物理世界中验证成本极高、风险大、不可重复。城市级模拟器与数字孪生的价值正在于此:

| 能力 | 说明 |
| --- | --- |
| **可重复** | 同一城市场景、同一交通流、同一初始条件,可无限次重放与消融实验 |
| **可观测** | 任意智能体的全部状态(位姿 / 感知原始数据 / 决策依据)可完整记录与回放 |
| **可改造** | 改一条车道、加一栋楼、换一种通信制式,推演对城市运行的级联影响 |
| **可规模** | 从 1 台机器人到数千台混合智能体,从 1 个街区到整座城市 |
| **可孪生** | 接入真实城市数据(交通 / 物联感知),在数字镜像中校准、预测、反向优化 |

### 1.2 系统定位:模拟器 + 数字孪生的双形态

系统具备两种运行形态,共享同一套仿真内核:

```
┌────────────────────────────────────────────────────────────────┐
│  形态 A:城市级模拟器 (City Simulator)                            │
│  离线 / 任意时间尺度。程序化或重建城市场景 + 合成交通流,            │
│  用于算法训练、压力测试、极端场景推演(暴雨 / 事故 / 断网)。        │
└────────────────────────────────────────────────────────────────┘
┌────────────────────────────────────────────────────────────────┐
│  形态 B:城市级数字孪生 (City Digital Twin)                       │
│  在线 / 实时时间尺度。接入真实城市数据(交通流量 / 物联网传感器 /    │
│  机器人遥测),孪生体与真实城市保持同步,支持实时监控、               │
│  短时预测、"What-if" 推演(先在孪生体试运行,再下发真实城市)。       │
└────────────────────────────────────────────────────────────────┘
```

### 1.3 设计原则

1. **解耦优先**——仿真内核、渲染前端、算法模块、数据接入完全解耦(延续现有 Python 内核 + Three.js 前端 + JSON/WS 协议的解耦架构);
2. **真实数据优先**——城市几何用真实重建(3DGS / 摄影测量)与真实地图(OSM / Lanelet2),机器人用真实 URDF,传感器用物理噪声模型,而非人造简化数据;
3. **渐进保真**——每类能力提供"统计级 → 几何级 → 物理级"分层实现(与 `comm/channel` 的 Layer 0/1/2 设计一致),可按算力与精度需求切换;
4. **开放式集成**——优先复用成熟开源工具(CARLA / SUMO / Cesium / Lanelet2 等,见调研文档),自研代码聚焦于**编排、耦合与数字孪生同步**这些开源工具没有覆盖的缝隙;
5. **一切可配置、可复现**——延续 `simlab` 的 Scenario/Benchmark 体系,城市级实验同样全量配置化、固定种子、产出报告。

---

## 2. 总体架构

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     L5  应用层:Web 控制台 (server/ + app/)                │
│   城市三维视图 · 智能体监控 · 交通态势 · 通信链路 · 算法指标 · 实验报告     │
│   Vue 3 + Three.js/CesiumJS  ←—  FastAPI (REST + WebSocket /ws/sim)      │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
┌────────────────────────────────────┴────────────────────────────────────┐
│                  L4  数字孪生编排层 (citylab/, 新增顶层包)                 │
│   TwinWorld      —— 城市级世界:多街区 tile 调度 + 全局时空一致时间轴      │
│   TwinSync       —— 真实数据接入与同步(交通流 / IoT / 机器人遥测)         │
│   TrafficCoupler —— 交通仿真引擎适配器(SUMO TraCI / 内置微观模型)          │
│   CityScenario   —— 城市级实验编排(继承 simlab.Scenario)                  │
│   CityKPI        —— 城市级指标(通行效率 / 任务完成率 / 通信覆盖率 / 能耗) │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
┌──────────┬───────────┬─────────────┴──────┬────────────────┬─────────────┐
│ L3 算法层 │ L3 地图层  │  L3 机器人层        │ L3 传感器层     │ L3 通信层    │
│ algorithms│ citymap/  │  robots/           │ sensors/       │ comm/       │
│ (现有+扩展)│ (新增)     │  (现有+扩展)        │ (现有+扩展)     │ (现有)       │
│ SLAM      │ 城市路网    │  无人机 UAV         │ RGB 相机       │ 信道模型     │
│ 导航      │ HD Map     │  人形 (G1/H1)      │ 激光雷达       │ 网络仿真     │
│ 集群      │ 3D Tiles   │  四足 (Go2 等)     │ 深度相机       │ 集群拓扑     │
│ 检测      │ 3DGS 城市   │  轮式机器人         │ IMU           │ 中继路由     │
│ 交通规划*  │ 建筑与地形  │  自动驾驶汽车*      │ GPS/GNSS*     │             │
│ 传感器规划*│ 语义标注    │                    │ (带*为新增)    │             │
│ CV 算法*  │            │                    │               │             │
│ CG 地图   │            │                    │               │             │
│ 处理*     │            │                    │               │             │
└──────┬────┴─────┬─────┴──────────┬─────────┴────────┬──────┴─────────────┘
       │         │                │                  │
┌──────┴─────────┴────────────────┴──────────────────┴─────────────────────┐
│ L2 仿真内核层  core/ (3DGS 环境 · 地形 · URDF · 数学) · simlab/ (World ·    │
│               Scenario · Benchmark · Registry · VectorizedSwarm)          │
├───────────────────────────────────────────────────────────────────────────┤
│ L1 学习与设计层  rl/ (导航 RL/IL) · design/ (元器件级构型设计)               │
├───────────────────────────────────────────────────────────────────────────┤
│ L0 空间数据层  3DGS 重建 (.ply) · OSM/Lanelet2 地图 · 高程 DEM · 3D Tiles   │
└───────────────────────────────────────────────────────────────────────────┘
```

关键演进点(相对现有架构):

1. **新增 `citymap/` 顶层包**——城市地图模块,现有 `core/gaussian_splat_env.py` 处理"一个 3DGS 场景",`citymap` 把尺度扩展到"一座城市"(分块、LOD、路网、语义);
2. **新增 `citylab/` 顶层包**——数字孪生编排,把 `simlab.World` 从"单场景单批次"扩展为"多街区 tile + 真实数据同步 + 交通耦合";
3. **`algorithms/` 扩展三个算法族**——交通规划 (traffic)、传感器规划 (sensor planning)、计算机视觉/图形学地图处理 (各自注册进现有 `simlab.registry`);
4. **`sensors/` 补齐 IMU / GPS / 激光雷达**三个物理模型,与现有相机族共用 `sensors/base.py` 的抽象;
5. **`robots/` 补齐自动驾驶汽车**,扩展 `robots/mobile_base.py` 的车辆运动学(自行车模型)。

---

## 3. 地图模块设计 (`citymap/`,新增)

城市地图模块是本项目相对现有平台最大的新增模块。设计目标:**一条从公开数据到可仿真城市的数据管线 + 一套支撑渲染、碰撞、规划、感知四类查询的统一地图服务**。

### 3.1 城市地图分层模型

```
┌───────────────────────────────────────────────────────────────┐
│ Layer 3  语义层 (Semantic)                                     │
│   车道级拓扑(Lanelet2)· 交通规则 · 区域语义(禁飞区/作业区)      │
├───────────────────────────────────────────────────────────────┤
│ Layer 2  矢量层 (Vector)                                       │
│   建筑轮廓 + 楼高(OSM)· 路网 · 兴趣点 · 行政边界                │
├───────────────────────────────────────────────────────────────┤
│ Layer 1  网格层 (Mesh / Tiles)                                 │
│   建筑白模与实景网格 · 3D Tiles(B3DM/I3SM)· LOD 调度           │
├───────────────────────────────────────────────────────────────┤
│ Layer 0  空间底座 (Foundation)                                 │
│   3DGS 城市重建(摄影测量)· DEM 高程 · 大地坐标(ECEF/UTM ↔ 本地) │
└───────────────────────────────────────────────────────────────┘
```

### 3.2 模块内部结构

```
citymap/
  osm_loader.py        OSM PBF/XML → 建筑轮廓 / 路网 / POI;坐标转换(WGS84 → 本地 ENU)
  road_network.py      路网图(节点-边)、车道级扩展、可通行性分类(车行/人行/飞行)
  lanelet_adapter.py   Lanelet2 .osm 地图解析 → 统一车道拓扑(供交通规划与自动驾驶用)
  opendrive_adapter.py OpenDRIVE .xodr 解析(与 CARLA 场景地图互通)
  building_model.py    OSM 建筑轮廓 + 楼高 → 挤出白模网格(含 bbox 树用于碰撞/遮挡)
  elevation.py         DEM 高程接入(Rasterio/GDAL)与 3DGS 地形融合
  gs_city.py           城市级 3DGS:分块(block)组织 + LoD 分级 + 空间索引
                      (接口对齐 core/gaussian_splat_env.GaussianSplatEnv,
                       单块可直接复用现有 ray_cast / height / collision 查询)
  tiler.py             城市瓦片划分(tile grid)与按需加载;输出 3D Tiles 供前端流式渲染
  semantics.py         区域语义标注:禁飞区 / 限高 / 作业区 / 通信弱覆盖区
  citymap_api.py       统一查询门面:
                       query_road(pos) · query_height(x,y) · ray_cast(...) ·
                       nearest_drivable_lane(pos) · zone_of(pos)
```

### 3.3 与现有代码的关系

- `citymap/gs_city.py` 是 `core/gaussian_splat_env.py` 的**城市级多块版本**:单块(block ≈ 200m × 200m)内部完全复用现有高斯椭球几何查询(高度 / 碰撞 / 法向 / ray_cast);`gs_city` 只做块索引、LoD 调度与跨块查询合并;
- `comm/channel/geometric_los.py` 现在直接调用 `GaussianSplatEnv.ray_cast` 做几何遮挡——城市级后透明地把调用路由到 `citymap.citymap_api.ray_cast`,上层通信模型零改动;
- 前端 `app/src/components/SimViewport.vue` 增加城市模式:近处块用 3DGS/高模,远处块用建筑白模或 3D Tiles LoD,实现"一镜到底"从城市全景推近到街区细节。

### 3.4 城市数据管线

```
OpenStreetMap 提取 (osmium) ──┐
DEM 高程 (公开 DEM / 摄影测量) ─┼→ osm_loader → building_model → 建筑白模 + 路网
真实影像 / 无人机航拍 ─────────┘        │
        │ (3DGS 重建, nerfstudio/gsplat 等外部工具链)
        ▼
  城市级 3DGS (.ply 分块) ──→ gs_city(LoD) ──→ 空间查询 + 前端渲染
        │
Lanelet2 / OpenDRIVE 矢量地图 ──→ lanelet_adapter / opendrive_adapter
```

无真实重建数据的街区自动降级为"白模 + 程序化外观",保证管线端到端可跑通(延续现有 3DGS 环境的合成兜底策略)。

---

## 4. 传感器模块设计 (`sensors/` 扩展)

现有相机族(RGB 单目 / 双目深度 / iToF / 热成像 / 近红外)已共用 `sensors/base.py` 的 `CameraIntrinsics / CameraExtrinsics / CameraModel` 抽象。扩展遵循同一模式:**每类传感器 = 几何投影模型 + 物理噪声模型 + 环境耦合项**。

### 4.1 新增传感器

| 传感器 | 模块 | 几何模型 | 噪声 / 物理模型 | 环境耦合 |
| --- | --- | --- | --- | --- |
| **激光雷达** | `sensors/lidar.py` | 旋转扫描 / 固态面阵,垂直×水平角度分辨率 | 距离高斯噪声 ∝ 距离、dropout(近距吸光 / 远距失回波)、雨雾衰减 | 射线与 3DGS / 建筑网格求交(复用 `ray_cast`);输出点云 + 强度 + per-return |
| **IMU** | `sensors/imu.py` | 三轴加速度计 + 三轴陀螺仪,固定频率 (100–1000 Hz) | Bias 随机游走(Allen 参数)、角度随机游走、加性白噪声、温度漂移 | 与机器人真实运动 (`robot.step` 的速度/角速度)耦合;支持 VIO 前端仿真 |
| **GPS/GNSS** | `sensors/gps.py` | ENU/ECEF 定位解算 → 本地坐标 | 大气延迟、多径(建筑遮挡时误差放大)、遮挡丢星、RTK 差分模式 | 与 `citymap` 建筑遮挡耦合:楼宇峡谷中 HDOP 恶化、定位漂移增大 |

### 4.2 传感器套件 (Sensor Rig) 与传感器规划

- `sensors/rig.py`(新增):把多类传感器挂载到同一机体,统一时间戳与外参标定,输出同步的传感器数据帧包——这是传感器规划算法 (§5.4) 与 VIO/SLAM 类算法的输入;
- 城市级扩展:传感器模型的环境耦合项统一通过 `citymap.citymap_api` 查询,保证"感知到的城市"与"物理仿真的城市"是同一份几何。

---

## 5. 算法模块设计 (`algorithms/` 扩展)

现有四族算法(SLAM / 导航 / 集群 / 检测)统一走 `AlgorithmBase` 的 `setup → step → teardown → metrics` 生命周期并注册进 `simlab.registry`。新增三族遵循同样的契约:

### 5.1 交通规划 (Traffic Planning, `algorithms/traffic.py`)

| 子问题 | 参考实现(首批) | 说明 |
| --- | --- | --- |
| 车辆路由 | `DijkstraRouter` / `AStarRouter` | 在 `citymap.road_network` 车道图上做全局路由 |
| 信号配时 | `FixedCycleSignal` / `AdaptiveSignal` | 固定配时基线 + 感知排队长度的自适应配时(强化学习入口) |
| 交通流分配 | `StaticAssignment` | OD 矩阵 → 路径流量分配 |
| 无人机空域调度 | `CorridorAllocator` | 低空走廊分配与冲突消解(与禁飞区语义、通信覆盖耦合) |
| 混合协同 | `V2XCoordinator` | 车队编组、路口通行次序协商(与 `comm/` 网络仿真耦合) |

交通规划算法与**交通流仿真**(§7.2)是解耦的:前者产生控制(配时 / 路由 / 次序),后者演化状态(车流 / 排队)——这使同一套规划算法既能驱动内置交通模型,也能通过 `citylab.TrafficCoupler` 驱动 SUMO。

### 5.2 传感器规划 (Sensor Planning, `algorithms/sensor_planning.py`)

| 子问题 | 参考实现(首批) | 说明 |
| --- | --- | --- |
| 主动视角选择 | `NextBestViewPlanner` | 基于 occupancy 不确定度的 NBV,指导无人机重建扫描 |
| 巡检覆盖规划 | `CoveragePlanner` | 建筑立面 / 街区覆盖路径规划(CCPP) |
| 多机传感协同 | `CooperativeSensingSwarm` | 多机分工覆盖与观测交接(继承 `SwarmControlBase`) |
| 传感器调度 | `GreedySensorScheduler` | 有限感知算力下的"看哪里"贪心调度 |

### 5.3 计算机视觉算法 (`algorithms/vision.py`)

延续"轻量参考实现 + 外部高保真后端可插拔"的策略:

- `algorithms/vision.py`:2D 检测基线(几何/聚类级)、语义分割占位(与检测基类共享 `DetectionBase` 契约)、视觉里程计基线(与 IMU 模型联合仿真 VIO);
- 外部生态(MMDetection3D / OpenPCDet / SAM 等)通过 `AlgorithmBase` 适配器接入,不进入核心依赖。

### 5.4 计算机图形学:高清地图处理算法 (`algorithms/map_processing.py` + `citymap`)

这是"AI for Smart City"在图形学侧的落点,处理**从重建数据到可用地图**的整条 CG 管线:

| 子问题 | 首批实现 | 说明 |
| --- | --- | --- |
| 3DGS 场景分割 | `GaussianSegmenter` | 按语义(地面 / 建筑 / 植被 / 动态物体)聚类分割高斯基元,支持场景编辑与动态剔除 |
| 网格提取 | `GaussianMeshExtractor` | 3DGS → TSDF/泊松重建 → 可碰撞网格,补足高斯查询在薄结构与悬挑结构的精度 |
| LoD 生成 | `GaussianLodBuilder` | 城市块多级细节压缩(对齐 CityGaussian 思路:全局先验 + 分治训练 + LoD) |
| 动态层剥离 | `DynamicFilter` | 从重建中剔除车辆/行人等动态残影,得到静态城市底座 |
| 地图要素检测 | `RoadMarkingExtractor` | 从 3DGS 强度/颜色提取车道线、停止线等要素,半自动生成 Lanelet2 矢量地图 |

### 5.5 算法注册表全景(目标态)

```
simlab.registry
├── slam        OccupancyGridSLAM · PoseGraphSLAM                    (已有)
├── navigation  PotentialFieldNav · AStarDwaNav                      (已有)
├── swarm       BoidsSwarm · LeaderFollowerSwarm · ConsensusSwarm    (已有)
├── detection   EuclideanClusterDetector · RayEnvelopeDetector      (已有)
├── traffic     DijkstraRouter · AdaptiveSignal · CorridorAllocator · V2XCoordinator      (新增)
├── sensorplan  NextBestViewPlanner · CoveragePlanner · CooperativeSensingSwarm          (新增)
├── vision      DetectionBaseline · VisualOdometry                                    (新增)
└── mapproc     GaussianSegmenter · GaussianMeshExtractor · GaussianLodBuilder · DynamicFilter (新增)
```

---

## 6. 机器人模块设计 (`robots/` 扩展)

现有形态:双足 (G1)、四足 (Go2/A1/B1/…)、六足 (Hexplorer)、轮式 (`mobile_base.WheeledRobot`)、无人机 (`mobile_base.UAV`)。新增**自动驾驶汽车**与**城市级挂载协议**:

### 6.1 自动驾驶汽车 (`robots/vehicle.py`)

- **运动学**:自行车模型(轴距 / 转向角约束),继承 `MobileRobot`;动力学升级(轮胎侧偏、载荷转移)作为可选高保真档位;
- **驾驶行为栈**:在 `AlgorithmBase` 之上定义 `DrivingStack`(感知 → 预测 → 规划 → 控制),首批参考实现:A* 车道级路由 + Frenet 采样局部规划 + 纯跟踪控制(Pure Pursuit);
- **地图接口**:规划与行为决策直接消费 `citymap.lanelet_adapter` 输出的车道拓扑;
- **仿真互操作**:车辆动力学状态 (pose / velocity / 驾驶指令) 提供 CARLA OpenDRIVE 语义映射,便于后续把成熟的 CARLA 车辆资产与行为模型引入。

### 6.2 城市级机器人形态矩阵(目标态)

| 形态 | 现状 | 城市级扩展 |
| --- | --- | --- |
| 无人机 UAV | ✅ `mobile_base.UAV` | 空域语义(禁飞区 / 限高 / 走廊)约束、能耗模型(电池衰减与返航规划) |
| 人形机器人 | ✅ `biped.py`(G1)+ URDF H1 | 贴地高度查询走 `citymap` 城市人行道;上肢操作扩展留接口 |
| 四足机器人 | ✅ `quadruped.py` + URDF 库 | 台阶 / 坡道 / 障碍复杂度按城市语义区域配置 |
| 轮式机器人 | ✅ `mobile_base.WheeledRobot` | 人行道/室内外切换的通行性规则 |
| 自动驾驶汽车 | ➕ 新增 `vehicle.py` | 见 §6.1 |

---

## 7. 数字孪生编排层设计 (`citylab/`,新增)

### 7.1 TwinWorld:城市级世界

- **空间分块**:世界 = tile 集合(对齐 `citymap.tiler`),每步只 tick"活跃 tile"(有智能体 / 有观察者的块)及其邻接块;
- **时间轴**:全局仿真时钟 + 三种推进模式——`faster-than-real-time`(模拟器形态,批量推演)、`real-time`(孪生形态,与墙钟对齐)、`step`(调试);
- **大规模群体**:复用 `simlab.world.VectorizedSwarm` 的向量化步进,目标单机数百到数千智能体(交通参与者单独走 §7.2 的轻量通道,不进机器人动力学通道)。

### 7.2 TrafficCoupler:交通流仿真适配器

交通流是城市级数字孪生中**数量最大**的动态实体(万辆级),必须与机器人(百台级)分通道仿真:

```
┌────────────────────────────────────────────────────────┐
│ TrafficCoupler (适配器模式, 对齐 comm/channel 的分层设计) │
│                                                        │
│ Layer 0  BuiltinFlow     内置微观跟驰模型(Krauss 简化版) │
│          —— 零外部依赖,测试与小规模城市用                 │
│ Layer 1  SumoCoupler     SUMO TraCI 适配               │
│          —— 路网/需求从 citymap 导出 netconvert 格式;    │
│             交通灯/路由由 algorithms.traffic 控制        │
│ Layer 2  CarlaCoupler    CARLA 协同仿真适配(远期)       │
│          —— 自动驾驶汽车高保真感知/动力学走 CARLA,        │
│             其余智能体与城市底座走本平台                  │
└────────────────────────────────────────────────────────┘
```

交通实体在本平台中以"轻量代理 (traffic agent)"存在:不跑动力学,只随交通引擎演化位姿,但**可被感知**(进入激光雷达 / 相机 / 检测算法的视野)且**可感知机器人**(避让、减速)——这是"机器人 × 城市交通"耦合实验的关键。

### 7.3 TwinSync:真实数据接入(孪生形态)

| 数据源 | 接入方式 | 用途 |
| --- | --- | --- |
| 交通检测器 / 浮动车数据 | REST / 消息队列 → `TwinSync.update_traffic_state` | 校准 OD 需求、实时路况注入 |
| 物联网传感器(环境 / 能耗) | MQTT → 时序缓存 | 环境参数(光照 / 温度)影响传感器与机器人能耗 |
| 真实机器人 / 车队遥测 | WebSocket 上行 | 数字镜像对照、算法 A/B 验证 |
| 推演结果下发 | 配置 / 配时方案导出 | "先孪生推演、后真实下发"的闭环 |

设计约束:`TwinSync` 只做**状态注入与校准**,不直接驱动物理仿真步进——真实数据与仿真状态之间永远显式可辨,保证实验可复现(孪生形态的运行也产出 Scenario 报告)。

### 7.4 CityKPI:城市级指标

在 `simlab.metrics` 之上增加城市级聚合:

- **交通**:平均通行时间、路口排队长度分布、信号配时公平性;
- **任务**:机器人任务完成率 / 完成时间(配送 / 巡检);
- **通信**:链路可用率、端到端时延分布(复用 `comm/network` 指标);
- **感知**:建图覆盖率、定位精度(RMSE)、检测召回/虚警;
- **能耗**:全城智能体能耗与碳排放当量。

---

## 8. 与当前进度的差距分析与路线图

### 8.1 现状 → 目标映射

| 能力域 | 现状(已完成) | 缺口(本设计补齐) |
| --- | --- | --- |
| 空间底座 | 单场景 3DGS 几何查询 + 9 种程序化地形 | 城市级分块 / LoD / OSM 建筑白模 / DEM / 车道级地图 (`citymap/`) |
| 传感器 | RGB / 双目 / iToF / 热成像 / 近红外 5 类相机 | 激光雷达 / IMU / GPS / 传感器套件与同步 (`sensors/`) |
| 机器人 | 双足 / 四足 / 六足 / 轮式 / 无人机 + URDF 库 | 自动驾驶汽车 + 空域/通行性语义 (`robots/vehicle.py`) |
| 算法 | SLAM / 导航 / 集群 / 检测 四族 + Registry/Benchmark | 交通规划 / 传感器规划 / CV / CG 地图处理 四族 (`algorithms/`) |
| 通信 | Layer 0/1/2 信道 + 集群网络 + 4 类场景 | 无重大缺口;城市几何遮挡路由到 `citymap` 即可 |
| 编排 | `simlab` World/Scenario/Benchmark + 向量化集群 | 城市级 TwinWorld / 交通耦合 / 真实数据同步 / CityKPI (`citylab/`) |
| 前端 | Vue3 + Three.js 实时仿真控制台 | 城市尺度流式渲染(LoD / 3D Tiles)、城市态势大屏 |
| 学习 | 导航 RL/IL (REINFORCE + DAgger) | 交通信号 RL、城市级多智能体课程(远期) |

### 8.2 分阶段路线图

**Phase 1 — 城市地图底座(优先级最高,一切城市级能力的依赖)**
`citymap/`:OSM 管线 + 建筑白模 + 路网 + 单城 3DGS 分块 LoD;`sensors/lidar.py`;前端城市模式 LoD 渲染。
验收:给定任一城市的 OSM 提取,生成可通行 / 可碰撞 / 可渲染的城市场景,机器人与通信模块零改动接入。

**Phase 2 — 行驶智能体与交通**
`robots/vehicle.py` + `algorithms/traffic.py` + `citylab.TrafficCoupler` Layer 0/1(内置 + SUMO);`sensors/imu.py` + `sensors/gps.py`;驾驶栈参考实现。
验收:自动驾驶汽车在车道级地图上路由行驶,与交通流相互感知避让,交通规划算法可换装对比。

**Phase 3 — 数字孪生形态**
`citylab/` 其余部分:TwinWorld tile 调度、TwinSync 真实数据接入、CityKPI;`algorithms/sensor_planning.py` 与 `algorithms/vision.py`。
验收:孪生形态实时运行,注入真实路况后 KPI 曲线收敛,产出城市级实验报告。

**Phase 4 — 智能与生态深化**
`algorithms/map_processing.py`(3DGS 分割 / 网格提取 / 动态剥离 / 要素提取);CARLA Layer 2 耦合(高保真自动驾驶感知);城市级多智能体 RL 课程。
验收:从一段真实航拍重建自动产出含车道要素的静态城市底座;CARLA 车辆在本平台城市底座中无缝行驶。

### 8.3 风险与对策

| 风险 | 对策 |
| --- | --- |
| 城市级 3DGS 重建数据获取与算力成本 | 白模兜底(Phase 1 不依赖重建数据);LoD 分块把常驻显存压到活跃块;调研文档中的分治训练工具(CityGaussian / BlitzGS / LoBE-GS)作为重建管线备选 |
| SUMO / CARLA 等外部引擎的集成维护成本 | 适配器模式 + 分层降级(Layer 0 内置实现永远可用),外部引擎全部是可选依赖 |
| 万级交通实体的实时性 | 交通与机器人分通道;交通代理不进动力学步进;活跃 tile 调度 |
| 多源坐标系统一(ECEF / UTM / ENU / Lanelet2) | `citymap.osm_loader` 统一负责坐标转换,全平台内部只用本地 ENU,边界处唯一转换 |

---

## 9. 文档地图

| 文档 | 内容 |
| --- | --- |
| [README](../README.md) | 平台总览与 Quick Start |
| [functional-design.md](functional-design.md) | **功能设计(API 级)**:各模块类/方法签名、obs/action 契约、验收断言、版本对照表 |
| [CHANGELOG](../CHANGELOG.md) | 版本信息与变更日志(0.1.0 仿真内核 → 0.7.0 城市级蓝图) |
| [opensource-tools-survey.md](opensource-tools-survey.md) | 开源工具调研(2026-11):仿真 / 交通 / 地理空间 / 重建 / 机器人 / 感知算法 / 视觉化 |
| [env-robot-module-design.md](env-robot-module-design.md) | 3DGS 环境 / 地形 / URDF 机器人模块设计 |
| [comm-module-design.md](comm-module-design.md) | 通信模块(信道 / 网络 / 场景)设计 |
| [sensors-rl-rt-design.md](sensors-rl-rt-design.md) | 相机传感器族与 RL/RT 设计 |
| [algorithm-platform-design.md](algorithm-platform-design.md) | 算法平台(SLAM/导航/集群/检测 + simlab)设计 |
| [design-module-design.md](design-module-design.md) | 元器件级构型设计模块 |
| [web-console-design.md](web-console-design.md) | 统一仿真控制台设计 |
