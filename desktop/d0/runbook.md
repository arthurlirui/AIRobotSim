# Phase D0 实验手册 — Linux 箱（Ubuntu 24.04 + RTX 5090）

> 目标：开工 D1 前消除四个硬风险，每项产出书面结论（成功路径或降级决策）。
> 环境：`~/tools/Carla-1.0-Linux-Shipping/`（已装）、conda `carla`（Python 3.12）
> ——见 [docs/carla-setup.md](../../docs/carla-setup.md)。
> 本手册在仓库的 `desktop/` 工作区就位后执行（AIR* 插件骨架已提交）。

---

## D0-1 CARLA 1.0 源码构建 + AIR* 插件注入 + rebase 流程

**问题**：桌面端需要定制 CARLA（塞进 AIR* 插件），必须验证源码构建可行、
且自研代码能以插件形式进入构建而不动上游目录。

```bash
# 1. 拉取 CARLA 1.0 源码（GitHub 白名单可达）
git clone --depth 1 -b 1.0 https://github.com/carla-simulator/carla.git ~/tools/carla-src
cd ~/tools/carla-src
git submodule update --init --recursive   # UE5 内容较大，磁盘预留 ~200GB

# 2. 注入 AIR 插件骨架（本仓库）
mkdir -p Unreal/CarlaUE4/Plugins
cp -r <本仓库>/desktop/Unreal/Plugins/AIR* Unreal/CarlaUE4/Plugins/
# CarlaUE4.uproject 无需改动——UE 自动发现 Plugins/ 目录

# 3. 构建（首次约 1–2 小时）
./Update.sh && make launch   # 或 make PythonAPI && ./CarlaUE4.sh -game
```

**通过判据**：
- [ ] `make launch` 打开编辑器，Output Log 出现六条 `AIR* started (D0 skeleton)`；
- [ ] 打包版可启动：`make package` 产物能 `./CarlaUE4.sh -game` 跑起来；
- [ ] `git diff --stat` 确认上游文件零改动（全部新增在 `Plugins/AIR*`）。

**失败降级**：插件被 UBT 拒绝（API 变化）→ 逐插件修骨架（预期小改）；
构建资源不足 → 只构建 `AIRSplatPlugin + AIRBridgePlugin` 两个先导插件。

---

## D0-2 LCC4Unreal 在 CARLA 构建中的加载实测 ⚠️ 最高风险

**问题**：LCC 发行包针对 Epic 官方引擎编译；官方功能清单声明
"CARLA Simulator 支持"，但 CARLA 是定制引擎构建——必须实测。

```bash
# 1. 下载 LCC UE 5.8 版插件（docs.xgrids.cn → 下载 → 5.8）
#    解压到 CarlaUE4/Plugins/LCC4Unreal/
# 2. 编辑器内验证：
#    - Window → Plugins → LCC4Unreal 是否 Enabled 且无编译错误
#    - 用 APlyActor 加载一段真实 3DGS .ply（仓库 assets/ 或 real-gs 样例）
#      观察：渲染、深度输出（View Mode → 单帧深度）、碰撞生成
# 3. 运行时验证：打包版加载同一 .ply（注意打包配置要把模型目录加入 pak）
```

**通过判据**：
- [ ] 插件在 CARLA 1.0 构建中加载且 `APlyActor` 渲染出 3DGS 场景；
- [ ] 深度输出可用（LCC2 管线）——传感器遮挡第一层近似的前提；
- [ ] （专业版）PLY 碰撞网格生成成功，机器人足端可与之碰撞。

**失败降级顺序**（写入结论后按序执行）：
1. 联系 XGRIDS 定制适配（文档明示该通道存在）；
2. 降级开源 3DGS 光栅化后端（中小场景 `.ply`，`SplatBackend` 抽象层
   无需改动其余代码）；
3. Mesh 兜底管线（内核 `GaussianMeshExtractor` → StaticMesh，永远可用）。

---

## D0-3 URDF Importer 在 CARLA 1.0 包内的可用性

**问题**：`AIRRoboticsPlugin` 依赖 URDF → SkeletalMesh 通道；CARLA 自
0.9.12 起自带 URDF Importer，1.0 是否保留需核验。

```bash
# 1. 编辑器内：Window → Plugins 搜 URDF / Import —— 确认插件存在且启用
# 2. 导入真实 URDF（本仓库 assets/external/unitree_ros）：
#    go2_description/urdf/go2_description.urdf → 生成 SkeletalMesh + 物理资产
# 3. 拖入关卡，手动摆 pose 验证骨骼链完整（12 DOF，关节名与 URDF 一致）
```

**通过判据**：
- [ ] Go2 URDF 导出 SkeletalMesh，12 个关节逐一可动；
- [ ] 关节命名与 URDF 一致（内核 `joint_angles` dict 直接映射的前提）。

**失败降级**：URDF Importer 缺失 → 用 UE5 官方 URDFImporter 上游插件
（github.com/ue4plugins/URDFImporter 或 CARLA 源码树内拷贝）替代；
再不行走 Blender URDF→FBX 离线管线（一次性转换，牺牲自动性）。

---

## D0-4 Windows 源码构建可行性探针

**问题**：CARLA 服务端官方只在 Linux 构建；Windows 发行版的承诺与否
取决于本探针。

```powershell
# Windows + VS2022 + Windows SDK：
git clone --depth 1 -b 1.0 https://github.com/carla-simulator/carla.git
# 按 CARLA 文档 Windows 构建节走一遍（Update.bat → make launch）
```

**结论模板**（三选一写入文档）：
- ✅ 可构建 → Windows 发行版纳入 D4 验收；
- ⚠️ 可构建但缺功能（如 ROS2）→ Windows 版按功能裁剪发行；
- ❌ 不可构建 → Windows 用户走 WSL2 + GPU 半虚拟化（CARLA 官方 WSL
  路径）或路线 C 远程渲染，写入 README 发行说明。

---

## D0 出口条件

四项实验全部产出书面结论（本文件补记结论栏 + 必要时在
[docs/ue-desktop-design.md](../../docs/ue-desktop-design.md) §11 风险表
更新状态）→ D1 开工：

| # | 实验 | 结论 | 日期 |
| --- | --- | --- | --- |
| D0-1 | 源码构建 + 插件注入 | _待执行_ | |
| D0-2 | LCC × CARLA 兼容性 | _待执行_ | |
| D0-3 | URDF Importer 核验 | _待执行_ | |
| D0-4 | Windows 构建探针 | _待执行_ | |
