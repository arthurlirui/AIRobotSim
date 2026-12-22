# SimReady 调研与 simready/ 模块设计

> 调研日期：2026-11-21。状态：模块已实现并通过测试（`tests/test_simready.py` 8 passed），
> demo 已验证（`python simready/demo_drop_test.py`）。

## 1. SimReady 是什么

NVIDIA **SimReady** 是基于 OpenUSD 的"仿真就绪"资产标准与生态：让 3D 资产自带
仿真所需的全部属性——碰撞几何、质量/惯性、关节与驱动、摩擦/恢复系数、语义标注
（Wikidata 分类）、材质——并按用途打包成可验证的 *profile*。它在 AOUSD（OpenUSD
标准化联盟）规范之上叠加行业垂直要求，由 NVIDIA 发起、未来纳入 AOUSD 治理。

三层结构（profile → feature/capability → requirement）：

- **Requirement**：单条 USD 层面的检查（单位、材质、物理属性）
- **Feature / Capability**：一组 requirement 达成的仿真能力，如 `FET005_Grasp`、
  `CAP000_Core.MuJoCo`（带版本号，可声明依赖）
- **Profile**：面向资产类型的能力包，如 `Robotics-Prop@4.0.0`、`Robot-Body@4.0.0`

### 生态组成

| 组件 | 位置 | 说明 |
|---|---|---|
| SimReady Foundation | github.com/NVIDIA/simready-foundation | 规范仓库：profiles TOML、authoring guide、验证样例、agent skills；**Apache-2.0** |
| SimReady Central | HF Space `nvidia/simready-central` | 开放资产库门户 |
| 资产数据集 | HF `nvidia/simready-assets` | ~2575 个资产、~472 GB，**CC-BY-4.0**，下载量 170 万+ |
| 验证器 | HF Space `nvidia/simready-validator` + `simready-validate` CLI（PyPI） | 资产按 profile 校验 |
| SDK | `simready-oem-sdk`（OEM 分发渠道，不在公共 PyPI） | 打包/上架工具链 |

### 对 AIRobotSim 最关键的发现

1. **MuJoCo 是一等运行时**。Foundation 分 core/isaac/**newton**/sensors/aif 五个
   tier，且每个示例 prop 都带 `runnables/physics/mujoco.usd`（还有 newton/physx），
   内含 MuJoCo 专属提示：`mjc:inertia="convex"`、`mjc:group`、`mjc:maxhullvert`。
   验证报告按 runtime 分别记录（本资产 `CAP000_Core.MuJoCo` 通过）。
2. **只需 usd-core（pxr）即可消费**：不需要 Isaac Sim / Kit。解析、属性提取、
   MuJoCo 桥接在纯 Python 3.12 环境即可完成。
3. **Foundation 要求 Python >=3.12,<3.13** —— 与本仓库 rtg132 (3.12.13) 完全一致。

## 2. 能否作为子模块？

**结论：可以，推荐挂载到 `external/simready-foundation`，但按需取用。**

| 维度 | 评估 |
|---|---|
| 许可 | 仓库 Apache-2.0；示例资产多为 CC-BY-4.0（逐资产标注），对内部使用和再分发都友好 |
| 体积 | Git LFS 内容实测 **1.89 GB**（828 个 LFS 对象，含 sample_content 全部 USD/贴图）|
| 依赖 | Git LFS（本机已有 3.4.0）+ Python 3.12（rtg132 满足）+ `simready-validate` 等 pip 包 |
| 拉取 | GitHub HTTPS 需走 Clash 代理（127.0.0.1:7897），2 GB LFS 首次拉取较慢 |

建议的挂载方式（**尚未执行**，需要时运行）：

```bash
git submodule add https://github.com/NVIDIA/simready-foundation.git external/simready-foundation
# 首次检出（含 LFS）：
cd external/simready-foundation && git lfs pull
```

理由与权衡：

- **挂**：拿全 profiles TOML + authoring guide + 全部示例资产，`simready-validate`
  CLI 需要 repo 内的 profile 定义（`--project-config sample_content/project_config.toml`），
  后续做资产校验管线时必须有它。
- **不挂全量也能干活**：本模块的解析/桥接只依赖 `usd-core`（已加入 environment.yml），
  demo 资产已按规范拷贝到 `assets/external/simready/`（2.8 MB，带 NOTICE 溯源）。
  若后续只需要零散资产，也可从 HF `nvidia/simready-assets` 单独下载。
- **风险**：Foundation 处于快速迭代期（2026.10.0 起采用 Foundations 2.0 CAP/FET
  合同模型，老库读不了新目录），子模块应锁定 commit 而非追 main。

## 3. simready/ 模块设计

```
simready/
├── adapter.py        # SimReadyAsset 解析：USD -> SimReadyProp 结构化记录
├── mujoco_bridge.py  # SimReadyProp -> MJCF（authored 物理原样保留）+ drop test
└── demo_drop_test.py # 端到端 demo CLI
assets/external/simready/          # 示例资产（alcohol_a01，CC-BY-4.0，含 NOTICE）
tests/test_simready.py             # 8 个回归测试
```

### adapter：双 stage 解析

SimReady prop 的属性分布在两处，解析时**两个 stage 都扫**（先到先得）：

- **接口文件** `sm_*.usd`：身份元数据（profile/license/语义标注）、刚体
  （`pxr:usd:physics_mass/com/inertia`）、物理材质（密度/摩擦/恢复系数）
- **MuJoCo runnable** `runnables/physics/mujoco.usd`：`mjc:*` 提示与
  `physics:approximation`、`physics:mass`——藏在 **instanceable prototype** 内部
  （`stage.GetPrototypes()`），普通 Traverse 看不到

几何（Mesh）同样在 prototype 里；网格顶点经 instance 的 localToWorld 变换到
body frame，多边形做扇形三角化。

### mujoco_bridge：保真合同

MJCF 显式写 `<inertial>`：mass / COM / fullinertia 全部来自 USD authored 值
（USD 的 (diagonal, principalAxes) 旋成完整张量后，MuJoCo fullinertia 直接
接收该张量的 6 个独立分量——它是张量本身而非"符号相反的惯量积"；principal
axes 只用于惯性，不施加到 mesh geom：顶点已在 COM/机体坐标系中）。摩擦映射：
MuJoCo sliding := USD static friction。凸包碰撞
按 SimReady 提示交给 MuJoCo（等价 `mjc:inertia="convex"`）。

drop test 的 settle 判据用**位姿稳定性**（50 步窗口内位置漂移 < 1 mm）而非速度：
凸包立在刚性平面上时接触求解器会有 µm 级微摇摆的速度伪影，位置则完全静止。
freejoint 加 0.02 阻尼 + `implicitfast` 积分器排掉数值抖动（远低于物理量级，
docstring 已注明）。

### 验证结果（alcohol_a01, profile Prop-Robotics-Neutral）

```
mass   authored 0.278832 kg -> MuJoCo resolved 0.278832 kg   rel err 1.7e-08
Ixx/Iyy/Izz                     rel err 3.2e-09 / 8.9e-10 / 2.7e-09
drop: 0.5 m 自由落体 -> 316 步后直立静置，COM z = 0.0795 m
       （解析期望 半瓶高0.0775 + COM偏移0.0024 ≈ 0.080 m，吻合）
```

## 4. 后续路线

1. **资产校验管线**：挂子模块后接 `simready-validate` CLI（profile TOML 来自
   Foundation repo），在资产入库前跑校验。
2. **HF 资产同步工具**：按语义标签（`semantics:labels:wikidata_class`）从
   `nvidia/simready-assets` 检索/下载 props，喂给 manipulation 任务生成器。
3. **机器人 profile**：Robot-Body 资产（UR10、Robotiq 夹爪等自带 `mjcf/` 源文件）
   -> 与 `design/` 模块的 URDF 编译器对接。
4. **多后端**：newton runnable 已就位，Newton 后端可用同一 adapter 消费。
5. **场景组装**：把多个 props 组装进 `rl/` 的任务场景（桌面抓取、货架补货），
   语义标注直接用于 reward/观测构造。

## 参考

- Foundation repo: https://github.com/NVIDIA/simready-foundation （docs: nvidia.github.io/simready-foundation）
- SimReady Central: https://huggingface.co/spaces/nvidia/simready-central
- 资产数据集: https://huggingface.co/datasets/nvidia/simready-assets （CC-BY-4.0）
- 术语表: https://www.nvidia.com/en-us/glossary/simready/
- 抓放置实操: https://huggingface.co/blog/nvidia/simready-assets-robot-pick-and-place
