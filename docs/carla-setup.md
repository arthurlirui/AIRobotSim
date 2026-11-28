# CARLA 仿真环境配置说明

> CARLA 1.0（UE 5.8）作为主要运行测试环境的安装与使用记录。
> 安装日期：2026-11-22 ｜ 机器：Ubuntu 24.04.4 LTS + RTX 5090 D (32GB)，CUDA 驱动 595.71.05

## 版本选择

**CARLA 1.0**（2026-11-17 发布，UE 5.8）：

- 官方支持 Ubuntu 22.04 / **24.04**（本机 24.04.4）；0.10.0 仅官方支持 Ubuntu 22.04，0.9.16 为旧 UE4.26 内核
- Python API 支持 Python **3.10 – 3.15**，支持 numpy 2
- 包内自带全部 Python 版本的 wheel（`PythonAPI/carla/dist/`），无需从 PyPI 安装（PyPI 上 `carla` 最高只有 0.9.16）

## 安装布局

| 内容 | 路径 |
|---|---|
| 服务端（15GB，解压后） | `~/tools/Carla-1.0-Linux-Shipping/` |
| 下载的 tarball（14GB，可删） | `~/tools/carla-download/CARLA_1.0.tar.gz` |
| conda 环境 | `carla`（Python 3.12.16） |
| 冒烟测试脚本 | `~/tools/carla-scripts/carla_smoke_test.py` |

conda 环境 `carla` 内已安装：

- `carla==1.0`（从包内 `carla-1.0-cp312-cp312-linux_x86_64.whl` 本地安装）
- `numpy`、`pygame`、`pytest`、`opencv-python`、`aria2`

## 使用方法

```bash
# 1. 启动服务端（新终端）
~/tools/Carla-1.0-Linux-Shipping/CarlaUnreal.sh          # 有显示时开窗口
# 无头模式：
~/tools/Carla-1.0-Linux-Shipping/CarlaUnreal.sh -RenderOffScreen

# 常用参数：-quality-level=Low -ResX=800 -ResY=600 -carla-rpc-port=2000

# 2. 客户端（另一个终端）
conda activate carla
python -c "import carla; c = carla.Client('127.0.0.1', 2000); print(c.get_server_version())"

# 3. 冒烟测试（连接 → 生成 Model3 → 相机收帧 → 清理）
python ~/tools/carla-scripts/carla_smoke_test.py
```

## 验证结果（2026-11-22）

```
server version : 1.0
client version : 1.0
map            : Carla/Maps/Town10HD_Opt
spawned        : vehicle.tesla.model3 (id=25)
camera frame   : 320x240, fov=90.0
smoke test PASSED
```

服务端渲染确认走 GPU：RTX 5090，~6.8GB 显存，默认 Town10HD_Opt 地图。

## 与 AIRobotSim 的关系

CARLA 提供高保真**城市驾驶仿真**（交通流、行人、规范化道路网络），与 AIRobotSim 的 3DGS 足式机器人集群仿真互补。典型联动方向：

- AIRobotSim `sensors/` 的相机模型（单目/双目/iToF/热像）可在 CARLA 场景中做对照验证
- `algorithms/` 的导航/SLAM/集群算法可用 CARLA 生成的高保真传感器数据做更大规模评测
- CARLA 1.0 的 `Skills/` 目录含 64 个官方操作流程脚本，`.mcp.json` 提供 Unreal MCP 服务

## 注意事项

- 需要 Vulkan（本机已具备 `nvidia_icd.json`）；无显示器时加 `-RenderOffScreen`
- 服务端是长驻进程，测试完记得关闭（`pkill -f CarlaUnreal`）
- AdditionalMaps_1.0.tar.gz（额外地图包）未安装，需要时从
  `https://downloads.carlasim.com/Linux/AdditionalMaps_1.0.tar.gz` 下载，
  并用 `python3 Tools/carla_pack.py install <tarball>` 安装

## 实验记录

脚本位于 `~/tools/carla-scripts/`，均在 conda `carla` 环境下运行。

### 1. 驾驶实验（2026-11-22）

`drive_experiment.py` —— ego 自动驾驶 + 30 辆 NPC 交通流，追尾相机每 8 秒截图。

结果：40 秒行驶约 150 m，Traffic Manager 正常遵守红绿灯（末帧 0 km/h 等灯）；
输出 5 张 RGB + 1 张语义分割图到 `output/`。

### 2. 复杂实验：天气渐变 + 行人 + 多传感器 + demo 视频（2026-11-27）

`complex_experiment.py` —— 单脚本编排完整实验：

- **场景**：Town10HD_Opt，28 辆 NPC 交通流 + 25 名行人（`controller.ai.walker`
  在人行道游走），ego 车辆 Traffic Manager 自动驾驶
- **天气剧本**（100 s 线性渐变）：黄昏晴天（太阳 25°）→ 降雨（60% 降水、
  地面湿滑、雾）→ 雨夜（太阳 -30°，车辆 60% 进度自动开大灯）
- **传感器**：RGB 追尾相机（800×450）、深度相机、32 线 LiDAR
  （30 m / 120k 点每秒）
- **合成视频**：三面板仪表盘——RGB 实况 / 深度伪彩（turbo，0–60 m）/
  LiDAR 鸟瞰（viridis 按高度着色，±25 m），叠加 HUD（地图/天气/车速/时间）

结果（`output_complex/`，已用 OpenCV 验证）：

```
demo.mp4        100 s / 1500 帧 / 800x674 / 15 fps / 75 MB
still_sunny.png 黄昏 @ t=5s   30 km/h
still_rain.png  降雨 @ t=55s   0 km/h（等灯）
still_night.png 雨夜 @ t=95s  30 km/h
meta.txt        npc_vehicles=28, walkers=25
```

### CARLA 1.0 API 踩坑记录

- **`Vehicle.set_light_state` 不接受 int**：`Position | LowBeam` 位运算结果是
  int，必须用 `carla.VehicleLightState(int)` 包装成 `LightState` 对象，否则
  抛 `Boost.Python.ArgumentError`（不是 `RuntimeError`，捕获时要放宽）
- **`World.get_random_location_from_navigation()` 不稳定**：可能连续返回
  None，行人生成需要带重试（3 次 + 间隔 0.1 s），否则 25 个行人只能生成约 2 个
- **异步模式录制**：相机 `listen` 回调持续更新最新帧，主循环按目标帧率取
  当前帧写 `cv2.VideoWriter`，无需同步模式 tick，行人/交通管理器均正常工作

## 工具链备选与网络限制

- **SUMO netconvert 1.28**（已装入 conda `carla` 环境）：
  `netconvert --osm-files x.osm --opendrive-output x.xodr`，标准
  OSM XML/PBF → OpenDRIVE 的转换通道（其他城市扩展用）
- **本机出口为白名单代理**：GitHub / AWS S3 / gitee / hf-mirror 可达；
  OSM 主 API、Overpass 全部镜像、geofabrik、huggingface 主站被拦
  （统一 156 字节 nginx 406）。OSM 数据需从 GitHub 开源衍生数据集等
  可达渠道获取（深圳案例见 [shenzhen-road-network.md](shenzhen-road-network.md)）

## 与 AIRobotSim 的联动状态

- CARLA 环境安装、验证、两类实验管线已跑通，可作为"主要运行测试环境"使用
- 已完成：真实 3DGS 重建原生接入验证（[real-gs-integration.md](real-gs-integration.md)）；
  深圳路网运行时加载（[shenzhen-road-network.md](shenzhen-road-network.md)）；
  七个 demo 视频（[demo-videos.md](demo-videos.md)）
- 待做：把 `sensors/` 相机模型接入 CARLA 图像做对照验证；
  用 CARLA 传感器数据评测 `algorithms/` 导航/SLAM 算法
