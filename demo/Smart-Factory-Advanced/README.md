# Smart Factory Twin · 智慧工厂数字孪生 Demo

基于 **Three.js / WebGL** 的智慧工厂三维演示，是 AIRobotSim 平台的先进版本演示之一：把
[Robot-Arm-Simulator](../Robot-Arm-Simulator) 的**六轴机械臂仿真模块直接集成为工厂系统组件**，
在一条完整的产线—物流闭环里运行 FK/IK 算法。

![overview](docs/screenshots/desktop-overview.png)

---

## 亮点

1. **机械臂模块集成**：`src/robot/` 与 `src/kinematics/` 直接复用机械臂 demo 的六轴模型、
   正运动学链与阻尼最小二乘逆解。两台机械臂作为 **CELL A / CELL B 工作单元** 嵌入工厂，
   启动时离线求解全部关键帧（approach / pick / place），运行时以关节空间插值回放——
   与真实产线“离线编程 + 现场执行”的工作流一致。仪表盘实时显示 IK 迭代次数与位置误差。
2. **完整生产闭环**：上游加工机 → 传送带缓存队列 → 机械臂抓取 → 成品料架 →
   **AGV 环线物流**（4 台、双箱叠放、到站减速—对接—装卸）→ 仓库月台入库，
   全程料箱生命周期连续可追踪。
3. **生产监控仪表盘**：产量 / 出货 / 节拍 / OEE（可用率）/ 告警流，
   单元级遥测（J1–J6 关节角、夹爪状态、队列深度、IK 求解统计）。
4. **故障演练**：`INJECT FAULT` 注入 CELL B 设备故障——产线急停、状态塔灯转红、
   仪表盘弹出告警、OEE 下降；`REPAIR ALL` 恢复生产。
5. **渲染优化实践**：继承自 Smart-Factory 参考工程的 **InstancedMesh vs 独立 Mesh**
   一键对比（200–5000 实例实时重建），配合 FPS / Draw Calls / 三角面实时读数。
6. **确定性录制管线**：`?capture=1` 模式下仿真由 `window.__setTime(t)` 以固定步长外部驱动，
   `scripts/capture_shots.cjs` 产出可复现的界面截图。

## 快速开始

```bash
npm run dev          # = node scripts/serve.mjs，默认 http://127.0.0.1:8000
# 或指定端口
PORT=5173 npm run dev
```

生成 README 截图（复用 Robot-Arm-Simulator 的 puppeteer 安装）：

```bash
node scripts/capture_shots.cjs   # -> docs/screenshots/*.png
```

## 操作说明

| 操作 | 说明 |
|------|------|
| 左键拖拽 | 旋转镜头 |
| 右键拖拽 | 平移 |
| 滚轮 | 缩放 |
| INJECT FAULT / REPAIR ALL | CELL B 故障注入与恢复 |
| PARTICLES | 粒子流场开关 |
| INSTANCED / MESHES | 罐区渲染模式切换 |
| 实例数量滑杆 | 200–5000 实时重建罐区 |

## 场景布局

```
                 ┌── CELL A ──┐   ┌── CELL B ──┐
   加工机 M-221 →│ 传送带·机械臂 │ → │ 传送带·机械臂 │
                 └──────┬──────┘   └──────┬──────┘
                        └── AGV 环线（4 台）──┘
   中心：工艺塔 + 储罐环 + 管廊          ↓
   西侧：仓库月台（AGV 入库 ⇄ 出货计数）
```

## 目录结构

```text
Smart-Factory-Advanced/
├── index.html                 # 网页入口（import map → vendor/three）
├── src/
│   ├── main.js                # 组合根：场景、单元、AGV、仪表盘、capture 模式
│   ├── scene.js               # 渲染器 / 相机 / 灯光 / 地面（参考工程改造）
│   ├── factory.js             # 工厂静态场景：工艺塔、罐环、管廊、控制楼、仓库
│   ├── production.js          # 传送带 + 上游加工机（三色状态塔灯）
│   ├── armcell.js             # 机械臂工作单元：IK 离线编程 + 抓放状态机
│   ├── agv.js                 # AGV 环线物流：减速对接、装卸、双箱叠放
│   ├── tankfield.js           # InstancedMesh vs Mesh 罐区（渲染对比）
│   ├── particles.js           # 粒子流 / 状态标记 / 脉冲环（固定种子可复现）
│   ├── dashboard.js           # KPI / 单元遥测 / 告警 HUD
│   ├── robot/                 # ← 复用自 Robot-Arm-Simulator
│   └── kinematics/            # ← 复用自 Robot-Arm-Simulator（FK/IK/矩阵）
├── scripts/
│   ├── serve.mjs              # 本地静态服务
│   └── capture_shots.cjs      # 确定性截图
├── docs/screenshots/          # 界面截图
└── vendor/                    # three.js 0.186（本地自包含，无 CDN）
```

## 技术要点

- **IK 关键帧求解**：工具朝下姿态 `{roll: 0, pitch: 0, yaw: -π/2}`；每个关键帧以
  J1 预旋转指向目标为初值，避免阻尼最小二乘陷入局部极小；验收阈值同机械臂 demo
  （位置误差 ≤ 25mm 或完全收敛）。
- **单元互锁**：料架未清空时机械臂悬停等待（`WAIT STAND`），模拟真实产线节拍互锁。
- **确定性**：`?capture=1` 下所有随机（粒子）由固定种子 LCG 驱动，仿真只依赖
  `__setTime` 的固定步长推进，帧级可复现。

## 与参考工程的关系

- 场景/渲染基础（`scene.js`、`factory.js` 静态部分、`tankfield.js`、`particles.js`）
  改造自 [`demo/Smart-Factory`](../Smart-Factory)（Three.js 智慧工厂可视化参考）。
- 机械臂模块（`robot/`、`kinematics/`）复用自 [`demo/Robot-Arm-Simulator`](../Robot-Arm-Simulator)。

## License

MIT
