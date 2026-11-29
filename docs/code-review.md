# AIRobotSim v1.0.0 完整代码审查报告

> 审查日期：2026-11-29 ｜ 覆盖范围：仓库全部 Python 模块（约 2 万行，21 个顶层包）
> 方法：5 路并行深度审查（core+interaction / robots+control+design / comm /
> sensors+rl+algorithms+simlab / citymap+citylab+server+app），**全部高严重度
> 发现均经实机数值复现**（不是纸面推断），测试套件实际运行核对。
>
> **修复状态（2026-11-29，四批次已落地）**：批次 A（efc3b20）致命小修复
> 8 项——CI 路损斜率 +40dB、LiDAR ring 混线、BER Eb/N0、Biped 站立 IK、
> OSM maxspeed 单位、RL 种子、teardown/metrics 静默失败；批次 B
> （37e5479）核心环境 6 项——尺度感知索引、列索引全高程、collision
> 单遍历、ray_cast 精度、move_splat、foot_rest_z 推导；批次 C
> （d08e507+076dd7f）观测契约 + 测试牙齿——World yaw、机体系 LiDAR、
> GT 地面过滤、reach==1.0/f1 下限/收敛强制对照；批次 D（a99111e）
> 向量化——SoA + 解析射线求交，**实测 444×（36 射线 1777ms→4ms）**，
> 全量回归 1053s→32s。尚待修复的高优先项：H3/H4（terrain_generator
> 崩溃与坡度单位）、H8（calibrate_param 精化）、H9（FSO 预算）、
> H15/H16/H17（citylab 数值三连与 WS reset 协议）、SLAM 真值透传
> （需给 World 观测加 odometry）、REINFORCE 坍缩根因（见补充发现）。

---

## 一、总体结论

仓库的**架构设计与工程习惯处于上游水平**：分层单向依赖、适配器模式统一
信道接口、对照组测试设计（iToF 卷绕 vs 单目真值、RL 训练必须改进）、
docstring 密度与诚实度都值得肯定。但审查发现了**四条贯穿性裂缝**：

1. **观测契约断裂**（simlab↔algorithms）：`pose_truth` 的 z 被当 yaw 消费、
   LiDAR 扫描不随机体旋转——导航/检测/SLAM 的几何只在"平地+yaw≈0"时
   偶然正确，而 SLAM 观测缺 odometry 走真值透传，ATE 恒为 0。
2. **物理公式硬伤**：NR/mmWave CI 路损斜率错一倍（全部路损 +40 dB，且被
   测试断言固化）；FSO 默认预算差 8 个数量级；THz 吸收表偏高 1–1.5 个
   数量级；BER 把宽带 SNR 当 Eb/N0（乐观 3–9 dB）。
3. **测试绿灯掩盖真实失败**：算法平台测试全绿的同时 potential_field
   reach_rate=0、SLAM 真值透传、检测 GT 被地面 splat 污染；根因是
   "键存在"断言与 `>= 0` 恒真断言——恰恰违反自己写在 docs 里的
   "静默失败回归 + 强制对照组"哲学。
4. **核心空间索引在真实数据上静默失效**：空间哈希忽略 splat 尺度
   （大 splat 碰撞漏检）、`height_at` 垂直窗是绝对坐标（非零海拔场景
   全失效）——这两项使"真实 3DGS 场景可仿真"的卖点在真实重建数据上
   不完全成立。

**性能结论（实测）**：`GaussianSplatEnv.collision/ray_cast` 的瓶颈是逐
splat 的微型 numpy 调用开销；30 行向量化原型实测 **16× 提速**
（lidar 1777ms → 111ms），且向量化后可以去掉空间网格——全仓库性价比
最高的单点改进。

---

## 二、高严重度发现（全部经数值复现）

| # | 模块 | 位置 | 问题 |
|---|---|---|---|
| H1 | core | `gaussian_splat_env.py:86` | 空间哈希只索引中心±1 格（~±1m），与 splat 尺度无关：半轴 >0.25m 的 splat 碰撞静默漏检（真实重建常见） |
| H2 | core | `gaussian_splat_env.py:117` | `height_at/normal_at` 垂直搜索是绝对坐标窗（z∈[-2.5,2.5]m）：整块平地抬到 z=5 后高度查询返回 0 |
| H3 | core | `terrain_generator.py:135` | `generate_curriculum()` 默认参数直接 ValueError 崩溃；不崩的 slope/stairs tile 全是平地（平台>tile 半宽） |
| H4 | core | `terrain_generator.py:84` | 坡度单位错误：difficulty=0.5 生成 63° 坡（"每像素上升米数"缺 horizontal_scale 换算） |
| H5 | core | `urdf_parser.py:147` | `leg_FL_*`/`leg_FR_*` 前缀匹配合并成同一条腿（docstring 声称支持该模式）；解析器当前零测试覆盖（URDF 资产未下载，测试全 SKIP） |
| H6 | core | `gaussian_splat_env.py:189` | `collision()` 两段式逻辑：第一段命中时第二段跳过 + 两段阈值不一致，结果不完整 |
| H7 | comm | `statistical.py:212,264` | **CI 路损斜率写成 `20·n`，应为 `10·n`**：NR 3.5GHz/100m 输出 123.3 dB，TR 38.901 真值 83.3 dB——恰好 +40 dB，且 `test_comm_channel.py:164` 把错误公式写进断言 |
| H8 | comm | `material_db.py:249` | `calibrate_param` 精化阶段非标准二分：第一次 mid==最优格点（重复昂贵求值），随后永久排除上半区间——真值在格点右侧时系统性失明；自带测试输出 "recovered 0.40 for true 0.42" 已暴露 |
| H9 | comm | `fso.py:120-130` | FSO 默认链路预算物理不成立：各向同性 Friis + 射频热噪声 → 20m 链路 SNR=-79dB、容量 17.9 bps（实际 FSO 为 Gbps 级，差 8 个数量级） |
| H10 | robots | `biped.py:27+56` | Biped 默认参数下站立 IK 必然失败被静默吞掉：髋高 0.64m > 腿长 0.60m，出生直腿悬空（脚 z=0.04）；`test_robots.py` 的 `foot z<0.2` 断言恰好掩盖 |
| H11 | control | `gait_planner.py:158`+`motion_controller.py:80` | 摆动腿世界系轨迹整段低于地面钳位阈值 → **全程贴地拖行**（实测 200 步 TROT 摆动脚最大 z=0.000）；Biped 在控制器下双脚悬空 34cm、关节顶死限位 |
| H12 | sensors/simlab | `simlab/world.py:108`+`navigation.py:67` | `pose_truth` 的 z 被当 yaw 消费（UAV z≥1m 时"yaw"误差 ≥57°）；LiDAR 扫描角不随机体旋转（世界系扫描，纯旋转不可观测） |
| H13 | simlab | `scenario.py:182`+`metrics.py:26` | teardown 静默吞异常；Benchmark 聚合把缺失指标填 0——崩溃 episode 以"完美 0.0"计入均值，对比表静默偏向崩溃变体 |
| H14 | citymap | `osm_loader.py:187` | OSM `maxspeed` 单位错误：km/h 被当 m/s（80 → 288 km/h），单位解析分支是死代码——**深圳路网接入的前置修复项** |
| H15 | citylab | `twin_world.py:98` | TwinSync 校准每 tick 复合相乘：speed_ratio=0.5 时 10 tick 后速度缩到 0.2%（应相对基准一次设定） |
| H16 | citylab | `traffic_coupler.py:206` | 跟车模型用"段索引"判前车：不同路线同索引互相幻影刹车；真前车索引不同则漏检（应按边身份=节点对匹配） |
| H17 | server | `app.py:314` | WS `reset` 回包缺 `city`/`twin_sync`：前端重置后建筑道路全部消失而仿真继续（城市模式用户可见回归） |

## 三、中严重度发现（节选，完整清单见各模块审查记录）

**comm**：mmWave 氧吸收最近邻查表把非窗口频点映射到 60GHz 峰值（45GHz
取 15 dB/km，真值 <0.5）｜BER 缺 Eb/N0 折算（QPSK @SNR 10dB 差 200 倍）｜
THz 吸收表比 ITU-R P.676 高 1–1.5 个数量级｜SionnaRT 单链路/批量模式互相
泄漏场景设备｜阴影衰落用全局 RNG（不可复现）。

**sensors/rl**：LiDAR ring 通道号 `np.tile` 应为 `np.repeat`（实测 4 通道
混线）｜REINFORCE tanh 高斯梯度偏置 + 基线双重缺陷（batch 内逐 episode
更新 + 时间平均引入与动作无关的偏置）｜CitySignalEnv 每次 reset 同一种子
→ 所有 episode 噪声逐位相同（过拟合单一噪声实现）｜A* 线扫描 free-space
标记是无操作｜V2X 排序按到原点而非路口距离｜VectorizedSwarm 丢失自行车
车辆分支（"与 World 等价"契约不成立）。

**core/robots**：`ray_cast` 命中距离系统性提前 ~10cm + 固定步长可穿透薄
splat｜`gs_ply` up-axis 启发式在退化场景错误重定向（建议默认 z-up）｜
`push_splat` 移动后不更新哈希（网格索引失效）｜`gap_terrain` 生成闭合
护城河而非跨越裂缝｜pyramid_stairs 边缘高中心低（与 docstring 相反，测试
固化了错误行为）｜地形生成 rng 无种子（不可复现）｜IK 截断限位后不复核
可达性（Hexapod 右侧腿 2cm 脚位偏差）｜`base_transform()` 返回类型在
LeggedRobot（Transform）与 MobileRobot（裸 ndarray）间不一致。

**citymap/server/app**：`to_enu` 用等距圆柱而 loader 用 UTM（坐标系分裂）
｜`drivable_subgraph` 丢 oneway 约束｜SumoCoupler heading 度/弧度混用 +
死车不修剪｜paho `subscribe()` 在 `connect()` 之前调用｜WS handler 内
同步 `world.step()` 阻塞事件循环（最多 1000 步）｜前端每帧全量重建
Three.js 对象且不 dispose（内存泄漏）｜REST 业务错误返回 HTTP 200。

## 四、测试覆盖关键缺口

1. **隔离断言放走端到端 bug**：gait 测试只查 base 系目标不穿控制器
   （放走 H11）；terrain 测试全用非默认参数（放走 H3/H4）；biped 只查
   `foot z<0.2`（放走 H10）。
2. **恒真断言**：`assert m["slam.occupied_cells"] >= 0` 等永不失败。
3. **错误公式被断言固化**：NR 路损测试用同一错误公式做期望值（H7）。
4. **零覆盖**：URDF 解析（资产未下载全 SKIP）、env_interaction 单元测试、
   sionna 对照组（本环境 SKIP 但提交信息称"19 项全过"）。
5. **建议补的端到端断言**：摆动腿世界 z 高于地面；支撑脚世界速度≈0；
   站立后 IK 非 None；导航 reach_rate==1.0 对照（astar_dwa 已达 1.0，
   证明阈值可行）；SLAM 必须有非真值观测源。

## 五、值得肯定的部分

- **对照组测试的样板**：iToF 相位卷绕 vs 单目真值、adaptive<0.8×fixed
  信号控制、RL>fixed cycle + 曲线改善——可量化、可回归。
- **fd709c7（REINFORCE 停滞修复）质量标杆**：诊断→修复→对照数据→注释
  齐备，是修复提交应有的样子。
- **SimRobot（design/builder.py）数值方法扎实**：几何雅可比经有限差分
  逐列验证、DLS 阻尼伪逆安全、IK 严格状态恢复。
- **comm 架构决策正确**：L0/L1/L2 适配器统一、`solve_network` 批量 +
  `dirty_threshold_m` 差分更新、纯函数拆分可单测。
- **citymap 门面设计**：GaussianSplatEnv 兼容查询面让下游"换引用即升级
  到城市尺度"；白模 `ray_cast_batch` 是向量化的正确出路。

## 六、优先改进路线（按性价比排序）

1. **30 行向量化 `GaussianSplatEnv`**（实测 16×）：SoA 扁平数组 + 预计算
   逆尺度，`collision` 向量化，实现 `sensors/` 已在探测的 `ray_cast_batch`
   接口；随后修 H1/H2/H6（索引正确性簇）。
2. **物理公式三连修**（各 1–5 行）：CI 斜率 `20→10·exponent`（H7）+ 用
   TR 38.901 真值替换被固化的测试断言；BER 加 `10log10(log2 M)` 折算；
   FSO 孔径增益 + 噪声模型注明适用域。
3. **观测契约修复 + 平台测试装上牙齿**（H12）：World 观测加 `yaw`，
   LiDAR 射线乘机体旋转，`_obstacle_centers` 排除地面 splat；导航断言
   改 `reach_rate==1.0`，删恒真断言，SLAM 提供非真值观测。
4. **Biped/gait 几何自洽**（H10/H11）：`base_height=0.58` 或加构造校验
   （髋高 ≤ 0.98×腿长）；`foot_rest_z` 从参数推导而非硬编码 -0.3；
   IK 失败必须告警。
5. **深圳接入前置**（H14+坐标系统一）：`maxspeed` 统一 km/h→m/s，
   `to_enu/to_wgs84` 走同一投影；补 city.json→OsmCity 适配器即可复用
   citymap 全部管线（OSM 解析/路网/白模/分块 3DGS 均已就绪且有测试）。

## 补充发现（修复过程中实测确认，2026-11-29）

**[新] test_phase4 的城市 RL 对照组是双重假象**。按审查 M4 把
`CitySignalEnv.reset` 改为逐回合派生种子后，原测试的两条断言
（"RL > fixed"、"训练曲线改善"）**全部失效**——实测（CRN 配对评估，
10 个需求实现）：

| 策略 | 平均每步回报 |
|---|---|
| 队列感知最优（argmax 队列） | **0.38** |
| fixed 8s 轮转 | 0.26 |
| 未训练随机 | 0.17 |
| REINFORCE 训练 120/240/400 回合 | **-1.15 ~ -1.24** |
| 恒定相位（永不切换） | -1.20 |

即训练后的策略**坍缩为恒定相位**，比未训练随机还差；逐时间步基线、
熵正则、小学习率、小批量、场景集成训练均无法避免（5 轮配置实验）。
旧版所有 episode 噪声逐位相同，REINFORCE 是在**记忆单一到达模式**，
恰好该模式下坍缩方向与好动作一致——断言通过纯属噪声记忆假象。
已重构 `test_city_signal_rl` 为两条诚实且可达的强制对照（环境可学性：
最优 > fixed；种子语义：同种子同计数一致 + 不同计数不同），RL 段改为
现状报告。**根因（策略饱和 + min_green 下无效动作的信用分配污染）留待
后续修复**，候选方向：回合级批处理优势估计 + 熵下界约束 + 屏蔽被
min_green 拦截的动作的梯度。

## 七、对本次 demo 工作的具体影响（已落实）

- 家庭段 G1 渲染改用 `base_height=0.58`（规避 H10，已写入
  `demo8_home_robots.py` 注释）；
- 逐连杆 FK 提取采用审查中数值验证过的运动链复算代码；
- demo7 的 `local_to_latlon` 纬度系数 111320 应为 ~110540（约 0.7% 偏差，
  演示可接受，列入修复清单）；
- 深圳路网扩展的下一步应走 citymap 管线（先修 H14），而非继续旁路。
