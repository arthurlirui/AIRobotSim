/**
 * 全站 UI 字典：en 为开发/部署默认语言，zh 与之结构严格一致（类型约束）。
 * 内容数据（视频/演示/FAQ/站点元数据）的中英字段在 content/*.json 中，
 * 以 `<field>`（中文）+ `<field>_en`（英文）成对维护。
 */

export type Lang = "en" | "zh";

const en = {
  nav: {
    how: "How it works",
    solutions: "Solutions",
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
    badge: "OPEN SIMULATION · FOUR WORLDS TO EXPLORE",
    titleA: "Build Your",
    titleB: "World",
    subtitle:
      "Explore robots, cities, wireless networks and interactive experiments in one open simulation platform.",
    watch: "Explore four worlds",
    tryLive: "Launch a live demo",
    scrollDown: "Scroll down",
  },
  solutions: {
    kicker: "01 / FOUR WORLDS",
    titleA: "One simulation platform.",
    titleB: " Four worlds to build.",
    lead:
      "Move from real-world inputs to models you can inspect, manipulate and understand. Each world is an experiment, not a disconnected showcase.",
    dossier: "REAL CODE. REAL CONTROLS.",
    moduleLink: "Explore this world",
    homePreview: {
      kicker: "INTERACTIVE SPACE / CHEMLAB",
      title: "A virtual bench for real curiosity.",
      steps: [
        "Choose apparatus & reagents",
        "Pour, stir and heat",
        "Observe a live reaction",
      ],
    },
    tracks: [
      {
        slug: "wireless",
        title: "See how a city stays connected.",
        summary:
          "Change the physical world and the link responds. Explore coverage as a spatial problem, not just a number on a dashboard.",
        cases: [
          {
            id: "rf-coverage-lab",
            focus:
              "Compare sub-6 GHz, mmWave and THz coverage while a patrol robot reports capacity, handovers and outages.",
          },
        ],
      },
      {
        slug: "robotics",
        title: "Turn physical models into meaningful work.",
        summary:
          "Start with a joint, then build toward coordinated tasks and production systems. Every level remains open to inspection and intervention.",
        cases: [
          {
            id: "robot-arm",
            focus:
              "Drive six joints or set an IK target, then follow a pick-and-place task through each observable state.",
          },
          {
            id: "smart-factory-twin",
            focus:
              "Connect robotic cells, conveyors and AGV logistics. Inject a fault and watch the production line react.",
          },
          {
            id: "mujoco-playground",
            focus:
              "Apply forces to real MuJoCo bodies in the browser, with contacts and joint responses solved live.",
          },
          {
            id: "push-alphabet",
            focus:
              "Watch two UR5e arms plan pushes in a Rapier twin, with millimetre errors and incomplete outcomes made visible.",
          },
        ],
      },
      {
        slug: "city",
        title: "Give every place a computable world.",
        summary:
          "Go from an aerial image to an editable street network, or explore a living city scene with its own scale, rhythm and agents.",
        cases: [
          {
            id: "city-online",
            focus:
              "Turn aerial imagery into classified geometry and an editable street network, then export the result.",
          },
          {
            id: "city-simulation",
            focus:
              "Move between eight landmark and city scenes with traffic, articulated pedestrians and runtime-grown vegetation.",
          },
        ],
      },
      {
        slug: "home",
        title: "Make room for everyday discovery.",
        summary:
          "The same interactive spaces and real-time feedback can support safe learning at home, in a classroom or wherever curiosity starts.",
        cases: [
          {
            id: "chemlab",
            focus:
              "Mix reagents, heat or stir apparatus, and observe rule-driven reactions across five guided experiments.",
          },
        ],
      },
    ],
  },
  demoShowcase: {
    kicker: "02 / LIVE LAB",
    titleA: "Don't just watch.",
    titleB: " Run the world.",
    lead:
      "Four experiments, one shared invitation: take the controls. Real models and interactive state run in your browser, with no installation required.",
    badge: "4 REAL EXPERIMENTS · NO INSTALL",
    catalog: "Explore all four simulation modules",
    catalogHint: "15 live demos across robots, cities, networks and virtual experiments.",
  },
  how: {
    kicker: "03 / HOW IT WORKS",
    titleA: "From reality to",
    titleB: " intelligent action",
    lead:
      "A technical loop for turning spatial data into reproducible worlds, learned policies and observable digital twins. AI assists the route while explicit models keep every step inspectable.",
    steps: [
      {
        title: "Sense the real world",
        tech: "OSM · OpenDRIVE · 3DGS PLY · URDF",
        desc: "Road networks, spatial assets and robot models enter through explicit data adapters, with procedural fallbacks when needed.",
        signal: "REALITY / INPUT",
      },
      {
        title: "Build a computable world",
        tech: "citymap · gs_ply · map_processing",
        desc: "Reconstruction becomes more than imagery: geometry supports height, collision, ray and line-of-sight queries.",
        signal: "SPACE / GEOMETRY",
      },
      {
        title: "Run the simulation",
        tech: "simlab.World · robots · sensors · comm",
        desc: "Robots, vehicles and drones share a fixed-step world with aligned observations, actions and link states.",
        signal: "WORLD / STEP",
      },
      {
        title: "Train & evaluate",
        tech: "NavigationEnv · REINFORCE · DAgger",
        desc: "Learn lightweight policies, compare fixed-seed baselines and inspect reproducible metrics rather than a single lucky run.",
        signal: "POLICY / METRICS",
      },
      {
        title: "Decide & orchestrate",
        tech: "SLAM · planning · Agent · ScenarioSpec",
        desc: "Geometric planners and learned policies produce actions; the Agent controls the experiment through deterministic APIs.",
        signal: "INTENT / ACTION",
      },
      {
        title: "Deliver the digital twin",
        tech: "JSON · WebSocket · Three.js · TwinSync",
        desc: "Batch runs and live sessions share one contract, exposing robots, sensors, links and KPIs to an observable twin.",
        signal: "FRAME / FEEDBACK",
      },
    ],
    ai: {
      kicker: "AI / ACROSS THE LOOP",
      title: "Learning and orchestration, on top of a deterministic world",
      desc: "AI helps structure experiments and learn policies. The simulation kernel remains explicit, inspectable and reproducible.",
      capabilities: [
        { title: "Spatial intelligence", desc: "CV baselines + imported 3DGS" },
        { title: "Experiment authoring", desc: "Natural language → ScenarioSpec" },
        { title: "Policy learning", desc: "REINFORCE + imitation learning" },
        { title: "Skills & oversight", desc: "M1–M6 · auditable approvals" },
      ],
    },
    diagram: {
      label: "AIRobotSim / TECHNICAL ROUTE",
      caption: "Data becomes a world. Experiments become decisions. Results return as new evidence.",
      loop: "TELEMETRY / NEW EVIDENCE",
      routeLabel: "REALITY → WORLD → POLICY → TWIN",
      evolutionLabel: "DELIVERY PATH",
      evolution: [
        { label: "CURRENT", value: "Python kernel + Web twins" },
        { label: "COUPLED", value: "CARLA L2 pose mirroring" },
        { label: "NEXT / D0", value: "UE desktop · validation in progress" },
      ],
      note: "Solid flow: available now · D0 marks engineering groundwork, not a finished UE application",
    },
    demo: {
      eyebrow: "REAL DEMOS / PRODUCT TOUR",
      titleA: "The technical route,",
      titleB: " in motion",
      lead: "Six real moments, one connected experiment. The footage shows what the system does; the captions explain what each moment proves.",
      play: "Play the tour",
      pause: "Pause",
      replay: "Replay tour",
      chaptersLabel: "CHAPTERS",
      progressLabel: "Tour progress",
      timeLabel: "Playback time",
      clickHint: "Select a chapter to jump to that moment",
      transcriptLabel: "What you are seeing",
      openDemo: "Explore the live simulations",
      loading: "Loading the actual demo recordings",
      autoplayError: "Autoplay was blocked. Press play to start the tour.",
      mediaError: "This recording could not load. Try again, or open a live demo.",
      freezeError: "The preview stopped in this browser. Try again, or explore a live demo instead.",
      controlsLabel: "Video playback controls",
      sourceLabel: "SOURCE /",
      currentLabel: "CURRENT CHAPTER",
    },
  },
  features: {
    kicker: "02 / CORE CAPABILITIES",
    titleA: "Real-world fidelity ×",
    titleB: " reproducible simulation",
    lead:
      "Each capability maps to a reproducible experiment. On-screen metrics come from real computation, not hand-drawn artwork.",
    items: [
      {
        title: "3DGS high-fidelity spatial foundation",
        desc: "Real scenes reconstructed with 3D Gaussian Splatting become simulation environments, replacing low-fidelity white models. Perception and interaction algorithms train in a photorealistic world.",
      },
      {
        title: "Real URDF robots",
        desc: "Load real robot models directly, from the Unitree series and beyond, across 10 locomotion morphologies: quadrupeds, humanoids, quadrotors and wheeled platforms.",
      },
      {
        title: "Physics-grade sensor models",
        desc: "Camera, LiDAR and GNSS sensor physics produce RGB, point clouds, depth and semantic segmentation aligned frame by frame.",
      },
      {
        title: "Swarm communication simulation",
        desc: "NR statistical channels and multi-hop relay routing compute link quality per frame from SNR, faithfully reflecting outages of mobile nodes.",
      },
      {
        title: "Real city road networks",
        desc: "An OSM-derived Shenzhen network of 392 roads and 97.3 km loads at runtime through OpenDRIVE, with 1,080 real building masses.",
      },
      {
        title: "Agent orchestration",
        desc: "Conversational agents orchestrate simulation workflows with a skill system from M1 to M6, driving scene construction and experiments in natural language.",
      },
    ],
  },
  demoWall: {
    kicker: "03 / DEMO VIDEOS",
    titleA: "Every capability,",
    titleB: " a reproducible experiment",
    lead:
      "From city fleets to inter-city relays, from night driving in heavy rain to a ten-robot mission panorama, every video is recorded automatically with HUD metrics computed in real time.",
    all: "All",
    close: "Close",
  },
  demoMatrix: {
    kicker: "04 / LIVE DEMO MATRIX",
    titleA: "A wall of windows,",
    titleB: " each one live",
    lead:
      "Every tile is a real demo running in your browser. Click any window to expand it fullscreen and take the controls.",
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
      "The kernel capabilities below are already running headless. An interactive browser demo for this module is on the roadmap.",
  },
  robotArmPage: {
    kicker: "INTERACTIVE DEMO / SIX-AXIS ROBOT ARM WORKBENCH",
    titleA: "Robot Arm Simulator",
    titleB: " · full interactive edition",
    lead: "The full-page edition of the demo embedded in the homepage live section: drag the joint sliders, type an IK target, launch the pick-and-place task, or switch the whole palette from the THEME dropdown in the top bar.",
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
    lead: "The full-page edition of the factory demo embedded in the homepage live section: two six-axis robot cells run FK/IK pick-and-place on conveyors, AGVs loop the finished crates into the warehouse, and INJECT FAULT lets you break a cell and watch the alarms, OEE and line interlock react in real time.",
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
    kicker: "04 / ARCHITECTURE",
    titleA: "From simulation kernel to",
    titleB: " digital twin frontend",
    lead:
      "The Python simulation kernel and the web frontend are decoupled through data contracts. The same kernel drives batch experiments and the live browser twin.",
    steps: [
      {
        title: "Simulation kernel",
        tech: "Python · core/ · robots/ · sensors/ · comm/",
        desc: "3DGS environments, URDF robot gaits and control, real sensor physics, NR channels and multi-hop relays. Heavyweight engines are optional and degrade gracefully.",
      },
      {
        title: "Data contracts",
        tech: "JSON animation data · WebSocket frame streams",
        desc: "Simulation and rendering are fully decoupled. Batch runs use JSON animation data; interactive sessions stream live frames over WebSocket.",
      },
      {
        title: "Digital twin frontend",
        tech: "Vue 3 + Three.js + Vite · FastAPI",
        desc: "The web console renders terrain, robots, lidar point clouds and comm links in real time. FastAPI serves the REST API and WebSocket in one process.",
      },
      {
        title: "Intelligent orchestration",
        tech: "Conversational agents · skill system M1–M6",
        desc: "Natural language drives scene construction and experiment execution. The skill system consolidates reusable operations with a fully auditable context observation surface.",
      },
    ],
    ecoTitleA: "Built on",
    ecoTitleB: " tools from the ecosystem",
    ecoLead:
      "No reinventing wheels. Engines, models, road networks and channels each have mature components; AIRobotSim wires them into one pipeline with data contracts.",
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
    kicker: "05 / FAQ",
    titleA: "Think it through",
    titleB: " before you dive in",
    lead:
      "Hardware requirements, deployment, and the relationship with CARLA. Straight answers, no detours.",
    ctaTitleA: "Didn't find your answer?",
    ctaTitleB: " Just ask",
    ctaLead:
      "Open an issue on GitHub. If the answer reveals a gap in the docs, we will fill it in.",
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
    solutions: "场景方案",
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
    badge: "开放仿真平台 · 四种世界等你来探索",
    titleA: "Build Your",
    titleB: "World",
    subtitle:
      "在开放的仿真平台中，探索机器人、城市、无线通信与交互实验。",
    watch: "探索四种世界",
    tryLive: "启动实时实验",
    scrollDown: "向下滚动",
  },
  solutions: {
    kicker: "01 / 四种世界",
    titleA: "一个仿真平台，",
    titleB: "四种世界由你构建。",
    lead:
      "从真实世界的输入，走到可观察、可操作、可理解的模型。每一个世界都是一次完整实验，而不是孤立的展示窗口。",
    dossier: "真实代码，亲手交互。",
    moduleLink: "探索这个世界",
    homePreview: {
      kicker: "交互空间 / 虚拟化学实验室",
      title: "让好奇心，有一座可以亲手操作的实验台。",
      steps: ["选择器材与试剂", "倾倒、搅拌与加热", "观察实时反应反馈"],
    },
    tracks: [
      {
        slug: "wireless",
        title: "看见城市如何保持连接。",
        summary:
          "改变物理场景，通信链路随之响应。把覆盖问题放进空间里理解，而不只看仪表盘上的一个数字。",
        cases: [
          {
            id: "rf-coverage-lab",
            focus:
              "对比 sub-6 GHz、毫米波与太赫兹的覆盖差异，同时观察巡逻机器人的容量、切换与掉线事件。",
          },
        ],
      },
      {
        slug: "robotics",
        title: "把物理模型，变成有意义的任务。",
        summary:
          "从一个关节开始，逐步走向协同任务与生产系统。每一层都允许观察、干预与验证。",
        cases: [
          {
            id: "robot-arm",
            focus: "控制六个关节或给定 IK 目标，跟随自动抓放任务，观察每一个执行状态。",
          },
          {
            id: "smart-factory-twin",
            focus: "连接机械臂单元、传送带与 AGV 物流，注入故障，观察产线遥测与告警联动。",
          },
          {
            id: "mujoco-playground",
            focus: "在浏览器里向真实 MuJoCo 刚体施力，观察实时求解的接触与关节响应。",
          },
          {
            id: "push-alphabet",
            focus: "看两台 UR5e 在 Rapier 孪生中规划推排，公开展示毫米误差与未完成的任务结果。",
          },
        ],
      },
      {
        slug: "city",
        title: "为每一个地方，构建可计算的世界。",
        summary:
          "从一张航拍影像走到可编辑的路网，也可以进入一座有节奏、有角色、正在运转的城市。",
        cases: [
          {
            id: "city-online",
            focus: "把航拍影像转化为分类几何与可编辑路网，继续营造城市并导出结果。",
          },
          {
            id: "city-simulation",
            focus: "在八个地标与城市场景中切换，观察交通、关节动画行人与实时生成的植被。",
          },
        ],
      },
      {
        slug: "home",
        title: "为日常的好奇心，留出实验空间。",
        summary:
          "可交互的空间与实时反馈，同样可以服务家庭、课堂与安全学习，让探索从身边开始。",
        cases: [
          {
            id: "chemlab",
            focus: "选择试剂、加热或搅拌器材，在五组引导实验中观察规则驱动的反应变化。",
          },
        ],
      },
    ],
  },
  demoShowcase: {
    kicker: "02 / 实时实验室",
    titleA: "不止观看，",
    titleB: "亲手运行世界。",
    lead:
      "精选四个实验，邀请你亲自操作。真实模型与交互状态直接在浏览器中运行，无需安装。",
    badge: "4 个真实实验 · 免安装",
    catalog: "探索全部四个仿真模块",
    catalogHint: "15 个实时 Demo，覆盖机器人、城市、通信与虚拟实验。",
  },
  how: {
    kicker: "03 / 工作原理",
    titleA: "从真实世界",
    titleB: "到智能行动",
    lead:
      "把空间数据变成可复现的世界，把实验变成策略与可观测的数字孪生。AI 贯穿这条技术路线，显式模型保证每一步都能解释和审计。",
    steps: [
      {
        title: "感知真实世界",
        tech: "OSM · OpenDRIVE · 3DGS PLY · URDF",
        desc: "真实路网、空间资产与机器人模型通过明确的数据适配器进入系统；缺少真实数据时，可用程序化场景补齐。",
        signal: "REALITY / INPUT",
      },
      {
        title: "构建可计算世界",
        tech: "citymap · gs_ply · map_processing",
        desc: "重建结果不再只是画面：空间几何直接支持高度、碰撞、射线与通信通视查询。",
        signal: "SPACE / GEOMETRY",
      },
      {
        title: "运行统一仿真",
        tech: "simlab.World · robots · sensors · comm",
        desc: "足式机器人、车辆与无人机共享固定步长世界，观测、动作和链路状态在同一时间轴上推进。",
        signal: "WORLD / STEP",
      },
      {
        title: "训练与评测",
        tech: "NavigationEnv · REINFORCE · DAgger",
        desc: "训练轻量策略，对照固定种子基线，用可复现指标评估算法，而不是依赖一次偶然成功的运行。",
        signal: "POLICY / METRICS",
      },
      {
        title: "决策与编排",
        tech: "SLAM · planning · Agent · ScenarioSpec",
        desc: "几何规划器与学习策略输出动作；Agent 通过确定性 API 编排实验，而不是直接驱动机器人关节。",
        signal: "INTENT / ACTION",
      },
      {
        title: "交付数字孪生",
        tech: "JSON · WebSocket · Three.js · TwinSync",
        desc: "批量实验与实时会话共享数据契约，把机器人、传感器、链路和 KPI 呈现为可观测的孪生世界。",
        signal: "FRAME / FEEDBACK",
      },
    ],
    ai: {
      kicker: "AI / 贯穿整个闭环",
      title: "在确定性的世界之上，负责学习与实验编排",
      desc: "AI 帮助组织实验、学习策略；仿真内核始终保持显式、可观测、可复现。",
      capabilities: [
        { title: "空间智能", desc: "CV 几何基线 + 外部 3DGS 资产" },
        { title: "实验生成", desc: "自然语言 → ScenarioSpec" },
        { title: "策略学习", desc: "REINFORCE + 模仿学习" },
        { title: "技能与监督", desc: "M1–M6 · 可审计人工审批" },
      ],
    },
    diagram: {
      label: "AIRobotSim / 技术路线",
      caption: "数据成为世界，实验形成决策，结果回流为新的证据。",
      loop: "TELEMETRY / 新证据回流",
      routeLabel: "真实世界 → 数字世界 → 策略 → 数字孪生",
      evolutionLabel: "项目演进路径",
      evolution: [
        { label: "当前", value: "Python 内核 + Web 孪生" },
        { label: "已耦合", value: "CARLA L2 位姿镜像" },
        { label: "下一阶段 / D0", value: "UE 桌面端 · 验证进行中" },
      ],
      note: "实线流程为当前能力 · D0 仅表示工程底座，不代表完整 UE 应用已经交付",
    },
    demo: {
      eyebrow: "真实 DEMO / 技术巡览",
      titleA: "让技术路线，",
      titleB: "动起来",
      lead: "六个真实镜头，一条完整实验链。画面展示系统如何运转，旁边的解说解释每一步证明了什么。",
      play: "播放技术巡览",
      pause: "暂停",
      replay: "重新播放",
      chaptersLabel: "章节导航",
      progressLabel: "视频进度",
      timeLabel: "播放时间",
      clickHint: "点击章节，直接跳转到对应片段",
      transcriptLabel: "你正在看到的画面",
      openDemo: "进入实时仿真",
      loading: "正在加载真实 Demo 录制",
      autoplayError: "浏览器阻止了自动播放。点击播放即可开始。",
      mediaError: "视频暂时无法加载。可以重试，或进入实时 Demo 查看。",
      freezeError: "当前浏览器暂停了预览。可以重试，或进入实时 Demo 查看。",
      controlsLabel: "视频播放控制",
      sourceLabel: "素材来源 /",
      currentLabel: "当前章节",
    },
  },
  features: {
    kicker: "02 / 核心能力",
    titleA: "真实世界保真度 ×",
    titleB: " 可复现仿真",
    lead:
      "每一项能力都对应一个可复现实验。画面上的指标来自真实计算，而不是美术绘制。",
    items: [
      {
        title: "3DGS 高保真空间底座",
        desc: "以 3D Gaussian Splatting 重建的真实场景直接作为仿真环境，替代低保真白模，让感知与交互算法在照片级世界中训练验证。",
      },
      {
        title: "真实 URDF 机器人",
        desc: "直接加载 Unitree 系列等真实机器人模型，覆盖 10 种运动形态：四足、人形、四旋翼与轮式平台。",
      },
      {
        title: "物理级传感器模型",
        desc: "相机、LiDAR 与 GNSS 的物理模型逐帧输出 RGB、点云、深度和语义分割，并对齐到同一时间轴。",
      },
      {
        title: "集群通信仿真",
        desc: "NR 统计信道与多跳中继路由按 SNR 逐帧计算链路质量，真实反映移动节点的中断与恢复。",
      },
      {
        title: "真实城市路网接入",
        desc: "OSM 衍生的深圳路网包含 392 条道路与 97.3 km，经 OpenDRIVE 在运行时加载，并带有 1,080 栋真实建筑体量。",
      },
      {
        title: "智能体编排",
        desc: "对话式 Agent 与 M1 到 M6 的技能系统编排仿真流程，用自然语言驱动场景构建与实验执行。",
      },
    ],
  },
  demoWall: {
    kicker: "03 / 演示视频",
    titleA: "每个能力，",
    titleB: "一个可复现实验",
    lead:
      "从城市编队到城际中继，从暴雨夜间驾驶到十类机器人任务全景，每一段视频都由仿真管线自动录制，HUD 指标实时计算。",
    all: "全部",
    close: "关闭",
  },
  demoMatrix: {
    kicker: "04 / 在线体验矩阵",
    titleA: "一整面小窗口，",
    titleB: "每个都在实时运行",
    lead:
      "每个小窗口都是一个正在浏览器中实时运行的 Demo。点击任意窗口即可全屏展开，亲自上手操作。",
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
      "下方内核能力已可无头运行。该模块的交互式浏览器 demo 已在规划中，敬请期待。",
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
    lead: "与主页在线体验区同一个 demo 的完整页面：两台六轴机械臂单元在传送带上执行 FK/IK 抓取码垛，AGV 环线把成品送进仓库。点 INJECT FAULT 还能注入故障，实时观察告警、OEE 与产线互锁的联动。",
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
    kicker: "04 / 技术架构",
    titleA: "从仿真内核到",
    titleB: " 数字孪生前端",
    lead:
      "Python 仿真内核与 Web 前端通过数据契约解耦。同一套内核既驱动批处理实验，也驱动浏览器中的实时孪生。",
    steps: [
      {
        title: "仿真内核",
        tech: "Python · core/ · robots/ · sensors/ · comm/",
        desc: "3DGS 高保真环境、URDF 机器人步态与控制、真实传感器物理、NR 信道与多跳中继。重型引擎可选，并支持优雅降级。",
      },
      {
        title: "数据契约",
        tech: "JSON 动画数据 · WebSocket 帧流",
        desc: "仿真与渲染彻底解耦。批处理使用 JSON 动画数据；交互式会话通过 WebSocket 传输实时帧流。",
      },
      {
        title: "数字孪生前端",
        tech: "Vue 3 + Three.js + Vite · FastAPI",
        desc: "Web 控制台实时渲染地形、机器人、激光点云与通信链路；FastAPI 在同一进程中托管 REST API 与 WebSocket。",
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
      "不另起炉灶。引擎、模型、路网与信道各有成熟组件，AIRobotSim 用数据契约把它们接成一条完整管线。",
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
    kicker: "05 / 常见问题",
    titleA: "想清楚了",
    titleB: "再上手",
    lead:
      "硬件门槛、部署方式，以及与 CARLA 的关系。直接回答，不绕弯子。",
    ctaTitleA: "没找到答案？",
    ctaTitleB: " 直接来问",
    ctaLead:
      "在 GitHub Issues 提出你的问题。如果答案是文档缺了一块，我们会补上。",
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
