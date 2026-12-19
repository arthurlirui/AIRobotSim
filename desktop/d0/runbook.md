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

### 结论（2026-12-15，部分通过，构建环节被外部凭据阻塞）

1. **源码克隆 ✅**：`git clone --depth 1 -b 1.0` 至 `~/tools/carla-src`
   （tag `1.0`，commit `3ea1661`）。CARLA 1.0 **不再用 git submodule** ——
   UE 5.8 fork 由 `CarlaSetup.sh` 下载（上方命令需按此修正，见
   [build_carla_d0.sh](build_carla_d0.sh)）。
2. **插件注入 ✅（不变式成立）**：6 个 AIR* 插件已拷入
   `Unreal/CarlaUnreal/Plugins/`（注意 1.0 的 UE 工程目录是
   `Unreal/CarlaUnreal`，非 0.9.x 的 `Unreal/CarlaUE4`）；
   `git status` 确认上游零改动、自研全部为新增未跟踪目录。
3. **内容包 ✅**：bitbucket `carla-content`（`ue58-dev-carla` 分支，57 万
   文件）已克隆；NVIDIA DLSS SDK 已克隆至 `~/SDKs/DLSS`。
4. **⚠️ 引擎构建被硬阻塞（需用户动作）**：CARLA 的 UE 5.8 fork
   （`CarlaUnreal/UnrealEngine`，`ue58-dev-carla` 分支）是 **Epic 私有仓库**
   ——必须把 GitHub 账号绑定 Epic Games 并接受组织邀请后才能克隆
   （`Docs/build_faq.md` 明确此要求；本机 `arthurlirui` 凭据无法访问，
   匿名/已存凭据均 404）。**解除阻塞后运行
   `bash desktop/d0/build_carla_d0.sh` 完成 D0-1 剩余验证**
   （`AIR* started (D0 skeleton)` × 6 + 打包启动）。
   另：本箱无免密 sudo，apt 缺 `libxml2-dev` / `libnss3-dev`（`git-lfs`
   已用 conda-forge 装好）；UE 工具链（clang）由引擎 `Setup.sh` 自行下载，
   不需要 sudo——上述两个 dev 包预期仅在个别模块需要，构建报错时再补。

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

### 结论（2026-12-15，静态评估完成，运行时实测待 D0-1 解阻塞）

1. **UE 5.8 支持 ✅（官方声明）**：XGRIDS 官网明示 "V1.0.0 及之后版本
   支持 UE 5.4~UE 5.8"；插件按引擎版本分别构建（5.4/5.5/5.6/5.7/5.8
   各取对应包），Windows / Linux 双平台。当前文档版本 v3.6.0。
2. **Linux 源码构建引擎可用性 ✅（文档级）**：官方 `03-quickstart-linux`
   指南覆盖 **源码构建引擎** 与 Installed Build 两种宿主，并给出
   RunUAT 打包流程——CARLA 定制构建属"源码构建引擎"类目，官方路径存在。
3. **Free 版功能边界 ✅**：多格式加载（LCC/LCC2/SOG/SPZ/PLY）、LoD、
   深度与景深、**碰撞**、NavMesh、VR、nDisplay、Cesium 均在 Free 版
   （本机 `~/tools/3dgs-unreal-example` 示例工程即按 Free 版设计）。
4. **⚠️ 插件包获取需用户动作**：GitHub release 资产停留在 v0.9.0
   （UE 5.1–5.5 旧版）；新版仅经 XGRIDS 开发者中心
   （`developer.xgrids.com/#/download`）分发，**下载需注册/登录账号**
   （前端 download 页对未登录跳转 `/login`）。需下载：
   **LCC4Unreal v3.6.0（或 ≥3.3.1）· UE 5.8 · Linux** 包，解压至
   `~/tools/carla-src/Unreal/CarlaUnreal/Plugins/LCC4Unreal/`。
5. **运行时实测（R1 本体验证）仍待 D0-1 引擎构建完成后执行**——
   本项不改变风险等级。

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

### 结论（2026-12-15，❌ URDF Importer 已从 CARLA 1.0 移除 → 降级决策）

1. **源码级核验 ❌**：CARLA 1.0 全树（源码 + 插件 + PythonAPI + 文档）
   **零 URDF 引用**。插件清单仅 5 个：`Carla` / `CarlaTools` /
   `CarlaExporter` / `StreetMap` / `CarlaDigitalTwinsTool`——
   0.9.x 时代的 URDF Importer 未带入 1.0。Shipping 包内插件二进制同样
   无 URDF 模块。**"CARLA 自带 URDF Importer" 的旧假设作废**。
2. **官方替代通道**：CARLA 1.0 的骨骼级控制走 **walker skeleton API**
   （`Docs/tuto_walker_skeletons.md`：Python API 直接设骨骼姿态，
   统一 `crl_*` 骨骼命名）——印证"机器人 = 普通 UE 骨骼资产 + API 驱动"
   是 1.0 的官方姿态。
3. **降级决策（采纳第 2 顺位的离线管线变体）**：D2 设计中 Python 内核
   本就是**位姿权威**（`AIRBridge.joint_angles` → UE 骨骼变换），
   运行时 URDF 导入并非必需——只需**一次性** URDF → SkeletalMesh 转换：
   - 首选：Blender URDF 导入插件 → FBX → UE 导入 SkeletalMesh
     （不依赖 CARLA 包内插件，产物可直接进 CARLA 工程）；
   - 备选：UE5 上游 URDFImporter 插件在**任意 stock UE 5.8 编辑器**里
     转换（同样不进 CARLA 构建）。
   骨骼命名约定经转换脚本对齐 URDF 关节名，保证内核 `joint_angles`
   dict 直接映射。`AIRRoboticsPlugin` 的设计不变，仅资产管线调整。

4. **✅ 管线已实现并验证（2026-12-15）**：`desktop/tools/urdf_to_fbx.py`
   （Blender 5.2 headless，本机 `~/bin/blender`）——零位姿 FK 建骨骼链
   （骨骼名 = link 名）+ `<collision>` 代理网格蒙皮 + FBX 导出 + 关节映射
   sidecar JSON（joint → child bone + axis + limits，供
   `AIRRoboticsPlugin` 消费）。Go2 实测：42 骨骼 / 12 驱动关节 / 27 碰撞
   代理，`FL_hip_joint` 等映射与真实限位一致。Go2 URDF 已补入
   `assets/external/unitree_ros/robots/go2_description/`（本机原先缺失）。
   UE 侧导入 SkeletalMesh 的最终验证随 D0-1 引擎构建后进行。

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

### 结论（2026-12-15，⚠️ 文档级支持成立，风险表 R2 前提过时）

1. **CARLA 1.0 官方已文档化 Windows 源码构建**：源码树内含
   `CarlaSetup.bat` 与完整 `Docs/build_windows_ue5.md`（VS2022 +
   MSVC v14.38 / v14.44.35211+、`.vsconfig` 一键导入工具集、
   Windows Developer Mode、约 225 GB 磁盘）——**风险表 R2 的旧前提
   "服务端官方只在 Linux 构建" 对 1.0 不再成立**（那是 0.9.x 的情况）。
2. **证据边界**：CI（`Jenkinsfile`）仅 `ubuntu_22_04` 一档，无 Windows
   流水线；Windows 路径的官方验证信号只有文档与脚本本身。真机实测
   需 Windows + VS2022 环境（本 Linux 箱无法执行）。
3. **同一硬前提**：Windows 构建同样需要 GitHub 账号绑定 Epic Games
   （私有 UE fork）——与 D0-1 阻塞项相同。
4. **决策**：Windows 发行版**升级为 D4 计划项**（原为"视探针结论"），
   发行前必须在真 Windows 机器上完成一次冒烟构建 + 打包启动；WSL2
   路径降级为用户侧备选而非主路线。

---

## D0 出口条件

四项实验全部产出书面结论（本文件补记结论栏 + 必要时在
[docs/ue-desktop-design.md](../../docs/ue-desktop-design.md) §11 风险表
更新状态）→ D1 开工：

| # | 实验 | 结论 | 日期 |
| --- | --- | --- | --- |
| D0-1 | 源码构建 + 插件注入 | ⚠️ 克隆/注入/内容/DLSS ✅；引擎构建待 Epic 绑定（用户动作） | 2026-12-15 |
| D0-2 | LCC × CARLA 兼容性 | ⚠️ 静态评估 ✅（官方支持 UE5.8 + Linux 源码构建引擎）；插件包下载需 XGRIDS 账号（用户动作）；运行时实测待 D0-1 | 2026-12-15 |
| D0-3 | URDF Importer 核验 | ❌ 1.0 已移除 URDF Importer → 决策：离线 URDF→SkeletalMesh 管线（Blender/FBX），内核位姿权威设计不受影响 | 2026-12-15 |
| D0-4 | Windows 构建探针 | ⚠️ 1.0 官方文档化 Windows 构建（R2 前提过时）；无 Windows CI 证据；升级为 D4 计划项 + 真机冒烟门禁 | 2026-12-15 |

## 待用户动作清单（解除 D0 剩余阻塞）

1. **GitHub 账号绑定 Epic Games**（解除 D0-1 引擎构建 + D0-4）：
   按 <https://www.unrealengine.com/ue-on-github> 绑定
   （账号 `arthurlirui` 或专用账号均可），接受 Epic Games 组织邀请；
   之后重跑 `bash desktop/d0/build_carla_d0.sh`。
2. **注册 XGRIDS 开发者账号**（解除 D0-2 插件下载）：
   `developer.xgrids.com` 注册 → 下载页选 **LCC for UE · UE 5.8 ·
   Linux**（v3.6.0 或 ≥3.3.1）→ 解压至
   `~/tools/carla-src/Unreal/CarlaUnreal/Plugins/LCC4Unreal/`。
