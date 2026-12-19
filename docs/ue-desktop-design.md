# AIRobotSim 桌面端设计 — 基于 CARLA 1.0 (UE 5.8) 的完整软件系统（路线 B）

> **定位**：本文档是平台从「Python 内核 + Web 前端」走向**桌面端一体化软件**的总体设计——以 **CARLA 1.0（Unreal Engine 5.8）fork 为底座**（路线 B），涵盖 README 关键功能与项目主页 13 个在线 demo 的能力域（三维环境地图加载、机器人模拟、无线电模拟、交通模拟、数字孪生等）。
>
> **决策日期**：2026-12-15。配套文档：[城市级数字孪生总体设计](city-digital-twin-design.md)（L0–L5 分层与 Phase 1–4 路线图）、[开源工具调研](opensource-tools-survey.md)（ADR 1–8）、[CARLA 1.0 环境手册](carla-setup.md)（本机实测记录）、[CARLA 0.9.16 运维手册](carla-environment.md)。

---

## 0. 结论先行（TL;DR）

1. **可以基于 UE 写出完整的桌面端软件系统，且不必从零写**：路线 B 以 CARLA 1.0（UE 5.8）为宿主工程 fork 扩展，白得城市级渲染、OpenDRIVE 路网、Traffic Manager 交通流、传感器相机/激光渲染、原生 ROS 2 与 MCP server——这些恰是 README 蓝图中 Phase 4「CARLA Layer 2 耦合」的宿主反转：**CARLA 从"可选高保真后端"升级为"桌面端应用本体"**。
2. **Python 内核不丢弃**：桌面端延续平台"渲染与仿真解耦"的第一设计原则——UE 侧负责渲染、交互、传感器成像与交通宿主；Python 内核（`core/robots/sensors/comm/algorithms/citymap/citylab`）继续作为**仿真权威**进程常驻，通过自定义 RPC 桥与 UE 帧同步。现有全部算法资产零重写。
3. **3DGS 采用多插件共存架构**：设计 `SplatBackend` 抽象接口层，**XGRIDS LCC4Unreal（lccstudio 插件）为首选后端**（UE 5.4–5.8、PLY/SPZ/SOG/LCC2 多格式、深度输出、碰撞网格、官方声明支持 CARLA），开源光栅化插件与 Mesh 降级管线作为共存的备选后端，按数据格式与规模运行时自动路由。
4. **三个必须实测的硬风险**（全部排入 Phase D0 验证）：LCC 插件在 CARLA 定制引擎构建中的兼容性；CARLA 源码构建在 Windows 的打包路径；足式机器人接触动力学在 Chaos 上的保真边界（第一阶段不依赖它）。

---

## 1. 目标与范围

### 1.1 桌面端软件的定位

**AIRobotSim Desktop**（工程代号 `airsim-desktop`）：一个可安装、可分发、开箱即用的 Windows / Linux 桌面应用，把现有"Python 内核 + Web 控制台 + 主页 demo"的全部能力域收拢进一个 UE 进程 + 一个内核伴生进程：

| 形态 | 现状 | 桌面端 |
| --- | --- | --- |
| 仿真权威 | Python 内核（`simlab.World`） | 保留，作为伴生内核进程 |
| 渲染与交互 | Three.js / Vue Web 控制台 | UE 5.8（CARLA fork），Lumen/Nanite 级渲染 |
| 3DGS 场景 | Three.js 光栅化器（`assets/preview.html`） | LCC4Unreal 等多 3DGS 后端（§4） |
| 在线 demo | `site/public/demos/` 13 个静态页面 | 沉淀为桌面端的"实验工作台"场景（§5） |
| 实验编排 | `server/` FastAPI + WS | UE 内嵌控制面板 + 保留 Web 控制台为远程模式 |

### 1.2 必须涵盖的能力清单

**（a）README 关键功能**：3DGS 高保真环境、真实 URDF 机器人库（10 形态）、步态与地形适应、传感器族（相机/双目/iToF/热像/LiDAR/GNSS/IMU）、通信模拟（统计信道 → 几何 LOS → Sionna RT → THz/FSO/光纤）、集群网络与多跳路由、RL 训练环境、citymap 城市底座（OSM/白模/路网/语义）、交通仿真（内置跟驰 + SUMO）、自动驾驶（驾驶栈）、数字孪生（TwinWorld/TwinSync/CityKPI）、算法平台（8 族 registry）。

**（b）主页 13 个 demo 的能力域映射**：

| Demo（`site/content/demos.json`） | 能力域 | 桌面端承接方式（详见 §5） |
| --- | --- | --- |
| threejs-city 动态城市数字孪生 | 程序化城市 + 车流行人 | citymap 白模 → UE StaticMesh + TM 交通流 |
| procedural-city 程序化城市生成器 | 程序化生成 | PCG 规则图移植（D3） |
| physics-city 刚体物理城市 | 刚体物理 | Chaos 物理 + 破碎（D3） |
| city-online 航拍影像 3D 城市重建 | 3DGS 重建接入 | LCC4Unreal 加载 `.ply` → LCC2 管线（D1） |
| robot-arm 六轴机械臂 | FK/IK | URDF Importer + 控制插件（D2） |
| hexapod-playground 六足实验台 | 足式步态 | Python 内核权威步态 + UE 渲染（D2） |
| balance-bot / mujoco-playground | 刚体动力学 | 内核权威物理 + UE 视觉（D2） |
| smart-factory / smart-factory-twin | 工厂孪生 | TwinWorld tile + KPI HUD（D4） |
| auto-drive-car 自动驾驶小车 | 驾驶栈 | CARLA ego + `algorithms/driving` 栈（D2） |
| rf-coverage-lab 无线 6G 覆盖 | 无线电模拟 | comm/ 内核 + AIRCommPlugin 可视化（D2） |
| chemlab 3D 化学实验室 | 交互实验室 | 远期独立模块（D4+，非首批） |

---

## 2. 技术路线决策

### 2.1 三条候选路线

| 维度 | 路线 A：从零 UE 5 项目 | **路线 B：CARLA 1.0 fork 扩展** | 路线 C：UE 仅作渲染前端 |
| --- | --- | --- | --- |
| 底座成本 | 全部自建（编辑器框架、Actor 体系、调试面板） | **白得**：CARLA UE 工程 + Python API + 传感器渲染 + TM + 64 张官方地图 | 白得 UE 渲染，但交通/传感器仍要自建 |
| 城市/交通能力 | 自研 | **原生**：OpenDRIVE 路网、Traffic Manager、信号灯、天气 | 需经内核中转，延迟与工程量同 B |
| 传感器保真 | 自研 | **CARLA 1.0 达新水位**（光追镜头、标定相机模型、NuRec/Cosmos） | 内核统计模型为主 |
| 与 3DGS 融合 | 自由 | 受 CARLA 工程约束，但 LCC 插件**官方声明支持 CARLA** | 自由 |
| 与 Python 内核关系 | 重新设计桥 | **复用 CARLA Python API 通道**，与现有耦合层设计同构 | 与现状最接近（JSON/WS → RPC） |
| 已有经验 | 无 | **本机已实测**（Ubuntu 24.04 + RTX 5090，[carla-setup.md](carla-setup.md)） | 无 |
| 升级风险 | 无外部版本压力 | CARLA 版本升级需 rebase fork | UE 版本升级即可 |
| 工作量量级 | 大（≈ 全部自研） | **中**（聚焦自研插件 6 个 + 内核桥） | 中（但天花板低，交通/传感器仍要补） |

### 2.2 ADR-UE-01：选择路线 B

**决策**：桌面端以 CARLA 1.0（UE 5.8）源码 fork 为宿主工程，自研代码以 **UE 插件**形式注入，不改动 CARLA 上游目录结构（保留 rebase 能力）。

**理由**：

1. **平台蓝图的"反转落子"**：[总体设计 §7.2](city-digital-twin-design.md) 已把 `citylab.TrafficCoupler` Layer 2 定义为 CARLA 耦合；桌面端选 B 等于把这个"远期适配器"提前变成宿主，Layer 0/1（内置流 / SUMO）继续在内核侧可用——分层降级原则不变。
2. **复用度最高的子集恰好是本平台最贵的子集**：城市渲染、交通流、传感器成像、驾驶车辆动力学是 Web 路线下永远要"近似"的部分；CARLA 把它们变成原生能力。
3. **已验证环境 + 已知坑**：本机 CARLA 1.0 冒烟测试、30 NPC + 25 行人 + 天气渐变 + 三传感器视频管线均已跑通（[carla-setup.md](carla-setup.md) 实验记录与 API 踩坑可直接沿用）。
4. **生态红利**：CARLA 1.0 自带原生 ROS 2（无桥）、Autoware 直连、MCP server 与 64 个官方 skills——为后续"AI agent 操作仿真器"（与平台 Agentic 方向一致）预留通道。

**不选 A**：UE 编辑器框架 + 城市路网 + 交通管理器的自研成本远超收益。**不选 C**：天花板低——交通与传感器仍走统计近似，桌面端沦为"换皮渲染器"，无法兑现"完整软件系统"。

**约束（继承 CARLA 的代价，全部显式登记）**：

- CARLA 服务端**官方只在 Linux 构建**；Windows 发行版需 D0 实测源码构建（§11 风险 R2）；
- fork 维护策略：自研全部收敛在 `Unreal/CarlaUE4/Plugins/AIR*` 下，`carla` 上游以 submodule/tag 管理，升级 = rebase 插件层。

---

## 3. 总体架构

### 3.1 进程拓扑

```
┌───────────────────────────────────────────────────────────────────────┐
│  桌面应用：AIRobotSim Desktop.exe（CARLA 1.0 / UE 5.8 fork）            │
│                                                                       │
│  ┌─ CARLA 上游（只读） ────────────────────────────────────────────┐  │
│  │  OpenDRIVE 路网 · Traffic Manager · 传感器渲染 · 天气 · ROS2    │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│  ┌─ 自研插件层（Plugins/AIR*）─────────────────────────────────────┐  │
│  │  AIRSplatPlugin    3DGS 多后端渲染 + 几何查询桥（§4）            │  │
│  │  AIRRoboticsPlugin URDF 机器人 Actor + 内核帧驱动 + 传感器挂载   │  │
│  │  AIRCommPlugin     通信链路/覆盖热图可视化 + LOS 查询批处理      │  │
│  │  AIRTwinPlugin     TwinWorld 镜像 · CityKPI HUD · TwinSync 注入  │  │
│  │  AIRConsolePlugin  桌面 UI（实验编排/场景配置/回放）+ 远程 WS 服务 │  │
│  │  AIRBridgePlugin   与 Python 内核的 RPC 桥（权威帧同步）          │  │
│  └─────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────┬────────────────────────────────────────┘
                               │ gRPC / WebSocket（本机 127.0.0.1）
                               │  协议 = 现有 server/payloads.py 帧契约扩展
┌──────────────────────────────┴────────────────────────────────────────┐
│  伴生内核进程：airsim-kernel（Python，复用现有顶层包）                  │
│  simlab.World / citylab.TwinWorld   —— 仿真权威步进                    │
│  core · robots · control · sensors · comm · algorithms · citymap      │
│  rl（训练态可独立 GPU 进程）· SUMO TrafficCoupler Layer 1              │
└────────────────────────────────────────────────────────────────────────┘
```

### 3.2 仿真权威划分（延续"解耦优先"原则）

**第一阶段（D1–D2）：Python 内核单一权威**——与现有 JSON 动画数据 / WS 帧流的架构完全同构：内核产出机器人位姿/传感器观测/通信状态/交通代理位姿，UE 侧作为高保真"回放与交互终端"。收益：

- `robots/control/interaction/comm` 全部零改动（足式步态、地形适应、碰撞响应继续由内核算）；
- CARLA 的 Chaos 物理只服务**视觉级**交互（可撞倒的路障、碎裂物），不进入实验指标；
- 实验可复现性由内核保证（固定种子、Scenario 报告），与 Web 形态产出的报告一致。

**第二阶段（D3+）：车辆/交通双权威**——自动驾驶汽车与交通流的**物理权威移交 CARLA**（车辆动力学、TM 交通流、传感器成像），机器人通道维持内核权威；两通道在 `AIRBridgePlugin` 对齐全局时钟（CARLA `world.tick` ↔ 内核 `World.step`，固定步长锁步）。

> 这一步等价于把 [总体设计 §7.2](city-digital-twin-design.md) 的 TrafficCoupler Layer 2 从"远期"提前落地：CARLA 车辆位姿每步镜像回内核成为"交通代理"，进入机器人感知视野；机器人位姿每步写入 CARLA 成为 static/skeletal actor，可被 CARLA 传感器感知——双向镜像，与 Phase 4 已交付的 `CarlaCoupler` 耦合层协议复用。

### 3.3 通信通道设计

| 通道 | 用途 | 协议 |
| --- | --- | --- |
| CARLA 原生 RPC（2000 端口） | 地图/车辆/传感器/TM 控制 | `carla` Python wheel（本机 `carla` conda 环境已装） |
| AIRBridge（新增） | 机器人帧 / 通信状态 / KPI / 实验控制 | gRPC（protobuf 定义从 `server/payloads.py` 帧契约生成，保持 Web 控制台与桌面端同一套消息语义） |
| 远程模式（可选） | Web 控制台继续可用 | `AIRConsolePlugin` 内嵌 WebSocket 服务，转发同一帧流——现有 `app/` 前端零改动即可作为"远程观察端" |

---

## 4. 3DGS 多插件共存设计（`AIRSplatPlugin`）

### 4.1 设计目标

1. **不绑定单一闭源插件**：3DGS 生态仍在快速演化（格式 PLY/SPZ/SOG/LCC2、渲染管线光栅化/路径追踪），渲染后端必须可插拔；
2. **渲染与几何查询解耦**：无论哪个后端渲染，机器人碰撞/高度/通信 LOS 的**几何权威始终是内核 `citymap.citymap_api`**（保证"感知到的城市 = 物理仿真的城市"，这是平台第一原则）；
3. **同场景多后端共存**：一个关卡里可以同时存在 LCC 加载的亿级街区 + 开源插件加载的中小场景 `.ply` + Mesh 降级块。

### 4.2 抽象接口（UE 侧 C++）

```cpp
// AIRSplatPlugin: 渲染后端只负责"画"，不负责"算几何"
UINTERFACE(MinimalAPI)
class UAIRSplatBackend : public UInterface {
  GENERATED_BODY()
};

class IAIRSplatBackend {
public:
  // 能力声明：后端在注册时报告自己的能力，路由层据此分发
  virtual FAIRSplatCapabilities GetCapabilities() const = 0;
  // 生命周期
  virtual UAIRSplatActorBase* SpawnActor(const FAIRSplatSource& Source) = 0;
  virtual void SetActive(bool bActive) = 0;
};

struct FAIRSplatCapabilities {
  TArray<FString> SupportedFormats;   // {"lcc2","ply","spz","sog",...}
  int64 MaxGaussians;                 // 宣称的可承载规模
  bool bDepthOutput;                  // 是否输出深度（参与遮挡）
  bool bCollisionMesh;                // 是否可生成 UE 原生碰撞
  bool bRelighting;                   // 重打光
  bool bLodStreaming;                 // 流式 LoD
};
```

`FAIRSplatSource`（数据源描述：路径/格式/变换/裁剪框）与后端解耦；`AIRSplatRouter`（子系统）按 **格式 → 规模 → 能力** 三级路由选择后端，同场景多后端 Actor 并存。

### 4.3 候选后端矩阵

| 后端 | 定位 | 关键事实 | 许可 |
| --- | --- | --- | --- |
| **LCC4Unreal（XGRIDS 其域创新，即 lccstudio 插件）** | **首选**：城市级/亿级 | UE **5.4–5.8**（v1.0.0+，与 CARLA 1.0 引擎版本对齐）；格式 LCC2/LCC/PLY/SOG/SPZ；LCC2 管线**输出深度**（参与遮挡）；单文件格式（PLY/SPZ/SOG）**碰撞网格自动生成**（专业版）；加载体积框、裁剪框/剖切面、加载与碰撞状态事件；**官方功能清单明确列出 "CARLA Simulator 支持" 与 "Cesium for Unreal 支持"**；Tiled 光栅化 64→126 FPS（官方数据）；Windows/Linux 双平台 | 免费版 + 专业版（限时免费）；闭源 |
| 开源 3DGS 光栅化插件（社区 / aras-p 系移植） | 备选：中小场景、研究自由度 | 百万级点数；源码可改，适合做算法实验（排序、压缩、SH 阶数） | 开源（按具体项目） |
| Luma AI UE Plugin | 备选：Luma 生态资产 | `.ply`/Luma 格式；采集→重建→引擎一条链 | 免费闭源 |
| **Mesh 降级管线（兜底，零插件）** | 降级：任何引擎版本可用 | `algorithms/map_processing.GaussianMeshExtractor`（已有：3DGS → 网格）→ UE StaticMesh + 原生碰撞/Lumen 全功能 | 自研 |

> **多插件共存不是过渡态，而是目标态**：LCC 解决"规模与真实感"（亿级街区、深度、重打光），开源后端解决"可改性"（渲染算法研究），Mesh 兜底保证"任何环境下管线可跑通"——这与 `comm/channel` 的 Layer 0/1/2 分层降级是同一设计哲学。

### 4.4 LCC4Unreal 集成要点（基于官方文档，2026-12 核实）

- **格式策略**：现有 `core/gs_ply.py` 管线的标准 3DGS PLY 可直接被 `APlyActor` 加载；城市级大场景经 XGRIDS 工具转 **LCC2**（自带 LoD + 八叉树 + 压缩，官方 5000 万高斯 60–90 FPS）；
- **坐标**：LCC 数据 Z-up 右手系，UE Z-up 左手系，官方称"通常无需额外处理"；Y-up PLY 需绕 X 轴旋转 90°——与 `gs_ply.py` 已实现的 up 轴自动识别对齐，变换参数在 `FAIRSplatSource` 统一配置；
- **深度输出**（LCC2 管线）使 3DGS 参与场景深度遮挡——CARLA 相机/LiDAR 对 3DGS 的成像遮挡由此获得第一层近似（D1 验证项）；
- **碰撞**：LCC 专业版可为 PLY/SPZ/SOG 自动生成碰撞网格（缓存于模型旁）；机器人足端低延迟查询可用 UE 原生碰撞，**但实验指标类几何查询仍走内核 `citymap_api`**（双查询源的差异在 D1 用对比实验标定）；
- **授权边界**：免费版含 CARLA 支持、深度、DLSS、裁剪（50 个）；Tiled 光栅化、无限裁剪、物理重打光（ProxyMesh 自阴影）为专业版且限时免费——商用分发前需确认专业版授权条款。

### 4.5 与内核几何查询的关系

```
UE 渲染（LCC/开源/Mesh 后端） ──只负责画──→ 视口 / SceneCapture（传感器可见光成像）
                                            │ 深度通道（LCC2）→ 传感器遮挡近似
内核 citymap.citymap_api ────几何权威────→ 机器人碰撞/高度/LOS/激光求交（实验指标）
```

两侧几何同源（同一份重建数据分别进渲染后端与 `gs_city` 分块），差异（高斯椭球近似 vs 渲染点云）在 D1 阶段用**双射线对比测试**标定并写入文档——复用 [real-gs-integration.md](real-gs-integration.md) 的验证方法。

---

## 5. 功能模块映射（README 功能 + Demo → 桌面端方案）

| 能力域 | 现有资产（复用） | 桌面端增量（UE 侧） | 阶段 |
| --- | --- | --- | --- |
| **三维环境地图加载** | `citymap/`（OSM→白模、路网、语义、gs_city LoD）、`shenzhen-road-network` OSM→OpenDRIVE 管线 | 白模→StaticMesh 批量导入；OSM 路网→`netconvert`→OpenDRIVE→CARLA 原生路网；语义区域（禁飞区等）→ UE 体积/贴花叠加；3DGS→LCC/开源后端（§4） | D1 |
| **机器人模拟** | `robots/`（10 形态 URDF）+ `control/` 步态 + `interaction/` 地形适应 | URDF→SkeletalMesh 走**离线管线** `desktop/tools/urdf_to_fbx.py`（D0-3 实证：CARLA 1.0 已移除 URDF Importer；Blender headless 建骨骼链 + 关节映射 sidecar，Go2 已验证 42 骨骼/12 关节）；`AIRRoboticsPlugin` 每帧应用内核位姿（第一阶段）；第二阶段可选 Chaos 物理通道 | D2 |
| **传感器模拟** | `sensors/`（相机族/LiDAR/IMU/GNSS 物理噪声模型） | CARLA 传感器做**成像**（RGB/深度/语义/LiDAR 点云），内核噪声模型叠加在 CARLA 数据上做**测量**（对照验证，README 既定待办）——两层叠加而非二选一 | D2 |
| **无线电模拟** | `comm/`（Layer 0/1/2 信道 + Sionna RT + THz/FSO + 集群网络） | `AIRCommPlugin`：链路可视化（线/锥）、RF 覆盖热图（把 rf-coverage-lab 的 mean-SNR 阶梯渲染到城市场景）、LOS 批量射线查询桥（UE ray tracing 加速可选） | D2 |
| **交通模拟** | `algorithms/traffic`（配时/路由/V2X）+ `citylab.TrafficCoupler` Layer 0/1 | CARLA TM 为 Layer 2 宿主；SUMO 经 TraCI 继续走内核（重用 `sumo` 通道）；`algorithms.traffic` 配时算法经 AIRBridge 写回 CARLA 信号灯 | D2 |
| **自动驾驶** | `robots/vehicle.py` + `algorithms/driving`（A*Frenet + Pure Pursuit） | CARLA ego 车辆：第一阶段驾驶栈输出 (speed, steer) 驱动 ego；第二阶段 CARLA 原生传感器 → 驾驶栈闭环 | D2 |
| **数字孪生** | `citylab/`（TwinWorld/TwinSync/CityKPI） | `AIRTwinPlugin`：KPI HUD、tile 活跃调度镜像、TwinSync 数据注入面板；MQTT 接入在内核侧不变 | D4 |
| **RL 训练** | `rl/`（Gym 环境） | 训练仍在内核进程（可独立 GPU 进程）；桌面端提供任务配置与训练曲线面板；CARLA 观测源作为 `rl/envs` 的可选高保真后端 | D3+ |
| **实验编排/复现** | `simlab.Scenario/Benchmark/Registry` | `AIRConsolePlugin`：场景配置 UI = 现有控制台配置面板的原生化；报告产出与 Web 形态同构 | D1 |
| **工厂孪生 demo** | smart-factory / smart-factory-twin | InstancedMesh 语义 → ISM/NSM 组件，KPI 面板复用 AIRTwinPlugin | D4 |
| **化学实验室 demo** | chemlab（脚手架） | 非首批；UE 交互式实验台单列远期模块 | D4+ |

> 13 个 demo 不逐个"翻译成 UE"，而是按能力域收敛进上表——demo 的价值是能力验证与展示素材，桌面端的对应物是**工作台场景**（每个能力域一个可配置、可录制的 UE 关卡模板）。

---

## 6. 无线电模拟方案（细化）

UE 没有现成的电磁传播仿真，**也不需要**——`comm/` 的分层信道架构原样保留，桌面端补三件事：

1. **可视化**（`AIRCommPlugin`）：链路状态（连通/降级/断链）着色线、发射功率锥、RF 覆盖热图（在城市场景表面投影 mean-SNR，复用 rf-coverage-lab 的阶梯渲染逻辑与配色）、网络拓扑小图；`comm/network` 的事件流直接驱动 UE Niagara/材质动画。
2. **LOS 批量查询加速（可选 Layer 1.5）**：城市级 `GeometricLOSChannel` 的射线数随节点对二次增长，内核 `citymap_api.ray_cast_batch` 已有 CPU 实现；UE 侧可选新增 **GPU 射线通道**（Hardware Ray Tracing 对场景求交），仅做 LOS/NLOS 布尔判定回传内核，信道统计模型仍在 `comm/`——几何加速不引入物理语义偏差。
3. **Sionna RT 接口不变**：物理级反射/绕射/CIR 需求继续走内核的 `comm/channel/sionna_rt.py`（Mitsuba 系），与 UE 渲染无关；桌面端只消费其输出（CIR 驱动的链路指标）。

验收：mini city 上同一组收发位姿，桌面端可视化链路状态与内核 `comm/scenarios` 判定 100% 一致；LOS 批量查询与 CPU 基线一致率 ≥ 99.9%（差异仅数值容差）。

---

## 7. 机器人模拟方案（细化）

**双阶段策略（关键决策：第一阶段不赌 Chaos 足式保真）**：

- **D2（内核权威）**：内核 `World.step` 产出全机体位姿序列 → `AIRRoboticsPlugin` 逐帧设置 SkeletalMesh 关节（与现有 `preview.html` 回放、`server` WS 帧流同构，仅换传输与渲染端）。步态、地形适应、碰撞响应、交互事件的**全部实验指标在内核**，与 Web 形态可交叉验证。
- **D3+（可选 Chaos 通道）**：对轮式/车辆/推挤类交互开放 Chaos 物理仿真，作为"视觉级/交互级"增强；足式接触动力学的物理级对照仍以 Isaac Lab 为参考基准（[调研 §6](opensource-tools-survey.md) 既有分工：Isaac 训练、本平台 sim-to-sim 验证）。
- **URDF 管线**：CARLA 1.0 **已移除 URDF Importer**（D0-3 全树核验；官方骨骼级控制走 walker skeleton API）——改用离线管线 `desktop/tools/urdf_to_fbx.py`：Blender headless 解析 URDF（零位姿 FK）→ 骨骼链（骨骼名 = link 名）+ `<collision>` 代理网格 → FBX SkeletalMesh + 关节映射 JSON（joint → child bone / axis / limits），Go2 已实测通过（42 骨骼 / 12 驱动关节）；`assets/external/unitree_ros` 等 URDF 库直接消费，视觉材质在 UE 侧二次修饰。
- **传感器挂载**：`sensors/rig.py` 的外参标定数据驱动 CARLA sensor.spawn 变换；相机族噪声模型叠加在 CARLA 成像上（两层模型：CARLA 管成像几何，内核管测量物理）。

验收：Go2 在 3DGS 街区地形上 trot 步态行走的桌面端画面与 `preview.html` 回放帧序一致（同一内核数据双端渲染）；双端 LiDAR 点云几何一致（噪声实现不同属预期，差异写入文档）。

---

## 8. 交通模拟方案（细化）

```
TrafficCoupler 分层（桌面端形态）：
Layer 0  内置跟驰     内核 BuiltinFlowCoupler（零依赖，回归/单元测试用）   ←不变
Layer 1  SUMO TraCI   内核进程内耦合（万级车流、信号配时算法对照）          ←不变
Layer 2  CARLA TM     【桌面端宿主】ego 车辆 + NPC 交通流 + 传感器级保真   ←从"远期"提前到 D2
```

- CARLA 路网格式为 OpenDRIVE：`shenzhen-road-network.md` 已打通 OSM→OpenDRIVE（netconvert），城市底座路网可直接进 CARLA；建筑白模经 `AIRSplatPlugin`/StaticMesh 叠加在同坐标系（本地 ENU，`citymap.osm_loader` 唯一转换出口）。
- 信号配时：`algorithms.traffic` 的 `FixedCycleSignal/AdaptiveSignal` 决策经 AIRBridge 写回 CARLA 交通灯状态（对照实验：固定 vs 自适应延误对比可在桌面端复现 README 截图实验）。
- 双向镜像协议复用 Phase 4 已交付的 `CarlaCoupler`：CARLA 车辆位姿 → 内核交通代理（可被机器人感知）；机器人位姿 → CARLA actor（可被 CARLA 传感器感知、被 NPC 避让）。

验收：ego 车辆在深圳路网 OpenDRIVE 上按 `AStarFrenetStack` 路线行驶，与 Web 形态轨迹横向误差 ≤ 0.2 m（动力学差异容差）；30 NPC 交通流场景帧率 ≥ 30 FPS（RTX 5090，1080p）。

---

## 9. 桌面应用形态与分发

| 项 | 方案 |
| --- | --- |
| 工程结构 | `desktop/`（新顶层目录）：`Unreal/`（CARLA fork submodule + AIR* 插件）+ `kernel/`（伴生内核启动器：打包 conda `rtg132` 依赖为嵌入式 Python 分发）+ `proto/`（AIRBridge protobuf，与 `server/payloads.py` 契约同步） |
| UI | `AIRConsolePlugin`：Slate/UMG 主界面（场景配置 / 实验编排 / 回放 / KPI），编辑器模式复用 UE Editor 调试；不引入 Web 嵌入（保留 Web 控制台作为远程模式） |
| 启动器 | 单一入口先拉起内核进程（健康检查后连接），再进入 UE 主关卡；异常退出双向守护 |
| 平台 | 首发 Linux（本机 Ubuntu 24.04 已验证 CARLA 构建）；Windows 发行版 D0 实测后决定（风险 R2） |
| 数据分发 | 3DGS/地图资产不打进安装包：首次启动引导选择数据目录（与 `site` demo 的 `prepare_demo.py` 分发哲学一致）；样例打包 mini city + 一段真实 3DGS |
| 许可合规 | CARLA 为 MIT（可商用分发）；LCC 插件分发条款、专业版授权在 D0 法务确认；开源 3DGS 后端按各自 LICENSE 审查（沿用 [开源移植许可证筛选](../site) 惯例） |

---

## 10. 分期路线图

> 编号 D*（Desktop），与蓝图 Phase 1–4（已全部交付）衔接；每阶段有独立验收断言。

**Phase D0 — 底座验证（1–2 周级，全部为风险消除实验）**
D0-1 CARLA 1.0 源码构建 + AIR* 空插件注入 + rebase 流程演练（Ubuntu 24.04）；
D0-2 **LCC4Unreal 在 CARLA 构建中的加载实测**（官方声明支持 CARLA，但发行包针对 Epic 官方引擎编译，CARLA 属定制构建——必须实测；失败则走 LCC 定制适配通道或降级开源后端）；
D0-3 URDF Importer 在 CARLA 1.0 包内的可用性核验（Go2 URDF 导入）；
D0-4 Windows 源码构建可行性探针（决定 Win 发行版承诺）。
**验收**：四项实验产出书面结论（成功路径或降级决策），D1 开工条件成立。

**Phase D1 — 环境与渲染底座**
3DGS 多后端（LCC + Mesh 兜底）加载真实重建场景；citymap 白模 + 深圳路网 OpenDRIVE 进 CARLA；AIRBridge 帧同步跑通（内核机器人位姿驱动 UE Actor）；桌面 UI 骨架 + 实验配置面板。
**验收**：mini city + 真实 3DGS 街区同场景加载；Go2 位姿流 60 Hz 驱动无卡顿；`preview.html` 与桌面端同数据双端渲染一致性检查通过。

**Phase D2 — 四大能力域可用**
机器人（URDF 全形态 + 传感器两层叠加）、无线电（AIRCommPlugin 可视化 + LOS 一致性）、交通（TM Layer 2 + 配时写回 + SUMO 通道并存）、自动驾驶（ego + 驾驶栈）；13 demo 能力域对应的工作台场景各一。
**验收**：§5 表中 D2 各行验收断言全部通过；一场"机器人集群 + 交通流 + 通信约束"的复合场景 demo 视频产出。

**Phase D3 — 深化与性能**
双权威交通通道（锁步）；GPU LOS 批量查询；PCG 程序化城市（procedural-city 移植）+ Chaos 刚体城（physics-city 移植）；训练曲线面板。
**验收**：100 机器人 + 100 NPC 交通 + 全城 LOS 查询场景 ≥ 30 FPS；复合场景实验报告与 Web 形态同构产出。

**Phase D4 — 孪生与生态**
AIRTwinPlugin（KPI HUD / TwinSync 面板 / 工厂孪生场景）；RL 观测后端；CARLA MCP/skills 通道接入平台的 Agentic 实验线；Windows 发行版（视 D0-4 结论）。
**验收**：孪生形态实时运行且 KPI 与 Web 形态一致；安装包在干净机器上开箱可跑。

---

## 11. 风险登记表

| # | 风险 | 等级 | 对策 |
| --- | --- | --- | --- |
| R1 | **LCC 插件与 CARLA 定制引擎构建不兼容**（发行包针对 Epic 官方引擎编译；修改过源码的引擎需定制适配——CARLA 属此类，尽管 LCC 官方列出 CARLA 支持） | 高 | D0-2 前置实测；备选顺序：LCC 定制适配咨询 → 开源 3DGS 后端（PLY 中小场景）→ Mesh 兜底（永远可用） |
| R2 | ~~CARLA 服务端 Windows 源码构建无官方支持~~ **D0-4 已证伪**：CARLA 1.0 官方文档化 Windows 构建（`Docs/build_windows_ue5.md` + `CarlaSetup.bat`），但 CI 仅 Linux、无 Windows 流水线证据 | 中（降级） | Windows 发行版升级为 D4 计划项；发行前必须真机冒烟构建 + 打包启动；WSL2 降为用户侧备选 |
| R3 | **足式机器人接触动力学在 Chaos 上的保真不足** | 中 | 第一二阶段内核权威物理，Chaos 仅视觉级；物理级对照永远保留 Isaac Lab 基准（既有分工） |
| R4 | LCC 免费版功能边界（Tiled/物理重打光为专业版且限时免费）、闭源许可变化 | 中 | `SplatBackend` 抽象保证可整体替换；商用前法务确认；开源后端保持同步可用 |
| R5 | 双进程（UE + 内核）帧同步延迟与抖动 | 中 | 本机 IPC（127.0.0.1 gRPC）+ 定长步长锁步；延迟预算写入 D1 验收（位姿流 60 Hz） |
| R6 | fork 与 CARLA 上游的版本漂移（CARLA 迭代快） | 中 | 插件层隔离（不动上游目录）+ 锁定 tag + 按里程碑计划性 rebase |
| R7 | 双几何查询源（渲染后端碰撞 vs 内核高斯查询）语义漂移 | 低 | 几何权威唯一（内核）；D1 双射线对比测试标定差异并文档化 |
| R8 | 显存压力（LCC 亿级 + Lumen + CARLA 传感器渲染同场） | 中 | 活跃 tile 调度（TwinWorld 既有机制）+ LCC 加载体积框 + 传感器按需开关 |

---

## 12. ADR 摘要

| # | 决策 | 理由 |
| --- | --- | --- |
| UE-01 | 桌面端选路线 B：CARLA 1.0（UE 5.8）fork 为宿主，自研收敛为插件 | 复用度最高的子集（城市/交通/传感器/驾驶）恰是平台最贵子集；本机已实测环境与坑 |
| UE-02 | Python 内核保留为伴生进程与仿真权威（第一二阶段） | 平台"解耦优先"原则不变；全部算法资产零重写；实验可复现性与 Web 形态同构 |
| UE-03 | 3DGS 采用 `SplatBackend` 多插件共存：LCC4Unreal 首选 + 开源后端 + Mesh 兜底 | 规模与可改性不可兼得于单一后端；分层降级与 `comm/channel` Layer 0/1/2 同哲学 |
| UE-04 | 传感器"两层模型"：CARLA 管成像几何，内核噪声模型管测量物理 | 既吃到 CARLA 1.0 成像保真，又保留 `sensors/` 物理模型的实验语义与可对照性 |
| UE-05 | 交通分层不动：Layer 0/1 留内核，Layer 2 由 CARLA TM 承接且提前落地 | 万级车流与百级机器人分通道的原则保持；SUMO 对照路径保留 |
| UE-06 | 首发平台锁定 Linux | CARLA 构建官方路径；Windows 视 D0-4 结论，WSL2 为过渡 |
| UE-07 | 通信/无线电物理模型全部留在 `comm/`，UE 只做可视化与几何加速 | UE 无电磁仿真能力；Sionna RT 生态在 Python 侧，迁移无收益 |

---

## 13. 文档地图

| 文档 | 关系 |
| --- | --- |
| [城市级数字孪生总体设计](city-digital-twin-design.md) | 本桌面端是其 L5 应用层的"原生形态"演进；L0–L4 全部复用 |
| [opensource-tools-survey.md](opensource-tools-survey.md) | ADR 4（CARLA 定位）由本文档 UE-01 修订为"桌面端宿主"，其余决策不变 |
| [carla-setup.md](carla-setup.md) / [carla-environment.md](carla-environment.md) | D0 阶段的工程输入（安装、坑、实验脚本） |
| [real-gs-integration.md](real-gs-integration.md) | 3DGS 几何驱动的验证方法，D1 复用 |
| [shenzhen-road-network.md](shenzhen-road-network.md) | OSM→OpenDRIVE 管线，D1 城市路网输入 |
