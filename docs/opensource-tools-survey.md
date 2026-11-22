# 开源工具调研 — 城市级模拟器与数字孪生集成选型

> 调研时间:**2026-11**。配套总体设计见 [city-digital-twin-design.md](city-digital-twin-design.md)。
>
> 选型原则:与总体设计的五条原则一致——优先复用成熟开源工具,自研代码聚焦**编排、耦合与孪生同步**;所有外部引擎走适配器模式且为**可选依赖**,每个能力域都有零依赖的内置降级实现。

---

## 0. 选型速览

| 能力域 | 首选 | 备选 | 集成方式 |
| --- | --- | --- | --- |
| 城市地图数据 | OpenStreetMap 生态 (osmium / netconvert) | Overture Maps | 数据管线(Phase 1) |
| 车道级 HD Map | Lanelet2 | OpenDRIVE (ASAM) | `citymap` 适配器 |
| 交通微观仿真 | Eclipse SUMO 1.28 | MATSim(宏观/中观) | `citylab.TrafficCoupler` Layer 1 |
| 自动驾驶高保真仿真 | CARLA 1.0 | AWSIM | `citylab.TrafficCoupler` Layer 2(远期) |
| 城市三维渲染/流式 | CesiumJS + 3D Tiles | deck.gl / Three.js(现有) | 前端城市模式 |
| 城市级 3DGS 重建 | nerfstudio + gsplat | CityGaussian / BlitzGS / LoBE-GS | 离线数据管线 |
| 机器人仿真(足式) | 现有自研内核 + Isaac Lab(可选高保真) | Gazebo / MuJoCo | 参考实现对照 |
| 无人机飞控 | PX4 SITL | ArduPilot SITL | 远期,适配器 |
| 3D 感知算法 | MMDetection3D / OpenPCDet | — | `AlgorithmBase` 适配器 |
| 地理空间基础 | GDAL / PROJ / PostGIS | GeoServer | `citymap` 底层库 |
| 数字孪生数据接入 | Eclipse Mosquitto (MQTT) + 时序库 | NATS | `citylab.TwinSync` |

---

## 1. 城市地图与地理空间数据

### 1.1 OpenStreetMap 生态 — 城市矢量底图(首选)

- **是什么**:全球开放的地图数据库(建筑轮廓 + 楼高、路网、POI、行政边界),是城市级白模的免费数据源。
- **关键工具**:
  - [osmium](https://osmcode.org/):高性能 OSM PBF 提取/过滤工具,`citymap/osm_loader` 的上游;
  - [SUMO netconvert](https://sumo.dlr.de/docs/Networks/Import.html#openstreetmap):OSM 路网 → 微观交通路网(同时是 SUMO 集成的桥梁);
  - [osm2world](https://osm2world.org/):OSM → 三维白模(参考其挤出规则,`citymap/building_model` 自行实现轻量版以控制依赖);
  - [pg2b3dm / 3D_BSD](https://github.com/Geodan/pg2b3dm):PostGIS 建筑底面 → 3D Tiles(B3DM)瓦片。
- **评估**:✅ 免费、覆盖全球、生态最成熟;⚠️ 楼高缺失区域需 DEM/影像补齐;车道细节不足,需配合 Lanelet2。
- **选型结论**:**Phase 1 必选**,作为 `citymap/` 的主数据源。

### 1.2 Lanelet2 — 车道级 HD Map(首选)

- **是什么**:FZI 开发的开源 HD 地图框架,基于 OSM XML 扩展,三层结构(物理层 / 关系层 / 拓扑层),Autoware 的原生地图格式([项目页](https://github.com/fzi-forschungszentrum-informatik/Lanelet2))。
- **适配点**:车道边界、停止线、信号灯、通行规则等语义齐全;`citymap/lanelet_adapter` 解析其 .osm 格式,输出统一车道拓扑供 `algorithms/traffic` 与 `robots/vehicle` 消费。
- **评估**:✅ 自动驾驶开源事实标准、与 OSM 同构、C++/Python 可读;⚠️ 国内城市公开 Lanelet2 地图稀少,需要"OSM 路网 → Lanelet2"半自动生成(调研文档 §1.4 的地图要素检测正是补这条链路)。
- **选型结论**:**Phase 2 必选**。

### 1.3 OpenDRIVE (ASAM) — 仿真路网互操作格式

- **是什么**:ASAM 标准的参数化路网格式(`.xodr`),CARLA / esmini / VTD 等仿真器的通用地图格式。
- **适配点**:`citymap/opendrive_adapter` 负责与 CARLA 场景地图互导,是 Phase 4 CARLA 耦合的前置件。

### 1.4 Overture Maps — 备选数据源

- Meta/Microsoft/Amazon 等共建的开放地图数据基座,建筑与道路数据质量高于 OSM 的部分区域。许可宽松,可作为 OSM 楼高缺失区域的补充。暂列为备选,Phase 1 不引入新依赖。

### 1.5 地理空间基础库

| 库 | 用途 |
| --- | --- |
| [GDAL](https://gdal.org/) / [rasterio](https://rasterio.readthedocs.io/) | DEM 高程栅格读写(`citymap/elevation`) |
| [PROJ](https://proj.org/) / [pyproj](https://pyproj4.github.io/) | WGS84 ↔ ECEF ↔ UTM ↔ 本地 ENU 转换(全平台坐标转换唯一出口) |
| [PostGIS](https://postgis.net/) | 城市矢量数据入库与空间索引(大规模城市 / 孪生形态时引入,Phase 1 用文件 + 内存索引) |

---

## 2. 交通仿真

### 2.1 Eclipse SUMO 1.28 — 微观交通仿真(首选)

- **现状**:2026-10-08 发布 [1.28.0](https://sumo.dlr.de/docs/Downloads.php)。DLR 维护 20 余年,微观多模式(汽车/公交/骑行/行人),TraCI 实时控制接口,原生支持 OSM 路网导入、信号配时、V2X 通信建模。
- **适配点**(对应设计 §7.2 Layer 1):
  - 路网:`citymap` → netconvert 格式导出,或 OSM 直接双管线;
  - 控制:`algorithms/traffic` 的信号配时 / 路由算法通过 TraCI 写回 SUMO;
  - 耦合:SUMO 车辆位姿每步同步为本平台"交通代理",进入机器人感知视野。
- **评估**:✅ 交通领域事实标准、活跃维护、Python TraCI 成熟、可跑万级车辆;⚠️ 无真实传感器渲染(感知耦合需要我们做几何代理,这正是 TrafficCoupler 的价值)。
- **选型结论**:**Phase 2 必选**;内置 Layer 0 跟驰模型保证零依赖可用。

### 2.2 MATSim — 备选(出行需求层)

基于智能体的中观出行需求仿真(日活动链 / OD 矩阵 / 路径选择),适合"城市级 What-if 政策推演"。与 SUMO 定位互补(SUMO 管微观运行,MATSim 管需求演化)。暂不引入,列为 Phase 3+ 备选。

---

## 3. 自动驾驶仿真

### 3.1 CARLA 1.0 — 高保真自动驾驶仿真(远期 Layer 2)

- **现状**:**2026-11-17 发布 1.0**([发布公告](https://carla.org/2026/11/17/release-1.0/))——项目史上最重要版本:
  - Unreal Engine 5.8,NVIDIA NuRec / Cosmos / DLSS 4.5,光追镜头与标定相机模型,传感器仿真达到新水位;
  - 原生 ROS 2 接口(无桥);
  - **TIER IV 贡献了原生 Autoware 支持**(2026-11-18 公告):传感器数据 / 控制指令 / 车辆状态直接交换,无需 Python 桥;
  - "Agentic CARLA":内置 64 个 vetted procedures 的 agent skill 库与 MCP server,可由 AI agent 直接操作仿真器。
- **适配点**(设计 §7.2 Layer 2):自动驾驶汽车的高保真感知(相机/激光渲染)与动力学交给 CARLA;城市底座、其余机器人形态、通信与孪生编排留在本平台,通过适配器交换车辆状态与交通流。
- **评估**:✅ 自动驾驶仿真事实标准、传感器保真度高、地图走 OpenDRIVE;⚠️ 重(Unreal 资产)、与 3DGS 城市底座的双向融合仍需工程量;社区 2026 年也在探索 NuRec 把"真实驾驶录制"变成场景的路线,与我们"真实重建底座"的思路同向。
- **选型结论**:**Phase 4**,作为可选高保真后端;不作为基础依赖。

### 3.2 AWSIM — 备选

TIER IV 的 Unity + ROS 2 自动驾驶仿真器,Autoware 原生,轻量于 CARLA。若 Phase 4 主要目标是与 Autoware 而非 CARLA 生态对接,可替换首选。暂备选。

### 3.3 AirSim / Colosseum — 不推荐

微软 AirSim 已于 2023 年归档停止维护;社区 fork Colosseum 维护活跃度有限。新项目不建议基于它构建。仅作历史参考。

---

## 4. 城市三维渲染与流式可视化

### 4.1 CesiumJS + 3D Tiles — 城市尺度 Web 渲染(首选)

- **现状**:3D Tiles 已是 OGC 社区标准,Web 三维 GIS 事实标准;CesiumJS 2026-09 发布 [Vector Tiles 技术预览](https://cesium.com/blog/2026/09/02/vector-tiles-technology-preview-cesium-and-3d-tiles/)(迈向 3D Tiles 2.0),支持 TB 级矢量数据瓦片化 + LOD 流式 + 地形贴合。**东京都数字孪生 3D Viewer** 即基于 Cesium 构建,柏林 Virtual City Systems 亦以 CesiumJS + 开源 VC Map 构建城市孪生平台([案例](https://cesium.com/blog/2025/12/02/vcs-advocates-open-source-for-urban-digital-twins/))。
- **适配点**:前端城市模式(设计 §3.3)——远处街区走 3D Tiles LoD 流式,近处切换 Three.js + 3DGS 高保真块;"一镜到底"从城市全景推近到街区细节。
- **评估**:✅ 城市尺度流式加载成熟方案、海量城市孪生先例;⚠️ CesiumJS 与现有 Vue3 + Three.js 视口需要做双引擎协同(容器级切换 + 相机状态同步),是 Phase 1 前端的主要工程点;Cesium ion 云服务为可选项,自托管 3D Tiles 完全可行。
- **选型结论**:**Phase 1 引入**(`app/` 增加 Cesium 城市视图,与现有 SimViewport 并存)。

### 4.2 deck.gl / 3D-TilesRenderer.js — 备选

deck.gl 的 Tile3DLayer 或 Three.js 生态的 3D-TilesRenderer.js 可在不引入 CesiumJS 的情况下在现有 Three.js 场景内直接加载 3D Tiles——改动更小但调度能力弱于 Cesium。作为轻量备选,Phase 1 可先以此验证瓦片管线。

---

## 5. 城市级三维重建(3DGS)

平台已有单场景 3DGS 能力(`core/gaussian_splat_env.py` + Splatshop 编辑器子模块),城市级需要**分治训练 + LoD**:

| 工具/方法 | 现状 | 定位 |
| --- | --- | --- |
| [nerfstudio](https://docs.nerf.studio/) + [gsplat](https://docs.gsplat.studio/) | 活跃维护,3DGS 训练/渲染主力工具链 | **重建管线首选**:航拍影像 → 3DGS 训练 |
| [CityGaussian (CityGS)](https://openreview.net/forum?id=MZaMBYKIOA)(ECCV 2024) | 分治训练 + 全局先验 + LoD 压缩,城市级实时渲染代表作 | **`citymap/gs_city.py` LoD 设计的参考基准**;代码开源可借鉴 |
| [BlitzGS](https://arxiv.org/html/2605.13794)(2026) | 多 GPU 分布式城市级 3DGS,大幅降低训练开销 | 大城市重建备选管线 |
| [LoBE-GS](https://arxiv.org/html/2510.01767)(2026) | 负载均衡的大场景 3DGS | 备选 |
| [WildCity](https://arxiv.org/html/2607.06838)(2026) | 真实城市级测试床:重建 + 闭环仿真 + 空间智能 | **方法论对齐**:其"城市数字孪生闭环仿真"评估协议可直接借鉴到 CityKPI 设计 |
| NVIDIA 3DGS 大规模重建课程(SIGGRAPH Courses '26) | 工业界路线图 | 跟踪 |

**选型结论**:重建管线(离线,非平台运行时依赖)首选 nerfstudio + gsplat;`gs_city` 的分块 / LoD / 压缩策略参考 CityGaussian,论文级工程(BlitzGS 等)作为扩大城市规模时的替换件。

---

## 6. 机器人仿真与学习生态

| 工具 | 现状 | 与本平台的关系 |
| --- | --- | --- |
| **现有自研内核**(core/robots/control/interaction) | 已支持足式步态 + 地形适应 + 3DGS 碰撞 | 主通道:轻量、可复现、与 3DGS 底座原生耦合 |
| [Isaac Lab](https://github.com/isaac-sim/IsaacLab)(NVIDIA) | GPU 并行足式 RL 事实标准(源码开放,依赖闭源 Isaac Sim) | **对照与迁移目标**:足式 RL 策略在 Isaac Lab 训练、在本平台 3DGS 城市底座做 sim-to-sim 验证(合理的分工边界) |
| [Gazebo](https://gazebosim.org) / [MuJoCo](https://mujoco.org) | 成熟通用机器人仿真 | 备选物理内核;不引入,避免与自研内核双轨维护 |
| [PX4 SITL](https://px4.io) / ArduPilot SITL | 无人机飞控软件在环 | 远期:无人机群体走真实飞控逻辑时接入(适配器) |
| [rosbridge / rclpy] | ROS 2 互操作 | 需要与 ROS 生态(Autoware 等)互通时引入;核心链路保持零 ROS 依赖 |
| [Nav2](https://navigation.ros.org) | ROS 2 导航栈 | `algorithms/navigation` 的对照实现,非依赖 |

---

## 7. 感知与 AI 算法生态

| 工具 | 用途 | 集成方式 |
| --- | --- | --- |
| [MMDetection3D](https://mmdetection3d.readthedocs.io/) / [OpenPCDet](https://github.com/open-mmlab/OpenPCDet) | 激光雷达 3D 检测(点云 → 3D bbox) | `AlgorithmBase` 适配器:`algorithms/vision.py` 输出统一检测契约,训练/推理在外部工具 |
| [Segment Anything (SAM)](https://segment-anything.com/) 系 | 图像分割 | 重建数据语义标注管线(`algorithms/map_processing.GaussianSegmenter` 的上游标注工具) |
| [Open3D](https://www.open3d.org/) | 点云处理 / TSDF 重建 | `GaussianMeshExtractor` 的网格提取后端(可选依赖,内置泊松实现兜底) |
| [PyTorch / 自研 numpy 策略] | RL/IL 训练 | 现有 `rl/` 保持 numpy 轻量实现;城市级多智能体 RL(Phase 4)引入 TorchRL / PettingZoo 风格接口作为可选 |

---

## 8. 数字孪生数据层

| 工具 | 用途 | 备注 |
| --- | --- | --- |
| [Eclipse Mosquitto](https://mosquitto.org/) | MQTT broker,接入 IoT 环境传感器 | `TwinSync` 的默认接入协议(Phase 3) |
| [TimescaleDB](https://www.timescale.com/) / [QuestDB](https://questdb.io/) | 遥测时序存储与回放 | 孪生形态的 KPI 曲线与回放数据源 |
| [NATS](https://nats.io/) | 高吞吐消息总线 | 大规模孪生的备选消息层 |
| 现有 FastAPI + WebSocket(`server/`) | 前端实时流 | 已实现,城市级只需扩帧协议(交通代理 / KPI) |

---

## 9. 集成架构总览

```
                 ┌────────── 离线数据管线(非运行时依赖)──────────┐
                 │ OSM (osmium) ─┐                               │
                 │ DEM (GDAL)  ──┤→ citymap/ 瓦片与白模          │
                 │ 航拍影像 → nerfstudio/gsplat → 城市 3DGS 分块  │
                 │ Lanelet2 / OpenDRIVE 矢量地图                 │
                 └──────────────────┬───────────────────────────┘
                                    ▼
┌─────────────────── 运行时(本平台内核)──────────────────────────┐
│ simlab.World + citylab.TwinWorld                               │
│   ├─ 机器人通道(自研内核, URDF 足式/轮式/UAV/车辆)              │
│   ├─ 交通通道:TrafficCoupler                                    │
│   │     Layer 0 内置跟驰 ── Layer 1 SUMO TraCI ── Layer 2 CARLA │
│   ├─ 传感器通道:sensors/(相机族+LiDAR+IMU+GPS) ← citymap 几何   │
│   ├─ 通信通道:comm/(已有) ← citymap 遮挡                        │
│   └─ 算法通道:algorithms/(8 族, registry 注册)                  │
└──────────────┬─────────────────────────┬──────────────────────┘
               ▼                         ▼
   前端:Vue3 + Three.js 视口     孪生数据:Mosquitto/时序库
        + CesiumJS 城市视图       (TwinSync)
```

## 10. 决策记录(ADR 摘要)

| # | 决策 | 理由 |
| --- | --- | --- |
| 1 | 城市矢量底图选 OSM 而非 Overture | 生态成熟、工具链齐全、与 SUMO/Lanelet2 同源;Overture 留作楼高补充备选 |
| 2 | HD Map 选 Lanelet2 为主、OpenDRIVE 为互操作格式 | Lanelet2 与 Autoware/研究栈一致;OpenDRIVE 是 CARLA 集成的必经格式,两者都要适配器但主次分明 |
| 3 | 交通仿真选 SUMO,内置简化跟驰为 Layer 0 | 零依赖可跑是硬约束;SUMO 是唯一同时满足微观多模式 + TraCI + OSM 管线的活跃开源项目 |
| 4 | CARLA 定位为可选高保真后端而非底座 | 重资产、与 3DGS 城市底座融合成本高;其 1.0 的原生 ROS 2/Autoware/NuRec 降低了远期适配成本 |
| 5 | 不基于 AirSim 构建 | 已归档停维护,风险不可控 |
| 6 | 城市渲染选 CesiumJS,但 Phase 1 先用 3D-TilesRenderer.js 验证瓦片管线 | 降低双引擎协同的初始工程量,数据格式不变,前端引擎可平滑升级 |
| 7 | 重建管线选 nerfstudio + gsplat,LoD 策略参考 CityGaussian | 工具链最活跃;CityGaussian 思路(分治+LoD)与 `gs_city` 设计直接对应 |
| 8 | 核心链路保持零 ROS 依赖 | 平台可独立运行;ROS 2 互操作按需通过适配器引入 |
