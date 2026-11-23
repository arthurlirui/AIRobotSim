# 功能截图 (Feature Screenshots)

Phase 1(v0.8.0 城市地图底座)已实现功能的可视化证据,由 `tests/generate_city_screenshots.py` 渲染生成:

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [city_topview.png](city_topview.png) | OSM 城市加载:16 栋建筑白模(按高度着色)+ 路网 + Dijkstra 跨路口路由 | `citymap/osm_loader.py` · `citymap/road_network.py` |
| [city_3d_white_model.png](city_3d_white_model.png) | 挤出建筑白模 3D 视图 | `citymap/building_model.py` |
| [city_lidar_scan.png](city_lidar_scan.png) | 城市尺度激光雷达扫描(16 通道 × 540 点/圈,含地面回波与建筑立面回波) | `sensors/lidar.py` + `CityMap.ray_cast_batch` |
| [city_gps_canyon.png](city_gps_canyon.png) | GNSS 天空遮挡模型:开阔地 RMSE vs 楼宇峡谷丢星/降精度 | `sensors/gps.py` |
| [city_zones.png](city_zones.png) | 语义区域(禁飞区叠加) | `citymap/semantics.py` |

Phase 1 收尾(前端城市模式 + 交通流,Playwright 驱动真实浏览器截取):

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [console_city_view.png](console_city_view.png) | **统一仿真控制台·城市街景**:白模 + 路网 + 交通流车辆 + 导航机器人实时仿真视口 | `server/payloads.py` + `app/SimViewport.vue` + `citylab/traffic_coupler.py` |
| [console_city_full.png](console_city_full.png) | 控制台全页:场景配置(城市/交通流车辆数)+ 3D 视口 + 实时指标面板 | `app/SimView.vue` |
| [console_procedural_view.png](console_procedural_view.png) | 控制台·程序化障碍场景(回归对照:原有功能不受城市模式影响) | `app/` 原有功能 |

重新生成:

```bash
# matplotlib 功能截图
python -m tests.generate_city_screenshots

# 控制台截图(需先启动:python -m uvicorn server.app:app --port 8000)
python -m tests.generate_console_screenshots

# Phase 2 matplotlib 截图(车辆行驶 + 信号配时对比)
python -m tests.generate_phase2_screenshots

# Phase 3 截图(孪生仪表盘 + 传感器规划)
python -m tests.generate_phase3_screenshots

# Phase 4 截图(地图处理 + 城市 RL)
python -m tests.generate_phase4_screenshots

# CARLA L2 实机耦合(需 carla 环境与运行中的 CARLA 服务器)
~/miniconda3/envs/carla/bin/python -m tests.generate_carla_coupling
```

Phase 3 收尾与 Phase 4:

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [console_twin_mode.png](console_twin_mode.png) | **控制台孪生模式**:KPI 实时面板 + 逐边真实路况注入 + twin 徽标 | `server/sim_session.py` + `app/SimView.vue` |
| [map_processing.png](map_processing.png) | **CG 地图处理四联图**:语义分割 / 动态残影过滤 / 2.5-D 网格 / 矢量标线 | `algorithms/map_processing.py` |
| [city_rl_training.png](city_rl_training.png) | **城市级 RL**:REINFORCE 训练曲线 / 时变需求下 RL vs 固定周期队列 / 学到的相位调度 | `rl/city_envs.py` |
| [carla_coupling.png](carla_coupling.png) | **CARLA L2 实机耦合**:Town10HD_Opt 交通流追尾相机帧(11/11 车辆移动,均速 9.3 m/s) | `citylab/carla_coupler.py` |

Phase 3(数字孪生编排层 + 感知规划):

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [twin_dashboard.png](twin_dashboard.png) | **孪生仪表盘**:TwinWorld 活跃块调度(虚线 tile,块外交通冻结)+ ego 行驶 + 交通/任务/能耗 KPI 时序 + TwinSync 真实 vs 孪生偏差表 | `citylab/twin_world.py` + `twin_sync.py` + `kpi.py` |
| [sensor_planning.png](sensor_planning.png) | **传感器规划**:NBV 探索覆盖栅格与增长曲线 + 3 机分区协同覆盖轨迹 | `algorithms/sensor_planning.py` |

Phase 2 收尾(ego 驾驶 + 传感器套件 + SUMO 耦合层):

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [console_ego_drive.png](console_ego_drive.png) | 控制台 ego 车辆在城市街景与交通流中实时行驶(A* 路由 + Pure Pursuit,青色为 ego) | `algorithms/driving.py` + 前端 |
| [console_ego_full.png](console_ego_full.png) | ego 驾驶全页:起点/终点配置 + 实时驾驶指标(横向误差 / 进度) | `app/SimView.vue` |

Phase 2(行驶智能体与交通规划):

| 截图 | 展示功能 | 对应模块 |
| --- | --- | --- |
| [city_vehicle_route.png](city_vehicle_route.png) | 自动驾驶汽车(自行车模型)在 mini city 路网上 A* 路由 + Pure Pursuit 行驶,轨迹按速度着色 + 速度曲线 | `robots/vehicle.py` + `algorithms/driving.py` |
| [traffic_signal_comparison.png](traffic_signal_comparison.png) | 4 臂路口固定 vs 自适应信号配时:排队时序 / 绿灯相位时间线 / 平均延误对比(自适应省 55%) | `algorithms/traffic.py` |
