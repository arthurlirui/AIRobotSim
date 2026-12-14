/**
 * 全站 UI 字典：en 为开发/部署默认语言，zh 与之结构严格一致（类型约束）。
 * 内容数据（视频/演示/FAQ/站点元数据）的中英字段在 content/*.json 中，
 * 以 `<field>`（中文）+ `<field>_en`（英文）成对维护。
 */

export type Lang = "en" | "zh";

const en = {
  nav: {
    how: "How it works",
    features: "Features",
    videos: "Videos",
    demo: "Live demo",
    pipeline: "Architecture",
    faq: "FAQ",
    modules: "Modules",
    menu: "Menu",
    switchLang: "Switch language",
  },
  banner: {
    close: "Dismiss announcement",
  },
  hero: {
    badge: "Open source · Graphics × Vision, the full stack",
    titleA: "From pixels to worlds,",
    titleB: "one full-stack system",
    subtitle:
      "Computer graphics and computer vision as the core engine — high-precision environment reconstruction, dynamic reconstruction, wireless network optimization, camera-array optimization, robot simulation, city simulation and community simulation: one integrated software-hardware system, from algorithm kernels down to the hardware.",
    watch: "Watch demos",
    tryLive: "Try it live",
    scrollDown: "Scroll down",
  },
  how: {
    kicker: "01 / HOW IT WORKS",
    titleA: "It runs, ",
    titleB: "you observe",
    lead:
      "From a one-line task description to an auditable simulation run — build the scene, launch the kernel, watch it execute step by step, with sensitive operations paused for approval. The window on the right follows each step.",
    steps: [
      {
        title: "Build the scene",
        tech: "Agent orchestration · citymap · OSM",
        desc: "Describe the task in one sentence, or plug in a real OSM road network — city white model, building masses, robot fleets and environment conditions are all generated procedurally.",
      },
      {
        title: "Launch the simulation",
        tech: "Data contracts · JSON / WebSocket",
        desc: "The simulation kernel and rendering frontend are decoupled. Batch runs consume JSON animation data; interactive sessions stream live frames over WebSocket. Both ends evolve independently.",
      },
      {
        title: "Observe execution",
        tech: "Context observation surface · per-step logs",
        desc: "What the agent read, what it decided, what it changed — every step is on the record and exportable for audit at any time.",
      },
      {
        title: "Human confirmation",
        tech: "Approvals · skill system M1–M6",
        desc: "Sensitive operations pause for approval, then resume and consolidate into reusable skills. Machines do the work; humans hold the gate.",
      },
    ],
    panel: {
      scene: {
        title: "Scene config · Futian, Shenzhen inspection",
        ready: "Scene ready",
        rows: [
          ["City road network", "Futian, Shenzhen · 392 roads / 97.3 km"],
          ["Robot fleet", "4 × quadrupeds + 1 × inspection quadrotor"],
          ["Environment", "Noon · clear · breeze force 3"],
          ["Comm network", "NR channel · 3 base stations + multi-hop relays"],
        ],
        note: 'Scene generated from a natural-language instruction: "On the Futian road network, dispatch 4 quadrupeds and 1 drone to inspect the base stations"',
      },
      boot: {
        title: "Simulation boot log",
        running: "Running",
        lines: [
          ["09:41:02", "Loading OSM network: 392 roads / 97.3 km"],
          ["09:41:04", "Generating building masses: 1,080 (max height 376 m)"],
          ["09:41:07", "Initializing robots: 4 × quadrupeds + 1 × quadrotor"],
          ["09:41:09", "NR channel ready: 3 base stations · multi-hop relay routing"],
          ["09:41:10", "WebSocket frame stream connected → ws://localhost:8765"],
        ],
        note: "Kernel and rendering scale independently — close the browser, the simulation keeps running.",
      },
      run: {
        title: "Context observation surface · task log",
        running: "Task running",
        lines: [
          ["09:42:15", 'Task received: "Inspect base station #3 and stream footage"'],
          ["09:42:16", "Path planned: 1.2 km · ETA 4 min"],
          ["09:43:02", "Yielded to 2 pedestrians · replanned local path"],
          ["09:44:30", "Arrived at base station #3 · starting orbit capture"],
          ["09:45:11", "Streamed 24 frames · link SNR 18.4 dB"],
        ],
        note: "Every log line traces back to a source data frame — written at runtime, never after the fact.",
      },
      approval: {
        title: "Approval queue",
        waiting: "Awaiting human confirmation",
        card: {
          title: "Drone requests entry into a boundary no-fly zone",
          desc: "40 m east of base station #3, wind force 5. Outside the preset safety envelope — paused and waiting.",
          approve: "Approve detour",
          pause: "Pause task",
        },
        note: "Once approved it consolidates into a skill: station-inspection-03 · auto-reused in the same scene next time",
      },
      windowTitle: "airobotsim · simulation observation surface",
      mockNote: "UI shown is a mock · the real observation surface streams live from simulation sessions",
    },
  },
  features: {
    kicker: "02 / CORE CAPABILITIES",
    titleA: "Real-world fidelity ×",
    titleB: " reproducible simulation",
    lead:
      "Every capability maps to a reproducible experiment: every on-screen metric — link quality, sensor readings, task state — comes from real computation, not hand-drawn artwork.",
    items: [
      {
        title: "3DGS high-fidelity spatial foundation",
        desc: "Real scenes reconstructed with 3D Gaussian Splatting serve as simulation environments, replacing low-fidelity white models — train and validate perception and interaction algorithms in a photorealistic world.",
      },
      {
        title: "Real URDF robots",
        desc: "Load real robot models directly — Unitree series and more, with 10 locomotion morphologies: quadrupeds, bipedal humanoids, quadrotors, wheeled platforms…",
      },
      {
        title: "Physics-grade sensor models",
        desc: "Camera / LiDAR / GNSS sensor physics: RGB, point clouds, depth and semantic segmentation aligned frame by frame.",
      },
      {
        title: "Swarm communication simulation",
        desc: "NR statistical channels + multi-hop relay routing; link quality computed per frame from SNR, faithfully reflecting link outages of mobile nodes.",
      },
      {
        title: "Real city road networks",
        desc: "OSM-derived Shenzhen network (392 roads / 97.3 km) loaded at runtime via OpenDRIVE, with 1,080 real building masses.",
      },
      {
        title: "Agent orchestration",
        desc: "Conversational agents orchestrate simulation workflows + a skill system (M1–M6) — drive scene construction and experiments in natural language.",
      },
    ],
  },
  demoWall: {
    kicker: "03 / DEMO VIDEOS",
    titleA: "Every capability,",
    titleB: " a reproducible experiment",
    lead:
      "From city fleets to inter-city relays, from night driving in heavy rain to a ten-robot mission panorama — all recorded automatically by the simulation pipeline, with HUD metrics computed in real time.",
    all: "All",
    close: "Close",
  },
  demoMatrix: {
    kicker: "04 / LIVE DEMO MATRIX",
    titleA: "A wall of windows,",
    titleB: " each one live",
    lead:
      "Every tile below is a real demo running right now in your browser — click any window to expand it fullscreen and take the controls.",
    live: "LIVE",
    count: "{n} live demos",
    open: "Open fullscreen",
    openFullpage: "Open the dedicated demo page",
    fullscreen: "Fullscreen",
    exitFullscreen: "Exit fullscreen",
    close: "Close",
    defaultHint: "Drag to rotate · scroll to zoom",
    defaultFootnote: "Three.js real-time rendering · runs entirely in your browser",
    filterAll: "All",
    modulePage: "Module page",
  },
  modulePage: {
    kicker: "SIMULATION MODULE",
    back: "Back to live demos",
    demosKicker: "01 / LIVE DEMOS",
    linksKicker: "02 / ECOSYSTEM",
    capabilitiesKicker: "03 / KERNEL CAPABILITIES",
    demoCount: "{n} live demos",
    emptyTitle: "Browser demo in the making",
    emptyDesc:
      "The kernel capabilities below are already running headless — an interactive browser demo for this module is on the roadmap.",
  },
  robotArmPage: {
    kicker: "INTERACTIVE DEMO / SIX-AXIS ROBOT ARM WORKBENCH",
    titleA: "Robot Arm Simulator",
    titleB: " · full interactive edition",
    lead: "The full-page edition of the demo embedded in the homepage live section: drag the joint sliders, type an IK target, launch the pick-and-place task — or switch the whole palette from the THEME dropdown in the top bar.",
    back: "Back to home",
    fullscreen: "Open fullscreen",
    features: [
      { title: "Joint control", desc: "J1–J6 sliders with keyboard nudge and limits" },
      { title: "FK / IK", desc: "13-step forward chain + damped least-squares inverse" },
      { title: "Pick & place", desc: "SCAN → MOVE → GRAB → PLACE state machine" },
      { title: "Sensor telemetry", desc: "Tool camera, distance, F/T (simulated)" },
    ],
    hint: "Drag to rotate · scroll to zoom · J1 A/D … J6 J/U keyboard nudge",
    themeHint: "Topbar THEME dropdown switches 5 palettes (Midnight Cyan / Amber / Mint / Synthwave / Paper)",
  },
  smartFactoryTwinPage: {
    kicker: "INTERACTIVE DEMO / SMART FACTORY DIGITAL TWIN",
    titleA: "Smart Factory Twin",
    titleB: " · full interactive edition",
    lead: "The full-page edition of the factory demo embedded in the homepage live section: two six-axis robot cells run FK/IK pick-and-place on conveyors, AGVs loop the finished crates into the warehouse — and INJECT FAULT lets you break a cell and watch the alarms, OEE and line interlock react in real time.",
    back: "Back to home",
    fullscreen: "Open fullscreen",
    features: [
      { title: "Robot cells", desc: "Two six-axis arms reusing the simulator's FK/IK modules" },
      { title: "AGV logistics", desc: "4 vehicles loop stands → warehouse with dock braking" },
      { title: "Production KPIs", desc: "Throughput, cycle time, OEE and alarm feed" },
      { title: "Fault drill", desc: "INJECT FAULT stops a cell; REPAIR ALL restores it" },
    ],
    hint: "Drag to rotate · scroll to zoom · right-drag to pan",
    themeHint: "INJECT FAULT pauses Cell B with a line alarm · REPAIR ALL clears it and resumes production",
  },
  pipeline: {
    kicker: "05 / ARCHITECTURE",
    titleA: "From simulation kernel to",
    titleB: " digital twin frontend",
    lead:
      "The Python simulation kernel and the web frontend are decoupled through data contracts — the same kernel drives batch experiments and the live browser twin alike.",
    steps: [
      {
        title: "Simulation kernel",
        tech: "Python · core/ · robots/ · sensors/ · comm/",
        desc: "3DGS environments, URDF robot gaits and control, real sensor physics, NR channels and multi-hop relays — heavyweight engines optional, with graceful degradation.",
      },
      {
        title: "Data contracts",
        tech: "JSON animation data · WebSocket frame streams",
        desc: "Simulation and rendering fully decoupled: batch runs use JSON animation data, interactive sessions stream live frames over WebSocket — both ends evolve independently.",
      },
      {
        title: "Digital twin frontend",
        tech: "Vue 3 + Three.js + Vite · FastAPI",
        desc: "The web console renders terrain, robots, lidar point clouds and comm links in real time; FastAPI serves the REST API and WebSocket in one process.",
      },
      {
        title: "Intelligent orchestration",
        tech: "Conversational agents · skill system M1–M6",
        desc: "Natural language drives scene construction and experiment execution; the skill system consolidates reusable operations, with a fully auditable context observation surface.",
      },
    ],
    ecoTitleA: "Built on",
    ecoTitleB: " tools from the ecosystem",
    ecoLead:
      "No reinventing wheels: engines, models, road networks and channels each have mature components — AIRobotSim wires them into one pipeline with data contracts.",
    ecoBadge: "7 ecosystem components · 1 data contract",
    hubSub: "Simulation kernel · data contracts",
    spokes: {
      CARLA: "Heavyweight simulator",
      "3DGS": "Spatial foundation",
      URDF: "Robot models",
      "Three.js": "Digital twin frontend",
      FastAPI: "Services & frame streaming",
      Sionna: "NR channel",
      OpenStreetMap: "Real road networks",
    },
  },
  faq: {
    kicker: "06 / FAQ",
    titleA: "Think it through",
    titleB: " before you dive in",
    lead: "Hardware requirements, deployment, the relationship with CARLA — straight answers, no detours.",
    ctaTitleA: "Didn't find your answer?",
    ctaTitleB: " Just ask",
    ctaLead:
      "Open an issue on GitHub — if the answer reveals a gap in the docs, we'll fill it in.",
    ctaButton: "Open an Issue",
  },
  footer: {
    product: "Product",
    modules: "Simulation modules",
    resources: "Resources",
    githubRepo: "GitHub repository",
    issues: "Issue tracker",
    releases: "Releases",
    liveDemo: "Live demo",
    hosted: "Hosted on Tencent Cloud",
    icp: "ICP filing pending",
  },
};

export type Strings = typeof en;

const zh: Strings = {
  nav: {
    how: "工作原理",
    features: "核心能力",
    videos: "演示视频",
    demo: "在线体验",
    pipeline: "技术架构",
    faq: "常见问题",
    modules: "仿真模块",
    menu: "菜单",
    switchLang: "切换语言",
  },
  banner: {
    close: "关闭公告",
  },
  hero: {
    badge: "开源 · 图形学 × 视觉全栈系统",
    titleA: "从像素到世界，",
    titleB: "一整套软硬件仿真系统",
    subtitle:
      "以计算机图形学与计算机视觉为核心引擎，贯通高精度环境重建、动态重建、无线网络优化、相机阵列优化、机器人模拟、城市模拟与社区模拟七大领域——从算法内核到硬件部署，一整套软硬件系统。",
    watch: "观看演示",
    tryLive: "在线体验",
    scrollDown: "向下滚动",
  },
  how: {
    kicker: "01 / 工作原理",
    titleA: "它运行，",
    titleB: "你观测",
    lead:
      "从一句话任务描述到一次可审计的仿真实验 —— 场景构建、内核启动、逐步执行、敏感操作停下等批准。右侧窗口随每一步切换。",
    steps: [
      {
        title: "构建场景",
        tech: "Agent 编排 · citymap · OSM",
        desc: "一句话描述任务，或直接接入 OSM 真实路网 —— 城市白模、建筑体量、机器人编队、环境条件全部程序化生成。",
      },
      {
        title: "启动仿真",
        tech: "数据契约 · JSON / WebSocket",
        desc: "仿真内核与渲染前端解耦。批处理走 JSON 动画数据，交互式会话走 WebSocket 实时帧流，两端独立演进。",
      },
      {
        title: "观测执行",
        tech: "上下文观测面 · 逐条日志",
        desc: "智能体读取了什么、决定了什么、改变了什么 —— 每一步都记录在案，随时导出审计。",
      },
      {
        title: "人工确认",
        tech: "审批 · 技能系统 M1–M6",
        desc: "敏感操作停下等待批准，批准后继续执行并沉淀为可复用技能。机器干活，人守关口。",
      },
    ],
    panel: {
      scene: {
        title: "场景配置 · 深圳福田巡检",
        ready: "场景就绪",
        rows: [
          ["城市路网", "深圳福田 · 392 条道路 / 97.3 km"],
          ["机器人编队", "4 × 四足 + 1 × 巡检四旋翼"],
          ["环境条件", "正午 · 晴 · 风力 3 级"],
          ["通信网络", "NR 信道 · 3 基站 + 多跳中继"],
        ],
        note: "场景由自然语言指令生成：「在深圳福田路网上，派 4 台四足和 1 架无人机巡检基站」",
      },
      boot: {
        title: "仿真启动日志",
        running: "运行中",
        lines: [
          ["09:41:02", "加载 OSM 路网：392 条道路 / 97.3 km"],
          ["09:41:04", "生成建筑体量：1,080 栋（最高 376 m）"],
          ["09:41:07", "初始化机器人：4 × 四足 + 1 × 四旋翼"],
          ["09:41:09", "NR 信道就绪：3 基站 · 多跳中继路由"],
          ["09:41:10", "WebSocket 帧流已连接 → ws://localhost:8765"],
        ],
        note: "内核与渲染各自独立扩缩容 —— 关掉浏览器，仿真照常推进。",
      },
      run: {
        title: "上下文观测面 · 任务日志",
        running: "任务执行中",
        lines: [
          ["09:42:15", "收到任务：「巡检 3 号基站并回传画面」"],
          ["09:42:16", "规划路径：1.2 km · 预计 4 分钟"],
          ["09:43:02", "避让行人 ×2 · 重新规划局部路径"],
          ["09:44:30", "抵达 3 号基站 · 开始盘旋拍摄"],
          ["09:45:11", "回传画面 24 帧 · 链路 SNR 18.4 dB"],
        ],
        note: "每条日志可回溯到源数据帧 —— 不是事后补写，是运行时记下的。",
      },
      approval: {
        title: "审批队列",
        waiting: "等待人工确认",
        card: {
          title: "无人机请求进入边界限飞区",
          desc: "3 号基站东侧 40 m，当前风力 5 级。超出预设安全边界，已暂停等待。",
          approve: "批准绕行",
          pause: "暂停任务",
        },
        note: "批准后将沉淀为技能：基站巡检-03 · 下次同场景自动复用",
      },
      windowTitle: "airobotsim · 仿真观测面",
      mockNote: "界面为演示模拟 · 实际观测面随仿真会话实时输出",
    },
  },
  features: {
    kicker: "02 / 核心能力",
    titleA: "真实世界保真度 ×",
    titleB: " 可复现仿真",
    lead:
      "每一项能力都对应一个可复现实验：画面上的每个指标 —— 链路质量、传感器读数、任务状态 —— 都来自真实计算，而非美术绘制。",
    items: [
      {
        title: "3DGS 高保真空间底座",
        desc: "以 3D Gaussian Splatting 重建真实场景作为仿真环境，替代低保真白模，让感知与交互算法在照片级世界中训练验证。",
      },
      {
        title: "真实 URDF 机器人",
        desc: "Unitree 系列等真实机器人模型直接加载，10 种运动形态：四足、双足人形、四旋翼、轮式……",
      },
      {
        title: "物理级传感器模型",
        desc: "相机 / LiDAR / GNSS 真实传感器物理模型，RGB、点云、深度、语义分割同帧对齐。",
      },
      {
        title: "集群通信仿真",
        desc: "NR 统计信道 + 多跳中继路由，链路质量按 SNR 逐帧计算，真实反映移动节点的链路中断。",
      },
      {
        title: "真实城市路网接入",
        desc: "OSM 衍生深圳路网（392 条道路 / 97.3 km）经 OpenDRIVE 运行时加载，1,080 栋真实建筑体量。",
      },
      {
        title: "智能体编排",
        desc: "对话式 Agent 编排仿真流程 + 技能系统（M1–M6），用自然语言驱动场景构建与实验。",
      },
    ],
  },
  demoWall: {
    kicker: "03 / 演示视频",
    titleA: "每个能力，",
    titleB: "一个可复现实验",
    lead:
      "从城市编队到城际中继，从暴雨夜间驾驶到十类机器人任务全景 —— 全部由仿真管线自动录制，HUD 指标实时计算。",
    all: "全部",
    close: "关闭",
  },
  demoMatrix: {
    kicker: "04 / 在线体验矩阵",
    titleA: "一整面小窗口，",
    titleB: "每个都在实时运行",
    lead:
      "下方每个小窗口都是一个正在浏览器中实时运行的 demo —— 点击任意窗口全屏展开，亲自上手操作。",
    live: "实时",
    count: "{n} 个实时 Demo",
    open: "全屏打开",
    openFullpage: "打开独立 Demo 页面",
    fullscreen: "全屏",
    exitFullscreen: "退出全屏",
    close: "关闭",
    defaultHint: "拖拽旋转 · 滚轮缩放",
    defaultFootnote: "Three.js 实时渲染 · 纯浏览器运行",
    filterAll: "全部",
    modulePage: "模块详情页",
  },
  modulePage: {
    kicker: "仿真模块",
    back: "返回在线体验",
    demosKicker: "01 / 在线体验",
    linksKicker: "02 / 生态资源",
    capabilitiesKicker: "03 / 内核能力",
    demoCount: "{n} 个实时 Demo",
    emptyTitle: "浏览器 Demo 建设中",
    emptyDesc:
      "下方内核能力已可无头运行 —— 该模块的交互式浏览器 demo 已在规划中，敬请期待。",
  },
  robotArmPage: {
    kicker: "INTERACTIVE DEMO / 六轴机械臂仿真工作台",
    titleA: "Robot Arm Simulator",
    titleB: " · 可交互全功能版",
    lead: "与主页在线体验区同一个 demo 的完整页面：拖动关节滑块、输入逆运动学目标、启动自动抓取任务，或在顶栏 THEME 下拉里切换整套配色。",
    back: "返回主页",
    fullscreen: "全屏打开",
    features: [
      { title: "关节控制", desc: "J1–J6 滑块与键盘微调，限位约束" },
      { title: "FK / IK", desc: "13 步正运动学变换链 + 阻尼最小二乘逆解" },
      { title: "自动抓取", desc: "SCAN → MOVE → GRAB → PLACE 状态机" },
      { title: "传感器遥测", desc: "末端相机、距离、力矩（均为仿真值）" },
    ],
    hint: "拖拽旋转 · 滚轮缩放 · J1 A/D … J6 J/U 键盘微调",
    themeHint: "顶栏 THEME 下拉切换 5 套配色（Midnight Cyan / Amber / Mint / Synthwave / Paper）",
  },
  smartFactoryTwinPage: {
    kicker: "INTERACTIVE DEMO / 智慧工厂数字孪生",
    titleA: "Smart Factory Twin",
    titleB: " · 可交互全功能版",
    lead: "与主页在线体验区同一个 demo 的完整页面：两台六轴机械臂单元在传送带上执行 FK/IK 抓取码垛，AGV 环线把成品送进仓库 —— 点 INJECT FAULT 还能注入故障，实时观察告警、OEE 与产线互锁的联动。",
    back: "返回主页",
    fullscreen: "全屏打开",
    features: [
      { title: "机械臂单元", desc: "两台六轴臂直接复用模拟器的 FK/IK 模块" },
      { title: "AGV 物流", desc: "4 台环线车：到站减速、对接装卸、双箱叠放" },
      { title: "产线 KPI", desc: "产量、节拍、OEE 与告警流实时遥测" },
      { title: "故障演练", desc: "INJECT FAULT 急停单元 · REPAIR ALL 恢复产线" },
    ],
    hint: "拖拽旋转 · 滚轮缩放 · 右键平移",
    themeHint: "INJECT FAULT 注入 CELL B 故障并弹出产线告警 · REPAIR ALL 清除告警恢复生产",
  },
  pipeline: {
    kicker: "05 / 技术架构",
    titleA: "从仿真内核到",
    titleB: " 数字孪生前端",
    lead:
      "Python 仿真内核与 Web 前端通过数据契约解耦 —— 同一套内核既驱动批处理实验，也驱动浏览器里的实时孪生。",
    steps: [
      {
        title: "仿真内核",
        tech: "Python · core/ · robots/ · sensors/ · comm/",
        desc: "3DGS 高保真环境、URDF 机器人步态与控制、真实传感器物理、NR 信道与多跳中继 —— 重型引擎可选、优雅降级。",
      },
      {
        title: "数据契约",
        tech: "JSON 动画数据 · WebSocket 帧流",
        desc: "仿真与渲染彻底解耦：批处理走 JSON 动画数据，交互式会话走 WebSocket 实时帧流，两端独立演进。",
      },
      {
        title: "数字孪生前端",
        tech: "Vue 3 + Three.js + Vite · FastAPI",
        desc: "Web 控制台实时渲染地形、机器人、激光点云与通信链路；FastAPI 同进程托管 REST API 与 WebSocket。",
      },
      {
        title: "智能编排",
        tech: "Agent 对话式编排 · 技能系统 M1–M6",
        desc: "自然语言驱动场景构建与实验执行，技能系统沉淀可复用操作，上下文观测面全程可审计。",
      },
    ],
    ecoTitleA: "用的都是",
    ecoTitleB: " 生态里现成的工具",
    ecoLead:
      "不另起炉灶：引擎、模型、路网、信道各有成熟组件，AIRobotSim 用数据契约把它们接成一条管线。",
    ecoBadge: "7 个生态组件 · 1 条数据契约",
    hubSub: "仿真内核 · 数据契约",
    spokes: {
      CARLA: "重型仿真引擎",
      "3DGS": "空间底座",
      URDF: "机器人模型",
      "Three.js": "数字孪生前端",
      FastAPI: "服务与帧流",
      Sionna: "NR 信道",
      OpenStreetMap: "真实路网",
    },
  },
  faq: {
    kicker: "06 / 常见问题",
    titleA: "想清楚了",
    titleB: "再上手",
    lead: "硬件门槛、部署方式、与 CARLA 的关系 —— 直接回答，不绕弯子。",
    ctaTitleA: "没找到答案？",
    ctaTitleB: " 直接来问",
    ctaLead: "在 GitHub Issues 提出你的问题 —— 如果答案是文档缺了一块，我们会补上。",
    ctaButton: "提交 Issue",
  },
  footer: {
    product: "产品区块",
    modules: "仿真模块",
    resources: "资源",
    githubRepo: "GitHub 仓库",
    issues: "问题反馈",
    releases: "版本发布",
    liveDemo: "在线体验",
    hosted: "腾讯云托管",
    icp: "ICP 备案号待填写",
  },
};

export const strings: Record<Lang, Strings> = { en, zh };
