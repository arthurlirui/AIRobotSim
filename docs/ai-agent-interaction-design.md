# 平台中台 Agent —— 观测·编排·能力扩展 总体设计

> 版本：v0.2（设计稿）｜日期：2026-11-29（v0.1 为纯对话式仿真编排，本版升级为中台 Agent）
> 定位：在现有 Web 控制台（`server/` FastAPI + `app/` Vue3）之上增加
> **平台中台 Agent**，分三个平面：
> ① **观测面**——通过设计的 Context API 读取软件、用户、后端的运行信息；
> ② **编排面**——用户用自然语言创建、调整、执行仿真实验，Agent 把意图
>    编译为可预览、可确认、可回滚的**场景规格（ScenarioSpec）**，执行仍走
>    现有确定性 REST/WS 接口；
> ③ **能力面（技能扩展）**——当任务需要当前界面**没有设计或没有接口**
>    的算法能力（滤波、计算机视觉、机器人常用算法等）时，Agent 接管任务，
>    通过**技能（Skill）**调用合适的开源库与工具完成用户任务。
> 相关模块：`simlab/scenario.py`（Spec 的执行载体）、`server/app.py`
> （现有 REST/WS）、`app/src/`（现有前端）、`docs/opensource-tools-survey.md`
> （平台既有开源选型哲学）。

---

## 1. 背景与设计原则

### 1.1 问题

**编排门槛**：当前创建一个仿真实验需要手写 Scenario JSON（env/robots/
algorithms/steps 四级配置）→ 调 REST 或开 WS 会话 → 手动调参数重跑。
配置面大、术语专业、迭代繁琐——"把天气改成暴雨、机器人加到 8 台、
换 mmWave 信道"需要用户理解 JSON 结构。

**能力长尾**：用户的处理要求经常超出界面预设——"帮我把这条轨迹做
低通滤波""从这张深度图里检测障碍物轮廓""算一下这条路径的平滑曲率"。
这些滤波 / CV / 机器人常用算法在平台内核里**有生态可用**（scipy、
OpenCV、FilterPy……），但当前界面**没有设计或没有接口**。为每个
长尾需求开发前端表单 + REST 端点不可持续，需求无法穷举。

**信息孤岛**：Agent 要做对决策，必须能看到软件（版本、注册了哪些
算法）、用户（在跑什么、历史操作）、后端（负载、错误日志）的运行
状态——这些信息分散在各模块，缺一个统一的只读读取面。

### 1.2 中台 Agent 的定义

```
中台 Agent = 观测面（Context API，只读）
           + 编排面（NL → ScenarioSpec，确认制）
           + 能力面（NL → SkillInvocation，技能制）
```

它不是嵌在某个功能页里的聊天机器人，而是横跨整个平台的**编译器 +
调度器**：输入自然语言与运行状态，输出结构化的 Spec patch、技能调用
或状态回答；一切执行都落在确定性的 API 或确定性的技能脚本上。

### 1.3 设计原则（按优先级）

1. **编译器式 Agent，不做自由工具调用**：LLM 只负责
   `自然语言 → 结构化产物`（ScenarioSpec patch 或 SkillInvocation），
   执行全部走确定性 API 或确定性技能脚本。理由：平台的核心卖点是
   **可复现**（`docs/algorithm-platform-design.md`），同一句自然语言应
   得到同一个 Spec / 同一个技能调用；产物可 diff、可版本化、可入库，
   LLM 的不确定性被隔离在"编译"一步。**技能扩展也不破坏这条原则**：
   LLM 只"选技能 + 填参数"，技能本身是可测试的确定性脚本（§6）。
2. **对话与结构化双向同步**：Agent 的每一步产出都是结构化的
   Spec patch / SkillInvocation，前端以 diff 卡片呈现，用户可以
   **用自然语言改、也可以直接在表单上改**——两条路径操作同一份
   Spec 版本链。
3. **确认优先**：patch 应用前必须经用户确认（渲染 diff → 确认 →
   apply）；技能执行前展示调用预览（技能名 + 参数 + 预期产物）；
   执行类操作（run/step）可直接放行但带配额护栏。
4. **无 LLM 可降级**：Agent 内核带规则式意图匹配兜底（模板 + 参数槽），
   没有 LLM 时对话仍可用（覆盖高频意图），保证测试与 CI 可跑。
   技能清单同样向规则路由暴露（技能名即路由键）。
5. **开源优先、适配器隔离**（与 `opensource-tools-survey.md` 选型
   原则一致）：能力扩展的默认答案是"包一个开源库为技能"，而不是
   自研算法；但所有外部库是**可选依赖**，缺库时技能显示为不可用
   并给安装指引，平台本体零依赖可用。
6. **观测只读、最小权限**：Context API 全部为 GET、只读，用户数据
   脱敏，日志注入 LLM 前做截断与预算控制；Agent 不是特权后门。

---

## 2. 用户场景（典型对话流）

### 2.1 编排流（同 v0.1）

```
用户：帮我建一个城市路口的实验，5 台轮式机器人，其中一台开导航去东侧目标点，
      其余做 Boids 集群，通信用 3.5G NR。
Agent：[意图解析] → [Spec v1 生成] → 展示场景卡片（env/robots/algorithms/comm）
      "已生成场景规格 v1：城区程序化环境 30×30 m，5 × WheeledRobot，
     1 × AStarDwaNav(goal=[24,0])，4 × BoidsSwarm，NR 3.5GHz 信道。
     是否应用并运行？"
用户：环境太小了，改成 50 米；再加一台无人机做空中中继。
Agent：[增量 patch → Spec v2] → diff 高亮（env.size 30→50，+1 UAV{relay}）
      "已更新为 v2（2 处变更），确认后应用。"
用户：确认，跑 300 步。
Agent：[apply v2] → [POST /api/scenarios/run] → SSE 回传执行事件流
      → 结束后返回指标卡片（nav.reach_rate、集群连通率、链路 SNR）
用户：把信道换成 mmWave 再跑一次对比。
Agent：[patch → v3] → [run] → [对比卡片 v2 vs v3]
```

### 2.2 能力接管流（v0.2 新增：界面没有接口的任务）

```
用户：r0 的导航轨迹抖得太厉害，帮我做个低通滤波看看。
Agent：[Context 读取] 当前会话最近一次 run（r12）的 r0 轨迹 →
      [技能匹配] 技能清单中 `signal.lowpass_filter`（scipy.signal，
      输入：轨迹序列 + 截止频率；输出：滤波后序列 + 前后对比图）
      → 展示调用预览卡片：
      "将用巴特沃斯低通滤波（截止频率 2 Hz，4 阶）处理 r0 的 300 步
       轨迹，输出滤波后轨迹与对比图。执行？"
用户：截止频率改 1 Hz，跑吧。
Agent：[SkillInvocation 确认] → [沙箱执行 skills/signal.lowpass/run.py]
      → [skill_result 事件] → 产物卡片（滤波前后轨迹叠加图 + RMS 抖动
       下降 63%）→ 产物落盘会话目录，可下载、可入库 assets/
用户：不错，把这个滤波用在 r1-r4 的集群轨迹上，并生成对比报告。
Agent：[批量技能调用 ×4 → 汇总产物] → "4 台机器人滤波完成，报告已生成"
```

```
用户：这张深度图里帮我找出障碍物轮廓。（上传/引用传感器数据）
Agent：[技能匹配] `cv.contour_detect`（OpenCV）→ 调用预览 → 确认
      → 执行 → 产物：轮廓标注图 + 障碍物列表（质心/面积/外接框）
      → "检测到 7 个障碍物，是否把最大的 3 个加入当前场景的 env 障碍物？"
用户：加进去。
Agent：[技能产物 → Spec patch] env.n_obstacles 8→11 + 障碍物坐标注入
      → 走 §2.1 的确认门
```

关键点：**技能产物可以回流编排面**（图 → 障碍物 → Spec patch），
两条流不是割裂的。

### 2.3 运行信息问答流（v0.2 新增）

```
用户：后端现在什么状态？我的实验为什么卡住了？
Agent：[Context API 读取 backend] →
      "当前 2 个活跃仿真会话，CPU 78%（你的 s8 占 61%，已跑 2943/3000 步，
       无错误；另一会话 s9 在排队等 WS 帧超时重连）。"
用户：s9 是谁的？/ 平台里能用哪些滤波技能？
Agent：[Context user/software] → 结构化回答
```

---

## 3. 总体架构：中台三平面

```
┌─────────────────────────── 前端 app/（Vue3 + Pinia） ───────────────────────────┐
│  AgentChat 对话面板   SpecCard 场景卡片   DiffView 变更预览   MetricsCard 指标    │
│  SkillCallCard 技能调用预览/结果（v0.2 新增）  ContextBadge 状态角标（v0.2 新增） │
│                     SimViewport 3D 视口（复用，WS 实时帧）                       │
└──────────────┬────────────────────────────────────────────────┬─────────────────┘
               │ REST（会话/消息/Spec/Skill CRUD）  │ WS /ws/sim（实时帧）
┌──────────────▼───────────────────────────────────▼─────────────────────────────┐
│                    server/ FastAPI（现有 + 新增 /api/agent/* 路由）              │
│  ┌──────────────────────────── Agent 核心（server/agent/）────────────────────┐ │
│  │ 【编排面】IntentParser（LLM ⇄ 规则兜底）→ SpecCompiler → PatchBuilder      │ │
│  │            SpecStore（版本链）→ 确认门 → ScenarioRunner（调 simlab）        │ │
│  │ 【能力面】SkillRegistry（扫描 skills/）→ SkillSelector → 确认门             │ │
│  │            → SkillSandbox（子进程隔离执行）→ ArtifactStore（产物落盘）      │ │
│  │ 【观测面】ContextProvider（软件/用户/后端三源只读聚合，token 预算裁剪）     │ │
│  │ 【公共】  LlmRouter（provider 优先级/健康探测/降级链）· 审计日志            │ │
│  └───────────────────────────────────────────────────────────────────────────┘ │
│  ┌────────────── skills/（技能库：平台内置 + 用户自增，见 §6）────────────────┐ │
│  │  signal.lowpass_filter/   cv.contour_detect/   traj.smooth_resample/  ...  │ │
│  │  每个技能 = SKILL.md（清单）+ run.py（CLI 执行体，包装开源库）              │ │
│  └───────────────────────────────────────────────────────────────────────────┘ │
│                    现有能力：catalog / scenarios / comm / design / sim          │
└────────────────────────────────────────────────────────────────────────────────┘
```

**关键点**：
- Agent 不直接操作仿真内核，它产出 Spec 并调用与现有前端完全相同的
  REST/WS 接口——Agent 是**另一个客户端**，不是特权后门。
- 技能是**独立进程**（子进程沙箱），崩溃/超时不伤后端主进程；技能
  通过 stdin/argv 收 JSON、stdout 交 JSON + 产物文件，与后端解耦。
- 观测面是纯只读聚合层，数据来自现有模块的内存状态与会话落盘文件，
  不要求各模块改造。

---

## 4. 编排面：ScenarioSpec 与对话式调整

### 4.1 ScenarioSpec（v0.1 schema，与 simlab Scenario 兼容）

```json
{
  "spec_version": 3,
  "name": "城市路口混合实验",
  "env": {"type": "procedural", "size": 50.0, "n_obstacles": 8},
  "robots": [
    {"id": "r0", "type": "wheeled", "position": [0, 0, 0], "max_speed": 1.5},
    {"id": "uav0", "type": "uav", "position": [10, 0, 5], "role": "relay"}
  ],
  "algorithms": [
    {"kind": "navigation", "name": "astar_dwa", "config": {"robot_id": "r0", "goal": [24, 0, 0]}},
    {"kind": "swarm", "name": "boids", "config": {"robot_ids": ["r1","r2","r3","r4"]}}
  ],
  "comm": {"channel": "nr", "params": {"carrier_hz": 3.5e9}},
  "run": {"steps": 300, "dt": 0.1, "seed": 7}
}
```

- 与 `simlab/scenario.py` 的 `Scenario.from_dict` 字段一一对应（执行时
  直接透传）；`robots[].role`、`spec_version` 为编排层扩展字段，
  Runner 负责翻译。
- **seed 必填**：LLM 填不出的数值字段由 Agent 用会话种子生成，保证
  "同一句描述 → 同一个 Spec"。

### 4.2 Spec Patch（对话式调整的载体）

每条用户消息经 IntentParser 后产出 RFC-6902 风格的 JSON Patch：

```json
[
  {"op": "replace", "path": "/env/size", "value": 50.0, "reason": "环境扩大"},
  {"op": "add", "path": "/robots/-",
   "value": {"id": "uav0", "type": "uav", "position": [10, 0, 5], "role": "relay"},
   "reason": "新增空中中继"}
]
```

- 每个 op 带 `reason`（Agent 对变更的自然语言解释，diff 视图直接展示）。
- Patch 应用在**版本链**上：`v(n) → patch → v(n+1)`，可 revert 到任意
  版本；版本链随会话持久化（SQLite/JSON 文件）。
- **解析歧义处理**：意图中的模糊量词（"大一点""快一些"）由 Agent 按
  槽位默认梯度映射（+20%/±50%），并在 reason 中显式说明取值，用户
  下一轮可继续调整。

### 4.3 意图分类（v0.2 支持集）

| 意图 | 触发示例 | 产出 |
|---|---|---|
| `create_scenario` | "建一个…实验" | 完整 Spec v1 |
| `modify_scenario` | "环境改成 50 米/加一台无人机" | Spec Patch |
| `run_simulation` | "跑 300 步/再跑一次" | run 指令（含 steps/seed） |
| `compare_runs` | "对比上次/换 mmWave 再跑对比" | run + 对比报告 |
| `invoke_skill`（新） | "做个低通滤波/检测障碍物轮廓/轨迹重采样" | SkillInvocation（§6.2） |
| `query_result` | "成功率是多少/链路为什么断了" | 指标回答（结构化查询 over EpisodeResult） |
| `query_context`（新） | "后端什么状态/能用哪些技能/s9 是谁在跑" | Context 快照的结构化回答（§5） |
| `explain_spec` | "解释一下当前配置" | Spec 导览（无 patch） |
| `revert` | "回到上上个版本" | 版本链操作 |

> 意图间允许组合：`invoke_skill` 的产物可作为 `modify_scenario` 的
> 输入（§2.2 的"检测结果 → 加入场景障碍物"）。

---

## 5. 观测面：运行信息读取（Context API）

### 5.1 设计目标

Agent 回答问题、选择技能、编译 Spec 时需要的**运行时上下文**，
统一从一个只读聚合层读取，三源分立：

| 源 | 端点（全部 GET） | 内容 | 来源（零改造复用现有状态） |
|---|---|---|---|
| **软件** | `/api/agent/context/software` | 平台版本（VERSION）、模块健康、算法/信道/机器人注册表（即 catalog）、**技能清单及可用性**（依赖库探测结果） | `GET /api/catalog`、SkillRegistry、`importlib.metadata` |
| **用户** | `/api/agent/context/user` | 当前用户身份与权限、活跃/历史仿真会话、最近 N 次操作、活跃 Agent 会话、偏好（如默认 seed 策略） | sim_session 注册表、agent 会话目录、审计日志索引 |
| **后端** | `/api/agent/context/backend` | CPU/内存占用、活跃 runs 及进度、WS 连接数、错误/告警日志尾部（脱敏截断）、LLM provider 健康状态 | `psutil`（可选依赖）、run 记录、LlmRouter 探测缓存 |
| 聚合 | `/api/agent/context` | 三源裁剪后的聚合快照 | 会话启动/每轮注入 LLM 用 |

### 5.2 注入协议（token 预算）

- 会话启动注入**静态部分**：catalog 摘要 + 技能清单（name + description
  + I/O schema 摘要）——保证 LLM 不编造不存在的算法/技能名。
- 每轮消息注入**动态部分**：当前 Spec 版本 + 最近 run 的元数据 +
  backend 快照（预算 ~1k token），超预算按相关性裁剪（当前会话 >
  其他会话 > 全局状态）。
- **安全**：用户数据脱敏（用户 ID 哈希化展示）；日志只取尾部且过滤
  栈帧中的路径；任何 Context 数据**不写回**任何模块——观测面无副作用。

### 5.3 与 `query_context` 意图的关系

LLM 将问题编译为**结构化 Context 查询**（`{source, fields, filter}`），
Python 端执行查询并返回结构化数据，LLM 再组织为自然语言回答——
与 `query_result` 同一套"LLM 出查询、确定性代码执行"的模式，
不做通用 RAG（全文 RAG 列为 v0.3 扩展）。

---

## 6. 能力面：技能（Skill）扩展系统

### 6.1 为什么用"技能"解决能力长尾问题

界面缺接口的算法需求有三个特征：**长尾**（无法穷举）、**已有开源实现**
（滤波/CV/机器人算法生态成熟）、**组合使用**（一次任务可能串联多个）。
对应的设计答案：

| 特征 | 技能机制的回应 |
|---|---|
| 长尾 | 新能力 = 新增一个目录（SKILL.md + run.py），**不改产品代码、不重启后端**（注册表热扫描）；平台与用户都能贡献技能 |
| 已有开源实现 | 技能执行体的默认形态就是"开源库的 CLI 包装"（scipy/OpenCV/FilterPy 各就各位），与 `opensource-tools-survey.md` 的适配器哲学一致 |
| 组合使用 | 技能 I/O 是 JSON + 产物文件契约，前一个技能的输出可作为下一个的输入（§2.2 批量滤波），也可回流为 Spec patch |

同时**不破坏编译器原则**：LLM 对技能的全部职责是——读清单、选技能、
按 JSON Schema 填参数。参数过 schema 校验 + 确认门后才执行；执行体
是确定性脚本，CI 可强制对照测试。

### 6.2 技能定义与目录结构

技能格式采用 **Anthropic Agent Skills（SKILL.md）约定**：YAML
frontmatter 清单 + Markdown 说明（给人读，也给 LLM 渐进披露）；
执行体自定义 CLI 契约。

```
skills/                          # 平台内置技能库（随仓库走）
└── signal.lowpass_filter/
    ├── SKILL.md                 # 技能清单（LLM 的"工具书"条目）
    ├── run.py                   # 执行体：stdin/argv 收 JSON → stdout 交 JSON
    │                            #   + 产物写 --outdir 指定目录
    └── tests/test_expected.py   # 强制对照测试（进 CI）
```

`SKILL.md` 示例：

```markdown
---
name: signal.lowpass_filter
description: 对机器人轨迹/时序信号做巴特沃斯低通滤波，输出滤波后
  序列与前后对比图。用户说"轨迹抖/滤波/平滑信号"时选用。
requires: [scipy, numpy, matplotlib]
param_schema: param.schema.json
output_schema: output.schema.json
timeout_s: 30
---
# 低通滤波技能

对输入序列 `x[t]`（N×2/3 轨迹或 N×1 信号）施加零相位巴特沃斯低通
（filtfilt），可指定截止频率与阶数；缺省截止频率按采样率 1/10 估计。

## 参数
- `source`：`{"kind": "run_history", "run_id": "r12", "robot_id": "r0",
   "field": "position"}` 或 `{"kind": "inline", "values": [...]}`（二选一）
- `cutoff_hz`：截止频率，缺省自动估计（回答中说明取值）
- `order`：滤波器阶数，默认 4

## 输出
`{"filtered": [...], "metrics": {"jitter_rms_before": ..., "jitter_rms_after": ...},
  "artifacts": ["compare.png"]}`
```

**执行体契约**（所有技能一致）：

```
$ python run.py --params '<json>' --outdir <会话产物目录> [--workdir <沙箱>]
stdout: 单个 JSON（符合 output_schema）
exit 0 = 成功；非 0 = 失败，stderr 最后一行须为 JSON 错误（含 code/recoverable）
```

### 6.3 技能生命周期

```
注册（启动 + 热扫描 skills/ 目录）
  → 清单解析（frontmatter + schema 加载）
  → 依赖探测（requires 里的 import 是否可用 → available / unavailable+指引）
  → 注入 LLM 上下文（仅 name/description/schema 摘要；正文按需"渐进披露"）
  → 选择（invoke_skill 意图 → SkillSelector 输出 SkillInvocation JSON）
  → 校验（param_schema；source 引用的 run/robot 存在性检查）
  → 确认门（SkillCallCard 预览：技能名 + 参数 + 预期产物；可改参数后确认）
  → 沙箱执行（SkillSandbox，§6.4）
  → 产物入库（ArtifactStore 落盘会话目录 → skill_result 事件 → 前端卡片）
  → （可选）回流：产物 → modify_scenario patch / 下一个技能的输入
```

**SkillInvocation**（编排面之外的第二种结构化产物）：

```json
{
  "invocation_id": "sk9",
  "skill": "signal.lowpass_filter",
  "params": {
    "source": {"kind": "run_history", "run_id": "r12", "robot_id": "r0", "field": "position"},
    "cutoff_hz": 1.0, "order": 4
  },
  "base_spec_version": 3
}
```

### 6.4 沙箱执行（SkillSandbox）

| 项 | v0.1（落地） | v0.3（可选增强） |
|---|---|---|
| 进程隔离 | `subprocess` 独立进程，输出流式回传 | 容器（podman/docker，技能声明镜像） |
| 文件系统 | 工作目录 = 会话沙箱目录（`server/data/agent_sessions/{id}/sandbox/`），只读挂载平台代码，产物只写入产物目录 | 只读根 + tmpfs |
| 网络 | 默认禁网（技能清单可声明 `network: true` 走白名单代理，需确认门二次提示） | 出口代理审计 |
| 资源 | 超时（技能自报 `timeout_s`，缺省 60s，上限 300s）+ 内存上限（`resource.setrlimit`）+ 输出截断（stdout ≤ 10MB） | cgroup 配额 |
| 并发 | 每会话并发 ≤ 2 个技能；全局技能池上限（可配） | — |

失败语义：超时/崩溃/输出不合规 → SSE `error` 事件（`code: SKILL_FAILED`，
`recoverable: true`），LLM 拿到结构化错误可改参数重试一次（与 §8.4
JSON 修复重试同一协议）。

### 6.5 技能库 v0.1（内置首批，全部为开源库包装）

| 技能名 | 包装的开源库 | 用途 | 对应界面缺口 |
|---|---|---|---|
| `signal.lowpass_filter` | scipy.signal | 轨迹/信号低通、带通滤波 | 无滤波界面 |
| `signal.kalman_smooth` | FilterPy | 1D/2D 卡尔曼平滑（传感器去噪） | 无滤波界面 |
| `cv.contour_detect` | OpenCV | 深度图/灰度图障碍物轮廓检测 | 无 CV 界面 |
| `cv.depth_to_pointcloud` | Open3D | 深度图 → 点云（供 GaussianSplatEnv 侧分析） | 无点云处理界面 |
| `traj.smooth_resample` | scipy.interpolate | 轨迹重采样/样条平滑/曲率统计 | 无轨迹后处理界面 |
| `graph.shortest_path` | networkx | 自定义图上的路径/连通性分析 | 仅有内置导航算法界面 |
| `geo.coord_convert` | pyproj | WGS84/UTM/ENU 坐标转换批量处理 | 无坐标工具界面 |
| `stats.compare_runs` | scipy.stats | 两次 run 指标的显著性检验（对比卡片增强） | 对比仅表格 |

每个技能的 `requires` 都是**可选依赖**：环境里没装 OpenCV 时
`cv.contour_detect` 在技能清单中标记 `unavailable` 并附
`pip install opencv-python-headless` 指引——平台本体零依赖可用
（与平台"内置降级实现"哲学一致，此处降级 = 技能不可用而非功能假实现）。

### 6.6 用户自增技能

用户/二开者把符合 §6.2 契约的目录放进 `server/data/skills/`
（用户技能目录，热扫描），即出现在清单中。平台技能与用户技能的
区别仅在来源标记与信任级别：

- 平台技能（`skills/`，随仓库走）：CI 有强制对照测试，默认可信；
- 用户技能：**首次调用必须人工确认**（确认门展示脚本路径与依赖），
  可由管理员在配置中标记为可信。

---

## 7. 开源方案选型（Agent 模块能否用开源？）

结论先行：**能用且应该用开源的是"库"和"格式/协议"，不用重型
"Agent 框架"**。选型原则同 `opensource-tools-survey.md`：优先复用
成熟开源，自研代码聚焦编排与契约。

### 7.1 选型总表

| 模块 | 候选开源 | 结论 | 理由 |
|---|---|---|---|
| LLM 客户端 | **openai（官方 SDK，OpenAI 兼容）**、litellm | ✅ **采用 openai SDK** | pcl 网关与 openai_compat 都是 OpenAI 兼容协议，官方 SDK 覆盖重试/超时/SSE；litellm 的多路由能力与我们自研的 LlmRouter 重叠，不引入 |
| Agent 框架 | LangChain/LangGraph、AutoGen、OpenAI Agents SDK、smolagents | ❌ **不引入** | 我们的需求是"NL → JSON 编译 + 确定性执行"，一个循环都没有；框架的价值（planner 循环、自由工具调用、memory 管理）恰是设计原则 §1.3-1 **明确排除**的东西，引入即破坏可复现性与"无 LLM 可降级"。自研核心（§9）预计 < 2k 行且有 CI 全覆盖 |
| 工具/技能协议 | **MCP（Model Context Protocol）** | ⚠️ **备选、按需接入** | 内部技能用轻量 CLI 契约（§6.2）足够，背协议不划算；当需要接**外部进程型工具**（如 SUMO TraCI 网关、独立算法服务）时，为其包一个 MCP server，SkillRegistry 增加 `mcp` 来源适配器即可——协议利好互操作，不绑定运行时 |
| 技能格式 | **Anthropic Agent Skills（SKILL.md）** | ✅ **采用格式约定** | frontmatter + 渐进披露的设计已被大量实践验证，人类可写可 review、可 diff 入库；执行体契约是我们自己的（比通用 skill 更严：强制 schema + 强制测试） |
| 技能依赖库 | scipy / OpenCV / FilterPy / networkx / Open3D / pyproj / matplotlib | ✅ **按技能声明为可选依赖** | 见 §6.5；注册时探测，缺库降级为"技能不可用" |
| 结构化输出 | pydantic + jsonschema | ✅ 采用 | schema 定义、校验、错误消息一体化 |
| 观测面 | psutil（可选） | ✅ 采用 | backend 源的 CPU/内存读取；缺省退化为 `os` 内置信息 |

### 7.2 "框架 vs 自研"的判定标准（写下来，避免反复）

1. 是否存在**自由多步工具循环**？——我们的场景：否（编译一次 + 确认 +
   确定性执行），所以不需要 LangGraph 的图编排。
2. 是否需要框架托管 **memory/RAG**？——否（会话状态就是 Spec 版本链
   + 产物目录，结构化存储优于向量记忆）。
3. CI 是否要求**无网络、无 LLM 全量可测**？——是，规则兜底 +
   MockLlmProvider 即可全覆盖；框架普遍假设"有 LLM 才能跑"，与
   我们的测试哲学冲突。
4. 框架抽象是否**泄漏到产物**？——Spec patch / SkillInvocation 必须
   是我们自己的稳定契约（要入库、要 diff），被框架类型系统绑定反而
   增加迁移成本。

四条全否/全是"否"向 → 自研薄核心 + 全面复用底层库。若未来出现
真正的多智能体协作需求（多用户会话互操作、算法自动调参搜索循环），
再评估 LangGraph 作为**外挂执行器**接入，而非重构内核。

### 7.3 与平台既有开源工具体系的关系

`opensource-tools-survey.md` 管的是**仿真域**开源引擎（SUMO/CARLA/
Lanelet2/3DGS……），本文档管的是 **Agent 域**开源方案；两者在
"能力面"汇合：域引擎的 Python 生态（TraCI、pyproj、GDAL 绑定）
正是技能执行体的包装对象。技能机制是平台所有开源集成的**统一
对外出口**——用户不需要知道底层是 SUMO 还是自研跟驰模型，只需要
"有一个技能叫 traffic.signal_retiming"。

---

## 8. API 设计

### 8.1 REST（新增 `/api/agent/*`）

| 方法 | 路径 | 平面 | 说明 |
|---|---|---|---|
| POST | `/api/agent/sessions` | 公共 | 创建会话（可选携带初始 Spec）。返回 `{session_id, spec_version: 0}` |
| GET | `/api/agent/sessions/{id}` | 公共 | 会话元信息（当前版本、运行历史、技能调用历史） |
| POST | `/api/agent/sessions/{id}/messages` | 公共 | **发送用户消息，SSE 流式返回 Agent 事件流**（见 8.2） |
| GET | `/api/agent/sessions/{id}/spec?version=n` | 编排 | 取 Spec（缺省当前版），含版本链元数据 |
| PATCH | `/api/agent/sessions/{id}/spec` | 编排 | 前端表单直接编辑（跳过对话，同样产出新版本） |
| POST | `/api/agent/sessions/{id}/apply` | 编排 | 确认应用 pending patch / 技能调用。体：`{"kind": "patch"\|"skill", "id": "...", "param_overrides": {...}}` |
| POST | `/api/agent/sessions/{id}/revert/{version}` | 编排 | 回滚 Spec 到指定版本 |
| POST | `/api/agent/sessions/{id}/run` | 编排 | 按当前 Spec 运行。返回 `run_id` |
| GET | `/api/agent/runs/{run_id}` | 编排 | 运行结果（指标、事件、关联 spec_version） |
| GET | `/api/agent/runs/{run_id}/compare?with=run_id2` | 编排 | 两次运行的指标对比表 |
| GET | `/api/agent/skills` | 能力 | 技能清单（含 available/unavailable + 依赖指引） |
| GET | `/api/agent/skills/{name}` | 能力 | 技能详情（SKILL.md 正文 + schema + 示例） |
| POST | `/api/agent/sessions/{id}/skills/{name}/dryrun` | 能力 | 参数试算（只校验 source 引用与 schema，不执行） |
| GET | `/api/agent/sessions/{id}/artifacts/{artifact_id}` | 能力 | 取技能产物（文件/图/JSON） |
| GET | `/api/agent/context` | 观测 | 聚合快照（software+user+backend，预算裁剪） |
| GET | `/api/agent/context/{software\|user\|backend}` | 观测 | 分源完整快照 |
| GET | `/api/agent/llm/status`、POST `/api/agent/llm/probe` | 公共 | LLM provider 运维（见 §9.1.6） |

**执行与实时帧**：run 之后复用现有 `WS /ws/sim`（帧流）与
`/api/scenarios/run`（无头执行）——Agent 不新建执行通道。

### 8.2 SSE 事件协议（`POST messages` 的响应流）

Agent 的全过程对前端是**事件流**，前端按事件渲染卡片/进度：

```
event: intent          data: {"type": "modify_scenario", "confidence": 0.92}
event: llm_status      data: {"stage": "compiling_patch"}          # 可选
event: spec_patch      data: {"patch_id": "p7", "ops": [...], "base_version": 2}
event: skill_call      data: {"invocation_id": "sk9", "skill": "signal.lowpass_filter",
                              "params": {...}, "summary": "巴特沃斯低通 1 Hz 处理 r0 轨迹"}
event: confirmation    data: {"kind": "patch"|"skill", "id": "p7", "prompt": "确认执行？"}
event: applied         data: {"spec_version": 3}                    # 用户确认后
event: skill_progress  data: {"invocation_id": "sk9", "stage": "running", "elapsed_s": 1.2}
event: skill_result    data: {"invocation_id": "sk9", "output": {...},
                              "artifacts": [{"id": "a3", "kind": "png", "name": "compare.png"}]}
event: run_started     data: {"run_id": "r12", "ws": "/ws/sim?session=..."}
event: run_finished    data: {"run_id": "r12", "metrics": {"nav.reach_rate": 1.0}}
event: answer          data: {"text": "...", "cards": ["metrics"]}  # 纯问答类（含 query_context）
event: error           data: {"code": "SPEC_INVALID"|"SKILL_FAILED"|"SKILL_UNAVAILABLE",
                              "detail": "...", "recoverable": true}
```

**确认门**：`spec_patch` / `skill_call` → `confirmation` 后 Agent 停止，
等待 `POST /apply`（或前端"取消"调 `DELETE /api/agent/sessions/{id}/patches/{pid}`）。
`run_simulation` 意图若当前有 pending patch，先走确认再自动 run；
平台可信技能的重复调用（同技能 + 同参数模板）可配置免确认。

### 8.3 现有 API 的复用与最小改动

- `GET /api/catalog`：Agent 的**知识源**——catalog 与技能清单合并注入
  LLM 上下文（§5.2），保证 LLM 不会编造不存在的算法/技能名。
- `simlab/scenario.py`：新增 `spec → Scenario.from_dict` 的翻译函数
  （`role` 等扩展字段剥离）；校验失败返回结构化错误（字段路径级），
  供 Agent 自修复重试（最多 2 次）。

---

## 9. Agent 核心（`server/agent/`）

```
server/agent/
├── router.py        # FastAPI 路由（8.1 的 REST + SSE）
├── intent.py        # IntentParser：经 LlmRouter 取 JSON + 规则兜底
├── compiler.py      # SpecCompiler：意图 + 当前 Spec → patch
├── skill_invoke.py  # SkillSelector：意图 + 技能清单 → SkillInvocation
├── skills/
│   ├── registry.py  # SkillRegistry：扫描 skills/（平台）+ data/skills/（用户）、
│   │                #   依赖探测、热重载（mtime 触发）
│   ├── sandbox.py   # SkillSandbox：subprocess 隔离执行（§6.4）
│   └── artifacts.py # ArtifactStore：产物落盘 + 元数据索引
├── context.py       # ContextProvider：software/user/backend 三源只读聚合
├── store.py         # SpecStore：版本链持久化（JSONL per session）
├── runner.py        # ScenarioRunner：翻译 spec → simlab 执行，收指标
├── prompts.py       # system prompt 模板（catalog + 技能清单注入）
└── llm/
    ├── base.py      # LlmProvider 抽象 + LlmJsonResult/HealthReport
    ├── router.py    # LlmRouter：优先级选择 + 健康探测 + 降级链
    ├── pcl.py       # PCL 网关 provider（默认，基于 openai SDK）
    ├── openai_compat.py
    ├── rule_based.py
    ├── json_extract.py  # 围栏剥离/平衡括号提取/修复重试协议
    └── probe.py     # python -m server.agent.llm_probe 冒烟工具
```

### 9.1 LLM Provider 层（可插拔，`pcl` 为默认）

#### 9.1.1 设计约束（来自本机环境实测）

- 本机**无本地 LLM 服务**（无 ollama/vLLM 监听），出口经白名单代理
  （clash :7890）——LLM 必须走**远程端点**；
- 实验室内网服务（PCL LLM 网关）与公网 OpenAI 兼容 API 的**可用性、
  延迟、JSON 能力差异大**，必须支持按端点能力自适应；
- Agent 对 LLM 的唯一需求：`messages + JSON Schema → 合法 JSON`。
  因此 provider 接口按"**JSON 编译器**"抽象，而非通用聊天补全。

#### 9.1.2 Provider 注册表与选择优先级

| 优先级 | Provider | 说明 | 触发条件 |
|---|---|---|---|
| 1 | **`pcl`（默认）** | PCL 实验室 LLM 网关，OpenAI 兼容协议 | 默认配置，端点可达即用 |
| 2 | `openai_compat` | 任意 OpenAI 兼容端点（vLLM/云 API/中转） | 显式配置 `AGENT_LLM_PROVIDER=openai_compat`，或 pcl 健康检查失败且配置了备用端点 |
| 3 | `rule_based` | 规则式意图匹配（无网络依赖） | 兜底：LLM 不可用/超时/输出两次非法时自动降级，并在对话中明确告知 |

选择由 `LlmRouter` 在**会话启动时**执行：按优先级做健康探测
（`GET {base}/models`，超时 3s），探测结果缓存（TTL 300s）。
运行中失败按 9.1.4 的失败语义处理，**不做静默切换**（切换会改变
编译结果风格，必须让用户知情）。

#### 9.1.3 统一接口（`server/agent/llm/base.py`）

```python
class LlmProvider(ABC):
    name: str

    @abstractmethod
    def health(self) -> HealthReport: ...
    #   HealthReport(ok, endpoint, model, latency_ms, capabilities)

    @abstractmethod
    def complete_json(self, system: str, user: str,
                      schema: dict, *, timeout_s: float = 8.0) -> LlmJsonResult: ...
    #   LlmJsonResult(obj: dict | None, raw: str,
    #                  usage: TokenUsage, attempts: int, degraded: bool)
```

- **`complete_json` 是唯一入口**：IntentParser/SpecCompiler/SkillSelector
  只声明"我要符合这个 schema 的 JSON"，不关心 provider 如何达成；
- 返回值带 `raw`（原始输出，入审计日志）、`degraded`（是否经降级
  路径达成）——满足 §9.2 的可追溯要求。

#### 9.1.4 JSON 可靠性协议（关键：多数内网/开源端点无 JSON mode）

```
complete_json 请求 → 响应
  ① 提取：去掉 ```json 围栏 → 定位首个平衡 JSON 对象（括号配对扫描）
  ② 校验：jsonschema.validate(obj, schema)
  ③ 失败 → 带校验错误回问一次（"你的输出不符合 schema：{errors}，
     请只输出修正后的 JSON"）→ 再失败 → 返回 obj=None
  ④ obj=None → LlmRouter 触发降级链（重试一次同 provider → 换下一
     优先级 → rule_based），SSE 发 llm_status 事件告知用户
```

- **能力协商**：`health()` 探测端点能力（是否支持
  `response_format={"type":"json_object"}`，通过一次 1-token 试探
  判定），支持则在请求中启用、不支持则纯靠 ①-③ 的提示词+提取协议；
  结果缓存在 HealthReport.capabilities。
- **超时与重试**：单次超时 8s（可配）；总预算 20s（含修复重试）；
  超预算直接降级——对话体验优先于编译质量。

#### 9.1.5 配置契约（环境变量 > 配置文件 > 默认值）

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `AGENT_LLM_PROVIDER` | `pcl` | `pcl` / `openai_compat` / `rule_based` |
| `PCL_LLM_BASE_URL` | `http://llm.pcl.local/v1`（占位，部署时按实验室网关实际地址配置） | OpenAI 兼容根路径 |
| `PCL_LLM_API_KEY` | 空 | 网关鉴权（内网免鉴权则留空） |
| `PCL_LLM_MODEL` | `default` | 网关默认模型；`health()` 会回读可用模型列表校验 |
| `AGENT_LLM_TIMEOUT_S` | `8` | 单次请求超时 |
| `AGENT_LLM_CONFIG` | `server/agent/llm_config.json` | 覆盖以上全部（便于不用改服务环境时切换端点） |
| `AGENT_SKILLS_DIR`（新） | `skills/` | 平台技能目录（另加 `server/data/skills/` 用户目录） |
| `AGENT_SKILL_MAX_PARALLEL`（新） | `2` | 每会话并发技能上限 |

`llm_config.json`（示例，gitignore 内含 key）：

```json
{
  "provider": "pcl",
  "pcl": {
    "base_url": "https://llm-gw.pcl.ac.cn/v1",
    "api_key": "sk-...",
    "model": "deepseek-v3"
  },
  "openai_compat": {
    "base_url": "https://xxx/v1",
    "api_key": "",
    "model": ""
  }
}
```

> **部署注记**：PCL 网关的确切地址/模型名属环境信息，设计上只约定
> "OpenAI 兼容 + `/models` 探测可达"这一契约；首启时若 `health()`
> 失败，`GET /api/agent/llm/status` 返回结构化诊断（连接被拒/超时/
> 401/模型名无效），前端引导用户填配置而不是静默失败。

#### 9.1.6 运维接口

- `GET /api/agent/llm/status` →
  `{active_provider, providers: [{name, ok, endpoint, model, latency_ms, error}], last_check}`
  （前端"对话编排"页角标显示当前 provider 与健康状态）；
- `POST /api/agent/llm/probe` → 手动重跑健康探测（改配置后免重启）。

#### 9.1.7 测试策略

| 层 | 方法 |
|---|---|
| `rule_based` | 9 类意图 × 标准句集，CI 强制对照（进 M2 验收） |
| JSON 提取协议 | 构造围栏/前后缀噪声/截断等 8 种脏输出样本，断言提取与修复行为（不依赖网络） |
| `pcl`/`openai_compat` | **CI 不打真端点**；用 `MockLlmProvider`（可编程延迟/坏 JSON/超时）验证降级链与 SSE 事件；真端点仅手动冒烟（`python -m server.agent.llm_probe`） |
| 技能（新） | 每技能强制对照测试（固定输入 → 逐字段断言输出）；沙箱层独立测试（超时杀进程/输出截断/exit code 语义）；技能选择用 MockLlm + 清单快照断言 SkillInvocation |
| Context（新） | 三源快照 schema 快照测试；脱敏规则（用户 ID 哈希）单测 |

### 9.2 护栏

1. **Schema 校验**：patch 应用前过 `ScenarioSpec` JSON Schema；
   SkillInvocation 执行前过技能 `param_schema`；
2. **数值边界**：机器人数量 ≤ 200、steps ≤ 5000、env.size ≤ 500
   （可配）；技能超时/内存/输出上限见 §6.4；
3. **危险操作**：清空 Spec、回滚 >3 版、删除运行历史、**首次调用
   用户技能、声明联网的技能**需二次确认；
4. **配额**：每会话并发 1 个 run、≤2 个技能；runs 总量限流；
5. **审计**：每条消息/patch/skill 调用/run 记入会话日志（含 LLM
   原始输出与技能 stdout/stderr 摘要，便于复现"这句话为什么编译出
   这个 Spec / 这次技能为什么失败"）。

### 9.3 `query_result` / `query_context` 的实现（v0.2）

不做通用 RAG：对最近 N 次 `EpisodeResult` 的 metrics/history 与
Context 三源快照做**结构化查询**（LLM 产出查询字段 + 聚合方式，
Python 执行），链路诊断类问题（"为什么断"）映射到 comm snapshot
的降级原因统计。全文 RAG 列为 v0.3 扩展。

---

## 10. 前端设计（`app/src/`）

### 10.1 新增组件

| 组件 | 职责 |
|---|---|
| `AgentChat.vue` | 对话主面板：消息流 + SSE 事件驱动的内联卡片（SpecCard/DiffView/SkillCallCard/RunProgress/MetricsCard）；输入框带意图快捷 chips |
| `SpecCard.vue` | 场景卡片：分组表单（env/robots/algorithms/comm/run），**与 Spec 双向绑定**——表单改动走 `PATCH spec`，对话改动刷新表单 |
| `DiffView.vue` | patch 高亮（新增绿/删除红/修改黄 + reason 注释），确认/取消按钮 |
| `SkillCallCard.vue`（新） | 技能调用预览 + 结果：参数表（确认前可直接改）→ 执行进度 → 产物缩略图（图/表/文件下载）+ "加入场景/再用一次/换参数"快捷操作 |
| `ContextBadge.vue`（新） | 角标：LLM provider 健康态、backend 负载简况、技能可用数 |
| `RunProgress.vue` | run 事件流（进度条 + WS 帧缩略图联动 SimViewport） |
| `CompareView.vue` | 两次 run 的指标对比表 + 关键差异行高亮 |

### 10.2 状态管理（Pinia `stores/agent.js`）

```
state: { sessionId, messages[], specChain[], pendingPatch, pendingSkill,
         skillRuns[], artifacts[], context: {llm, backend} }
specChain 单一数据源：对话 patch、表单编辑、revert 都提交为版本，
UI 从版本链渲染（时间旅行查看历史 Spec）
artifacts 按 invocation_id 索引，产物可被拖入 SpecCard（回流编排）
```

### 10.3 路由与布局

Web 控制台新增第 4 个标签页「对话编排」：左栏 AgentChat（40%），
右栏上方 SpecCard/DiffView/SkillCallCard 切换、下方 SimViewport
（复用）。URL：`/agent`，会话 id 进 query（可分享/恢复）。

---

## 11. 非功能设计

- **延迟**：意图解析 P95 ≤ 3s（LLM）≤ 200ms（规则式）；SSE 首事件
  ≤ 500ms；技能调用端到端 P95 ≤ 技能自报时长的 1.2 倍；run 帧流
  复用 WS 现有指标。
- **并发**：会话间无共享状态（SpecStore 按会话分文件），横向扩展
  = 多 worker；Agent 的 run 复用现有 sim_session 并发模型；技能
  池独立于 sim 并发预算（CPU 密集型技能不与仿真抢核由 §6.4 上限保证）。
- **持久化**：`server/data/agent_sessions/{id}/`（spec_chain.jsonl +
  messages.jsonl + runs/ + **artifacts/** + **sandbox/**），无数据库
  依赖（与研究平台轻运维一致）。
- **安全**：技能子进程默认禁网、限内存、限时长；观测面只读 + 脱敏；
  用户技能首次调用强制确认；LLM 原始输出与技能 stderr 全量入审计。
- **测试**：沿用平台"强制对照"哲学——
  `test_agent_rule_intent`（9 类意图 × 标准句集，断言产出的 patch /
  SkillInvocation 逐字段相等）、
  `test_agent_roundtrip`（Spec → Scenario.from_dict → 校验通过）、
  `test_agent_guardrails`（越界参数/非法算法名/非法技能名被拒且错误
  可读）、`test_skill_contract`（每技能固定输入 → 逐字段断言输出）、
  `test_skill_sandbox`（超时/内存/禁网生效）。
  LLM 路径不进 CI（需要网络），仅规则路径 + 适配器 mock。

## 12. 里程碑

| 阶段 | 内容 | 验收 |
|---|---|---|
| M1 | Spec schema + SpecStore + runner 翻译层 + REST 骨架 | Spec roundtrip 测试过（✅ 已落地，`server/agent/`） |
| M2 | 规则式 IntentParser（9 类意图）+ patch/确认门 + SSE | 全流程无 LLM 可用（✅ 已落地，`tests/test_agent.py`） |
| M3 | 前端 AgentChat/SpecCard/DiffView 三件套 | §2.1 的完整编排对话流可操作 |
| M4 | LLM 适配器（openai SDK）+ catalog/技能清单注入 + schema 重试 | 真实 LLM 下 §2.1 场景复现（✅ 后端已落地，`server/agent/llm/`） |
| M5 | **技能系统**：SkillRegistry + SkillSandbox + ArtifactStore + 首批 3 个技能（lowpass_filter / smooth_resample / contour_detect）+ SkillCallCard | §2.2 能力接管流全链路可操作（✅ 后端已落地：`server/agent/skills/` + `skills/`，`tests/test_agent_skills.py`；前端卡片待做） |
| M6 | **观测面**：ContextProvider 三源 + query_context + ContextBadge | §2.3 问答流可操作（✅ 后端已落地：`server/agent/context.py` + `/api/agent/context*`；前端角标待做） |
| M7 | query_result + compare + 技能产物回流 Spec + 会话分享 | 对比卡片 + 结果问答 + §2.2 第二例（检测结果入场景） |

## 13. 开放问题（评审时决定）

1. ~~LLM 部署形态~~ → **已定（见 9.1）**：默认 `pcl` provider
   （PCL LLM 网关，OpenAI 兼容契约 + 健康探测自适应），降级链
   `pcl → openai_compat → rule_based`；待部署时补：网关确切地址、
   模型清单与鉴权方式（填 `llm_config.json`）；
2. ~~Agent 模块开源选型~~ → **已定（见 §7）**：LLM 客户端用 openai
   SDK，技能格式用 Anthropic SKILL.md 约定，算法库按技能声明可选
   依赖；不引入 LangChain/AutoGen 类框架；MCP 留作外部工具接入
   的适配器备选；
3. Spec 是否需要"命名保存/分享"（进 `assets/` 成为可复现实验资产）；
   技能产物是否同样可"入库"（图/滤波后轨迹成为资产）；
4. 多轮 run 的指标持久化粒度（仅 final_metrics vs 全 history）；
5. 技能市场形态：平台内置技能是否接受社区 PR（走仓库 review），
   用户技能目录是否需要签名/审核机制（当前仅"首次确认"护栏）；
6. 技能依赖的安装体验：`unavailable` 技能是否提供"一键安装依赖"
   （需要后端 pip 权限，涉及安全边界，暂不做）。
