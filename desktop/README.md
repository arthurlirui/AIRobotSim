# AIRobotSim Desktop — 桌面端工作区（Phase D0）

> 桌面端软件系统的工程底座：以 CARLA 1.0（UE 5.8）fork 为宿主（路线 B），
> Python 内核保留为伴生进程与仿真权威。总体设计见
> [docs/ue-desktop-design.md](../docs/ue-desktop-design.md)。

## 目录结构

```
desktop/
  proto/
    airsim_bridge.proto        AIRBridge 帧同步协议（权威定义）
  kernel/
    airsim_bridge/             Python 映射层（payload dict ↔ proto）
      airsim_bridge_pb2.py       生成代码（protoc 产物，随仓库提交）
      mapping.py                 编码/解码 + None 语义（_finite 对齐）
    run_kernel.py              D0 冒烟入口：SimSession → 信封流
    demo_config.json           冒烟场景配置（wheeled + 导航 + 通信）
  Unreal/
    Plugins/                   6 个自研 UE 插件骨架（D0-1 在 CARLA 树内编译验证）
      AIRSplatPlugin/            3DGS 多后端：IAIRSplatBackend + Router
      AIRBridgePlugin/           内核 RPC 桥（消费 airsim_bridge.proto）
      AIRRoboticsPlugin/         URDF 机器人 Actor + 内核位姿驱动
      AIRCommPlugin/             通信链路 / RF 覆盖可视化
      AIRTwinPlugin/             TwinWorld 镜像 + CityKPI HUD
      AIRConsolePlugin/          桌面 UI + 远程 WS 服务
  d0/
    runbook.md                 Linux 箱 D0-1..D0-4 实验手册（含 2026-12-15 执行结论）
    build_carla_d0.sh          D0-1 构建驱动（Epic 绑定解除后执行）
  tools/
    urdf_to_fbx.py             URDF → FBX SkeletalMesh 离线管线（D0-3 决策落地：
                               CARLA 1.0 已移除 URDF Importer；Blender headless
                               骨骼链 + collision 代理网格 + 关节映射 sidecar JSON）
```

## AIRBridge 协议

`proto/airsim_bridge.proto` 是桌面端内核 ↔ UE 帧同步的**权威契约**，
逐字段对齐 `server/app.py` 的 WebSocket 消息（create / step / pause /
reset）与 `server/payloads.py` 的帧负载，并在 `RobotSnapshot` 上为 UE
骨骼驱动补充 `joint_angles / foot_positions / foot_contacts`（与
`robots.robot_base.RobotState` 同构）。关键语义：

- **None 折叠**：`payloads._finite` 把 NaN/Inf 折叠为 None → 协议用
  proto3 `optional` 显式存在性，解码侧缺省即还原 None；
- **弱类型字典**（city detail / 算法指标 / KPI / twin_sync）暂用
  `google.protobuf.Struct`，D1 起按需强类型化；
- **传输层无关**：信封 `BridgeMessage` 可走 gRPC、WebSocket 二进制帧，
  或 D0 冒烟的长度前缀管道流。

### 重新生成 pb2

```bash
py -m pip install grpcio-tools   # 一次性
cd desktop && py -m grpc_tools.protoc -I proto \
    --python_out=kernel/airsim_bridge \
    --grpc_python_out=kernel/airsim_bridge \
    proto/airsim_bridge.proto
```

### 冒烟运行（D0 内核侧端到端）

```bash
py desktop/kernel/run_kernel.py --config desktop/kernel/demo_config.json --frames 5
# stderr: emitted 1 created + 5 frame envelope(s), N bytes
# stdout: 长度前缀二进制信封流（uint32 小端长度 + BridgeMessage 字节）
```

### 契约测试

`tests/test_bridge_proto.py`（已并入 `python -m tests.run_all`）：
合成帧往返、NaN/Inf→None 语义、D1 骨骼字段保真、created/command 往返、
真实 `SimSession` 集成（step 一帧全负载经桥与 WS JSON 契约一致）。

## 分工边界（不变式）

| 权威 | 归属 |
| --- | --- |
| 仿真步进 / 机器人动力学 / 步态 / 碰撞 / 交互事件 | Python 内核（`simlab.World`） |
| 城市几何查询（高度 / 碰撞 / LOS / 激光求交） | 内核 `citymap.citymap_api` |
| 信道 / 网络物理模型 | 内核 `comm/`（UE 只可视化 + 可选 LOS 加速） |
| 渲染 / 交互 / 传感器成像 / 交通宿主（D2 起 Layer 2） | UE（CARLA fork） |

## 下一步

D0 四项实验静态结论已出（见 [d0/runbook.md](d0/runbook.md) 结论栏，2026-12-15）：
URDF Importer 移除 → 离线管线已落地（`tools/urdf_to_fbx.py`，Go2 实测通过）；
Windows 构建官方文档化（R2 降级）。剩余两项待用户动作后自动推进：

1. **GitHub 绑定 Epic Games**（[ue-on-github](https://www.unrealengine.com/ue-on-github)）
   → 跑 `bash d0/build_carla_d0.sh` 完成 D0-1 引擎构建与 AIR* 插件编译验证；
2. **注册 XGRIDS 开发者账号** → 下载 LCC4Unreal UE 5.8 Linux 插件包
   → 完成 D0-2 运行时实测。

两项完成后进入 D1（LCC 后端接入 + 白模/OpenDRIVE 进 CARLA +
AIRBridge 帧同步跑通）。
