# 功能设计文档 (Functional Design) — 城市级演进功能 API 级设计

> 本文档把 [城市级数字孪生总体设计](city-digital-twin-design.md) 中的模块架构落成**可直接开发的 API 级设计**:每个模块给出类 / 数据结构 / 方法签名,以及与现有代码契约的精确对齐点。版本与里程碑划分见 [CHANGELOG](../CHANGELOG.md)。
>
> **设计总则**:
> 1. 所有新算法实现 `algorithms/base.py` 的 `AlgorithmBase` 生命周期(`setup → step → teardown → metrics`),注册进 `simlab.registry`;
> 2. 所有新传感器对齐 `sensors/base.py` 的模式(几何模型 + 噪声模型 + `capture/render` 接口),环境耦合统一走 `citymap.citymap_api`;
> 3. 所有机体继承 `robots/mobile_base.py` 的 `MobileRobot`;
> 4. 零新硬依赖:SUMO / Cesium / GDAL 等外部工具全部可选,每个能力域都有 numpy 内置降级实现;
> 5. 每个模块自带 `tests/test_*.py`,进入 `tests/run_all.py` 聚合测试。

---

## 1. 城市地图模块 `citymap/`(Phase 1)

### 1.1 城市地图统一门面 `citymap/citymap_api.py`

```python
class CityMap:
    """城市级空间查询门面:对外暴露与 GaussianSplatEnv 同构的查询接口,
    使 comm/channel/geometric_los.py、interaction/env_interaction.py 等现有
    调用方通过替换 env 引用即可无缝升级到城市尺度。"""

    def __init__(self, blocks: dict[str, "Block"], tile_size: float = 200.0,
                 origin_enu: tuple[float, float, float] = (0.0, 0.0, 0.0)): ...

    # —— 与 GaussianSplatEnv 同构的查询(内部路由到所在 block)——
    def height_at(self, x: float, y: float) -> float: ...
    def normal_at(self, x: float, y: float) -> np.ndarray: ...
    def ray_cast(self, origins: np.ndarray, dirs: np.ndarray,
                 max_range: float) -> np.ndarray:            # (N,) 命中距离,未命中=inf
    def check_point_collision(self, point: np.ndarray,
                              radius: float = 0.0) -> bool: ...

    # —— 城市级新增查询 ——
    def block_of(self, x: float, y: float) -> "Block": ...
    def load_region(self, xmin, ymin, xmax, ymax) -> None:    # 按需加载 / 卸载 block
    def road_network(self) -> "RoadNetwork": ...
    def lanelet_map(self) -> "LaneletMap":                    # 可能为 None(未配置)
    def zone_of(self, pos: np.ndarray) -> str                 # "ground"|"nofly"|"corridor"|...
    def to_enu(self, lat: float, lon: float, alt: float = 0.0) -> np.ndarray
    def to_wgs84(self, p_enu: np.ndarray) -> tuple[float, float, float]
```

**降级策略**:无 OSM / 无 3DGS 数据时,`CityMap.from_flat(size)` 生成单 block 平地(对齐 `GaussianSplatEnv.create_flat_ground`),保证管线端到端可跑。

### 1.2 数据结构与子模块

```python
# citymap/osm_loader.py
@dataclass
class OsmBuilding:
    footprint: np.ndarray      # (N,2) ENU 轮廓
    height: float              # 米;缺失时由 elevation.py 用区域均值估计
    tags: dict

class OsmLoader:
    def load(self, path_or_bytes) -> "OsmCity"        # .osm/.pbf;pyproj 可选,缺失时用本地平面近似
    def extract_buildings(self) -> list[OsmBuilding]
    def extract_road_network(self) -> "RoadNetwork"

# citymap/road_network.py
@dataclass
class RoadEdge:                 # 有向边
    u: int; v: int; length: float; road_type: str    # motorway|residential|footway|cycleway
    speed_limit: float; lane_count: int

class RoadNetwork:
    def nearest_edge(self, pos: np.ndarray) -> RoadEdge
    def neighbors(self, node: int) -> list[int]
    def shortest_path(self, src: int, dst: int) -> list[int]   # Dijkstra
    def drivable_subgraph(self, mode: str) -> "RoadNetwork"    # mode: car|foot|uav

# citymap/building_model.py
class BuildingModel:
    """OSM 轮廓 + 楼高 → 挤出白模;输出三角网格与 AABB 树(碰撞 / 遮挡 / 激光求交)。"""
    def from_osm(self, city: "OsmCity") -> "BuildingModel"
    def mesh(self) -> tuple[np.ndarray, np.ndarray]             # (V,3), (F,3)
    def ray_cast(self, origins, dirs, max_range) -> np.ndarray  # AABB 剪枝 + 三角形求交
    def intersects_point(self, p: np.ndarray, radius: float) -> bool

# citymap/gs_city.py
@dataclass
class Block:
    id: str; bounds: tuple[float, float, float, float]           # xmin,ymin,xmax,ymax
    env: "GaussianSplatEnv"                                      # 复用现有实现,零改动
    lod: int                                                     # 0=最简

class GaussianCity:
    """多块 3DGS:块索引(R-tree 式网格哈希)+ LoD 调度 + 跨块查询合并。"""
    def add_block(self, block: Block) -> None
    def from_ply_directory(self, dirpath: str, tile_size: float) -> "GaussianCity"
    def height_at / normal_at / ray_cast / check_point_collision  # 同 CityMap 契约

# citymap/lanelet_adapter.py  (Phase 2)
class LaneletMap:
    def load(self, path: str) -> None                            # Lanelet2 .osm XML
    def lane_centerline(self, lane_id: int) -> np.ndarray
    def routing_graph(self) -> "RoutingGraph"                    # 车道级拓扑
    def next_lanes(self, lane_id: int) -> list[int]
    def traffic_rules_at(self, lane_id: int) -> dict             # 限速 / 让行 / 信号灯

# citymap/semantics.py
@dataclass
class Zone:
    kind: str                    # nofly | corridor | work | comm_weak
    polygon: np.ndarray          # ENU 多边形
    min_alt: float; max_alt: float
```

### 1.3 验收断言(`tests/test_citymap.py`)

- OSM 样例(仓库内置一个 mini .osm)→ 建筑数 / 路网边数与断言一致;
- `CityMap.ray_cast` 与单块 `GaussianSplatEnv.ray_cast` 在同 block 内结果一致(容差 < 1e-6);
- 跨块射线正确合并;`to_enu → to_wgs84` 往返误差 < 1 cm;
- `from_flat` 降级路径全查询可用。

---

## 2. 传感器模块扩展 `sensors/`(Phase 1–2)

### 2.1 激光雷达 `sensors/lidar.py`(Phase 1)

```python
@dataclass
class LidarSpec:
    channels: int = 32                    # 垂直通道数
    points_per_rev: int = 1800            # 水平采样
    fov_v_deg: tuple[float, float] = (-30.0, 10.0)
    max_range: float = 100.0
    range_noise_std: float = 0.02         # 米,可选 ∝ 距离:range_noise_std_per_m
    dropout_near_m: float = 0.5           # 近距吸光丢弃
    dropout_prob: float = 0.01            # 随机丢点率
    rain_attenuation: float = 0.0         # 环境衰减系数(0=晴)

class LidarSensor:
    """旋转机械式 / 半固态;环境求交走 env.ray_cast(单场景)或
    citymap.ray_cast + BuildingModel.ray_cast(城市),后者优先。"""
    def __init__(self, spec: LidarSpec, extrinsics: CameraExtrinsics): ...

    def scan(self, env, pose: np.ndarray) -> "LidarFrame"

@dataclass
class LidarFrame:
    t: float
    points_enu: np.ndarray     # (N,3) 世界系点云
    ranges: np.ndarray         # (N,) 命中距离
    intensities: np.ndarray    # (N,) 0–1(由命中面法向与入射角近似)
    ring: np.ndarray           # (N,) 垂直通道号
```

### 2.2 IMU `sensors/imu.py`(Phase 2)

```python
@dataclass
class ImuSpec:
    rate_hz: float = 200.0
    acc_noise_std: float = 0.01           # m/s²/√Hz(角度/速度随机游走参数)
    gyro_noise_std: float = 0.0015        # rad/s/√Hz
    acc_bias_random_walk: float = 1e-4
    gyro_bias_random_walk: float = 1e-5

class ImuSensor:
    """从机器人上一时刻与本时刻状态(world 中 robot.pose_history)差分出
    真实比力与角速度,叠加 bias(随机游走,初始 bias 可固定种子)与白噪声。"""
    def __init__(self, spec: ImuSpec, seed: int = 0): ...
    def step(self, dt: float, pose_t0: np.ndarray, pose_t1: np.ndarray,
             gravity: float = 9.81) -> "ImuSample"
    def bias(self) -> tuple[np.ndarray, np.ndarray]        # 供 SLAM/VIO 评估真值

@dataclass
class ImuSample:
    t: float; accel: np.ndarray       # 机体系比力 (含 -g)
    gyro: np.ndarray                  # 机体系角速度
```

### 2.3 GPS/GNSS `sensors/gps.py`(Phase 2)

```python
@dataclass
class GpsSpec:
    rate_hz: float = 10.0
    horizontal_std: float = 2.0        # 米(开阔地)
    vertical_std: float = 4.0
    mode: str = "standard"             # standard | rtk(σ 缩小 ~100×)
    sky_mask_angle: float = 15.0       # 低于此仰角的卫星不可用

class GpsSensor:
    """多径与遮挡:调用 citymap.ray_cast 向可见卫星方向(按 sky_mask 均匀
    采样星座)发射线;命中建筑比例越高,σ 放大越多,全部遮挡时返回 None(丢星)。"""
    def __init__(self, spec: GpsSpec, citymap, seed: int = 0): ...
    def fix(self, t: float, pos_enu: np.ndarray) -> Optional["GpsFix"]

@dataclass
class GpsFix:
    t: float; pos_enu: np.ndarray; n_sat: int; hdop: float
```

### 2.4 传感器套件 `sensors/rig.py`(Phase 2)

```python
class SensorRig:
    """把多类传感器挂到同一机体:统一时间戳、外参、帧打包。"""
    def add(self, name: str, sensor: Any, extrinsics: CameraExtrinsics) -> None
    def capture(self, env_or_citymap, pose: np.ndarray,
                t: float) -> dict[str, Any]     # {"cam_rgb": ..., "lidar": LidarFrame, ...}
```

### 2.5 验收断言(`tests/test_sensors_lidar_imu_gps.py`)

- Lidar:平地场景点云落点高度 ≈ 0(±噪声);正前方立一面墙 → 距离均值 ≈ 墙距;
- IMU:静止时 accel 均值 ≈ (0,0,+g);匀速旋转时 gyro 均值 ≈ 设定角速度;
- GPS:开阔地 RMSE ≈ spec σ;把传感器放进"楼宇峡谷"(BuildingModel 两墙之间)→ σ 放大、n_sat 下降。

---

## 3. 自动驾驶汽车 `robots/vehicle.py`(Phase 2)

```python
class BicycleVehicle(MobileRobot):
    """自行车模型(运动学);动力学档位为可选扩展,不进首版。"""
    def __init__(self, name: str = "EgoVehicle", mass: float = 1500.0,
                 wheelbase: float = 2.7, max_steer_deg: float = 35.0,
                 max_speed: float = 30.0, max_accel: float = 3.0): ...

    def step(self, dt: float, speed: float = 0.0,
             steer_deg: float = 0.0, env=None) -> None
        # x' = x + v·cos(θ)·dt;θ' = θ + v/L·tan(δ)·dt;v 服从 max_accel 限幅

    @property
    def speed(self) -> float
    @property
    def steer(self) -> float

class DrivingStackBase(AlgorithmBase):
    """感知→预测→规划→控制 的驾驶栈契约,kind="driving"。
    step() 的 observations 额外含 world 注入的:
      {"lane_map": LaneletMap, "traffic_agents": [...], "ego_state": {...}}"""
    kind: str = "driving"

# 首批参考实现(algorithms/driving.py):
#   LaneKeepStack   —— 车道保持:最近车道中心线 + Pure Pursuit 横向控制
#   AStarFrenetStack—— A*(road_network) 全局路由 + Frenet 采样局部避障
```

验收(`tests/test_vehicle.py`):直线道匀速行驶横向偏差 → 0;给定点路由可达;避障轨迹与静止障碍无相交。

---

## 4. 算法模块扩展 `algorithms/`(Phase 2–4)

全部注册进 `simlab.registry`,`kind` 与注册名如下;观测契约均从 `World._collect_observations` 注入的字段消费。

### 4.1 交通规划 `algorithms/traffic.py`(Phase 2)

| 类 | kind / name | 输入(obs) | 输出(AlgorithmOutput) |
| --- | --- | --- | --- |
| `DijkstraRouter` | traffic / dijkstra_router | `{"road_network": RoadNetwork, "vehicle_goals": {id: node}}` | `actions={vid: {"route": [节点序列]}}` |
| `FixedCycleSignal` | traffic / fixed_signal | `{"intersections": [...]}` | `data={"phase": {iid: int}}`(固定周期) |
| `AdaptiveSignal` | traffic / adaptive_signal | + `{"queue_len": {iid: [n1..n4]}}` | 同上(最长队相位加权绿灯) |
| `CorridorAllocator` | traffic / corridor_allocator | `{"uav_flights": [...], "zones": [Zone]}` | `actions={uid: {"corridor": 折线, "alt": h}}` |
| `V2XCoordinator` | traffic / v2x_coordinator | + `comm_links`(来自 comm/network 快照) | `actions={vid: {"pass_order": int}}` 路口通行次序 |

### 4.2 传感器规划 `algorithms/sensor_planning.py`(Phase 3)

| 类 | kind / name | 说明 |
| --- | --- | --- |
| `NextBestViewPlanner` | sensorplan / nbv | 以 occupancy 不确定度(熵)为增益,NBV 选观测位姿;`actions={uid: {"goal_pose": ...}}` |
| `CoveragePlanner` | sensorplan / coverage | 建筑立面 / 街区覆盖路径(CCPP,牛耕式分解);输出 waypoint 序列 |
| `CooperativeSensingSwarm` | sensorplan / coop_sensing | 多机分区 + 观测交接;继承 `SwarmControlBase` 复用分配逻辑 |

### 4.3 计算机视觉 `algorithms/vision.py`(Phase 3)

| 类 | kind / name | 说明 |
| --- | --- | --- |
| `ProjectionDetector` | vision / projection_detector | 相机帧 + 深度 → 2.5D 检测框(几何级基线,与 `DetectionBase` 输出契约一致) |
| `VisualOdometry` | vision / vo | 帧间特征(棋盘/角点简化)+ `ImuSample` 融合 → 位姿估计;`data={"pose_est", "drift"}` |

### 4.4 CG 高清地图处理 `algorithms/map_processing.py`(Phase 4)

| 类 | kind / name | 说明 |
| --- | --- | --- |
| `GaussianSegmenter` | mapproc / gs_segment | 高斯基元按高度 / 法向 / 颜色聚类 → ground/building/vegetation/dynamic 标签 |
| `DynamicFilter` | mapproc / dynamic_filter | 多视角残差剔除动态残影 → 静态底座 |
| `GaussianMeshExtractor` | mapproc / gs_mesh | 3DGS → TSDF(内置简单实现;Open3D 可选)→ 可碰撞网格 |
| `RoadMarkingExtractor` | mapproc / road_marking | 强度/颜色阈值 + 形态学 → 车道线 / 停止线要素 → 半自动生成 Lanelet2 |

验收:`tests/test_algorithms_traffic.py` 等按族拆分;信号配时在环形路网仿真中使平均排队长度优于固定配时;NBV 在 N 步内使建图覆盖率超过均匀扫描基线。

---

## 5. 数字孪生编排 `citylab/`(Phase 2–3)

```python
# citylab/twin_world.py
class TwinWorld(simlab.world.World):
    """城市级世界:override step() 实现活跃 tile 调度。"""
    def __init__(self, citymap: CityMap, *, clock_mode: str = "faster",   # faster|realtime|step
                 dt: float = 0.05, **kwargs): ...
    def active_blocks(self) -> list[str]           # 有机器人 / 观察者的 block + 邻接
    def step(self) -> list[AlgorithmOutput]
        # 1) 只对 active_blocks 内实体做感知/算法/运动
        # 2) traffic.step() —— 交通代理批量演化(Lightweight, 不进动力学)
        # 3) comm / metrics 照常

# citylab/traffic_coupler.py
class TrafficAgent:                                # 交通代理(万级可扩展)
    id: str; pos_enu: np.ndarray; speed: float; route: list[int]; kind: str

class TrafficCoupler(ABC):
    def setup(self, road_network: RoadNetwork, demand: dict) -> None
    def step(self, dt: float, robot_positions: np.ndarray) -> list[TrafficAgent]
    def apply_control(self, control: dict) -> None # 信号配时/路由(algorithms.traffic 输出)

class BuiltinFlowCoupler(TrafficCoupler): ...      # Layer 0:简化 Krauss 跟驰
class SumoCoupler(TrafficCoupler): ...             # Layer 1:TraCI 可选依赖
class CarlaCoupler(TrafficCoupler): ...            # Layer 2:Phase 4 远期

# citylab/twin_sync.py
class TwinSync:
    def attach_mqtt(self, url: str, topics: dict) -> None     # 可选;paho-mqtt
    def update_traffic_state(self, edge_id: str, speed: float, density: float) -> None
    def inject_environment(self, params: dict) -> None        # 光照/温度 → sensors
    def calibrate_demand(self, od_counts: dict) -> None
    def export_diff(self) -> dict                              # 真实 vs 孪生 偏差报告

# citylab/kpi.py
class CityKPI:
    def update(self, twin: TwinWorld) -> None
    def report(self) -> dict
    # {"traffic": {"mean_travel_time", "queue_hist"},
    #  "mission": {"task_success_rate", "mean_completion_time"},
    #  "comm":   {"link_availability", "p95_latency"},          # 复用 comm/network 指标
    #  "perception": {"coverage", "loc_rmse", "detection_recall"},
    #  "energy": {"total_kwh", "co2_kg_eq"}}
```

验收(`tests/test_citylab.py`):10000 交通代理 + 50 机器人单步 < 50 ms(Layer 0,不含渲染);孪生注入路况后 200 步内 KPI 曲线收敛;固定种子重放结果逐位一致。

---

## 6. 控制台协议扩展 `server/` + `app/`(随各 Phase 增量)

`server/payloads.py` 新增帧负载(全部经 `_jsonable` 归一化):

```python
def city_payload(citymap) -> dict            # 建筑白模 + 路网 + LoD 瓦片清单
def traffic_payload(agents) -> list[dict]    # 交通代理位姿(降采样)
def kpi_payload(kpi: CityKPI) -> dict
def vehicle_payload(vid, world) -> dict      # 车道 / 路由 / 驾驶栈状态
```

WebSocket 帧 `type` 扩展:`city`(一次性)、`traffic`(每步)、`kpi`(每 N 步)。前端 `SimViewport.vue` 增加:城市模式(白模 + 路网渲染)、交通流粒子化渲染、KPI 面板;`citylab` 场景类型进入 `/api/catalog`。

---

## 7. 里程碑与版本对照

| 版本 | 里程碑 | 功能范围 | 状态 |
| --- | --- | --- | --- |
| v0.1.0 | 仿真内核 | core / robots(足式) / control / interaction + 3DGS 场景 | ✅ 已发布 |
| v0.2.0 | 通信基座 | 统计信道 + 链路预算 + 集群网络仿真 | ✅ 已发布 |
| v0.3.0 | 感知与学习 | 相机传感器族 + RL/IL + 几何遮挡/Sionna/THz/FSO + UAV/轮式 | ✅ 已发布 |
| v0.4.0 | 构型设计 | design/ 元器件级构型 + 步态 FK | ✅ 已发布 |
| v0.5.0 | 算法平台 | algorithms/ 四族 + simlab/ 编排 | ✅ 已发布 |
| v0.6.0 | 统一控制台 | server/ + app/ Web 控制台 + 虚拟实验室脚手架 | ✅ 已发布 |
| v0.7.0 | 城市级蓝图 | 总体设计 + 功能设计 + 开源调研 + 版本体系(本文档系列) | ✅ 已发布 |
| **v0.8.0** | **Phase 1 城市地图底座** | citymap/ 全模块(§1)+ 城市传感器(§2)+ 前端城市模式与交通流(§6/§7.2 Layer 0)已实现;LoD 流式渲染待做 | 🚧 **当前** |
| v0.9.0 | Phase 2 行驶智能体与交通 | vehicle + driving 栈 + traffic 算法族 + TrafficCoupler L0/L1 + sensors rig + 前端 ego 驾驶 | ✅ 当前 |
| v0.10.0 | Phase 3 数字孪生形态 | TwinWorld/TwinSync/CityKPI + sensorplan/vision + 控制台孪生模式 | ✅ |
| v1.0.0 | Phase 4 智能与生态深化 | mapproc 四算法 + CARLA L2(实机验证)+ 城市级信号 RL | ✅ |
| **v1.2.0** | **技术路线巡览与站点体验升级** | 真实 Demo 巡览 + 站点双语体验 + 版本体系统一 | ✅ **当前** |

> v0.8.0 已实现部分的实现证据:`tests/test_citymap.py`、`tests/test_sensors_lidar_imu_gps.py` 与 [docs/screenshots/](screenshots/README.md) 功能截图;与本设计的偏差:激光雷达采用机体坐标系约定(X 前向 / Z 天顶,区别于相机光学系),`CityMap.ray_cast_batch` 默认注入地面回波(白模城市中街道级扫描必需,对 GNSS 天空射线与水平 LOS 射线无副作用)。
