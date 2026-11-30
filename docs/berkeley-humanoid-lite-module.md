# AIRobotSim · Berkeley Humanoid Lite 模块设计

> 状态：已实现（2026-11-30）
> 范围：将 UC Berkeley 开源低成本人形机器人 **Berkeley Humanoid Lite**（BHL）套件集成为平台的第四种足式机器人模块，含真实运动学模型、行走 demo、动画数据与演示视频。

---

## 1. 套件背景（调研结论）

**Berkeley Humanoid Lite** 是 UC Berkeley Hybrid Robotics 组（Koushil Sreenath 实验室）发布的开源、低成本、可 3D 打印人形机器人套件。

| 项目 | 内容 |
|---|---|
| 官方仓库 | https://github.com/HybridRobotics/berkeley-humanoid-lite （MIT，代码） |
| 资产仓库 | berkeley-humanoid-lite-assets（URDF/MJCF/USD，CC BY-SA 4.0） |
| 论文 | "Demonstrating Berkeley Humanoid Lite"（arXiv:2504.17249，RSS 2025） |
| 本地副本 | `external/berkeley-humanoid-lite`（git submodule） |

**硬件规格**（论文 / 官方 URDF）：

- **22 自由度**：腿部 12（每腿 6：hip roll/yaw/pitch + knee + ankle pitch/roll）+ 手臂 10（每臂 5）+ 2 夹爪
- **尺寸 / 重量**：站立 0.8 m；整机（含臂）16.33 kg，双足运动构型（无臂）11.34 kg
- **成本**：< $5,000（BOM ≈ $4,312 美元价）
- **执行器**：自研 3D 打印摆线减速器模块——腿部 10× "6512"（MAD M6C12 150KV BLDC）+ 臂部 12× "5010"，每关节 ST B-G431B-ESC1 驱动板 + AS5600 磁编码器
- **传感 / 计算**：BNO085 IMU；Intel N95 迷你主机；4× 1 Mbps CAN 总线，250 Hz 关节控制，RL 策略 25 Hz 板载推理
- **训练框架**：Isaac Lab + rsl_rl（PPO 速度跟踪策略），MuJoCo sim2sim 验证，零样本迁移到实机

## 2. 模块设计

### 2.1 代码位置

```
robots/berkeley_humanoid_lite.py   BerkeleyHumanoidLite(LeggedRobot) + KIT_INFO
external/berkeley-humanoid-lite/    上游官方仓库（git submodule，参考实现）
tests/generate_bhl_demo.py          demo 生成器（仿真 → 动画数据 → 视频）
tests/test_robots.py                模块测试（创建 / FK-IK / 行走）
assets/animation_data_bhl.json      10 fps 紧凑动画数据（preview.html 用）
assets/demo_berkeley_humanoid_lite.mp4   720p H.264 演示视频（10 s / 30 fps）
assets/screenshot_humanoid_lite.png      视频海报帧
```

### 2.2 运动学建模（对齐官方 URDF）

从官方 `berkeley_humanoid_lite_biped.urdf` 零位 FK 提取真实几何：

| 参数 | 值 | 来源 |
|---|---|---|
| 髋宽（hip roll 横向偏移） | 0.16 m | hip roll joint origin `(±0.029, ±0.08, 0.5426)` |
| 大腿（hip→knee） | 0.15 m | 零位 z：0.45 → 0.30 |
| 小腿（knee→ankle） | 0.16 m | 零位 z：0.30 → 0.14 |
| 踝→足底 | ≈0.08 m | ankle_roll link + 足碰撞盒 |
| hip yaw 限位 | L(-0.98, +0.59) / R(-0.59, +0.98) rad | URDF joint limit |
| hip pitch 限位 | (-1.90, +0.98) rad | URDF joint limit |
| knee 限位 | (0, 2.44) rad | URDF joint limit |

**简化约定**（与 `Biped`/G1 的处理一致）：6-DoF 腿简化为基类解析 IK 支持的 3-DoF 链（hip yaw + hip pitch + knee），踝关节段（0.08 m）折叠进小腿连杆（`shank_length = 0.16 + 0.08`），"足端"即足底。

**站姿**：髋（pitch 中心）名义高度 0.36 m（`base_height 0.45 - hip_drop 0.09`），大腿+小腿 0.39 m → 站立膝屈约 47°，对应实机的屈膝 ready 姿态而非零位（零位直腿时足底悬空 0.06 m，不可达地面）。

### 2.3 Demo 设计

- **场景**：seed=42 程序化 3DGS 地形（与主 demo 一致），脚本自动扫描 splat 覆盖、坡度最小的行走走廊（起点 `(0.8, -1.2)`，沿 +X 坡度 ≈0.23）
- **步态**：`STATIC_WALK` 静态双足步态；`stride 0.12 m ≈ speed 0.12 m/s × cycle 1.2 s`（步长与前进速度运动学一致）
- **地形自适应**：支撑足足端贴合地形高度，摆动足落地段吸附地面（复用 `MotionController`）
- **产物**：
  1. 60 帧 @10 fps 紧凑动画数据注入 `assets/preview.html`（新增「人形 BHL」标签页，含躯干渲染）+ 独立 JSON
  2. 300 帧 @30 fps 720p H.264 视频（matplotlib 3D 离线渲染 + imageio-ffmpeg 管道编码，含 HUD：套件规格 / 步态参数 / 支撑足 / 行进距离）

### 2.4 复现命令

```bash
# 完整 demo（仿真 + preview 数据 + 视频）
python tests/generate_bhl_demo.py

# 仅仿真与 preview 数据
python tests/generate_bhl_demo.py --skip-video

# 模块测试
python -m tests.test_robots
```

依赖：`numpy / matplotlib / imageio-ffmpeg / scipy`（omnix conda 环境已装）。

## 3. 与平台的衔接

- `robots/__init__.py` 导出 `BerkeleyHumanoidLite` 与 `KIT_INFO`
- `LeggedRobot.leg_link_positions()`（本次新增）：返回腿部运动链世界坐标（髋/膝/足），供渲染与视频使用，对所有足式机器人可用
- `preview.html`：`humanoid_lite` 与 `biped` 共用躯干渲染分支（BHL 球体 0.055 / 躯干 0.22，匹配 0.8 m 身高）
- 上游官方仓库以 submodule 引入，后续可衔接其 Isaac Lab RL 策略 / MuJoCo sim2sim 流程作为策略层扩展（见 `rl/` 模块设计）

## 4. 已知边界

- 3-DoF 腿简化不含 hip roll / ankle，侧向稳定与足底姿态不建模（与 G1 模块同级简化）
- `is_stable()` 对双足返回 False（支撑域为线段，凸包 <3 点），与既有 `Biped` 行为一致
- 平台为运动学仿真（无动力学），实机 RL 策略需经上游 Isaac Lab 工具链训练后接入
