"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { cn } from "@/lib/utils";

/* 左列 4 步说明 —— 借鉴 Sutro "Connect → Walk through → It runs → Read the log" 句式 */
const STEPS = [
  {
    step: "01",
    title: "构建场景",
    tech: "Agent 编排 · citymap · OSM",
    desc: "一句话描述任务，或直接接入 OSM 真实路网 —— 城市白模、建筑体量、机器人编队、环境条件全部程序化生成。",
  },
  {
    step: "02",
    title: "启动仿真",
    tech: "数据契约 · JSON / WebSocket",
    desc: "仿真内核与渲染前端解耦。批处理走 JSON 动画数据，交互式会话走 WebSocket 实时帧流，两端独立演进。",
  },
  {
    step: "03",
    title: "观测执行",
    tech: "上下文观测面 · 逐条日志",
    desc: "智能体读取了什么、决定了什么、改变了什么 —— 每一步都记录在案，随时导出审计。",
  },
  {
    step: "04",
    title: "人工确认",
    tech: "审批 · 技能系统 M1–M6",
    desc: "敏感操作停下等待批准，批准后继续执行并沉淀为可复用技能。机器干活，人守关口。",
  },
];

/* 右侧粘性窗口的 4 个面板（纯前端模拟的观测面） */
function PanelScene() {
  const rows = [
    ["城市路网", "深圳福田 · 392 条道路 / 97.3 km"],
    ["机器人编队", "4 × 四足 + 1 × 巡检四旋翼"],
    ["环境条件", "正午 · 晴 · 风力 3 级"],
    ["通信网络", "NR 信道 · 3 基站 + 多跳中继"],
  ];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">场景配置 · 深圳福田巡检</span>
        <span className="status-pill status-ready">场景就绪</span>
      </div>
      <div className="flex flex-col divide-y divide-white/5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-3">
            <span className="font-mono text-xs text-zinc-500">{k}</span>
            <span className="text-right text-xs text-zinc-200">{v}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        场景由自然语言指令生成：「在深圳福田路网上，派 4 台四足和 1 架无人机巡检基站」
      </p>
    </div>
  );
}

function PanelBoot() {
  const lines = [
    ["09:41:02", "加载 OSM 路网：392 条道路 / 97.3 km"],
    ["09:41:04", "生成建筑体量：1,080 栋（最高 376 m）"],
    ["09:41:07", "初始化机器人：4 × 四足 + 1 × 四旋翼"],
    ["09:41:09", "NR 信道就绪：3 基站 · 多跳中继路由"],
    ["09:41:10", "WebSocket 帧流已连接 → ws://localhost:8765"],
  ];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">仿真启动日志</span>
        <span className="status-pill status-running">运行中</span>
      </div>
      <div className="flex flex-col">
        {lines.map(([t, l]) => (
          <div key={t} className="log-line">
            <time>{t}</time>
            <span className="text-zinc-300">{l}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        内核与渲染各自独立扩缩容 —— 关掉浏览器，仿真照常推进。
      </p>
    </div>
  );
}

function PanelRun() {
  const lines = [
    ["09:42:15", "收到任务：「巡检 3 号基站并回传画面」"],
    ["09:42:16", "规划路径：1.2 km · 预计 4 分钟"],
    ["09:43:02", "避让行人 ×2 · 重新规划局部路径"],
    ["09:44:30", "抵达 3 号基站 · 开始盘旋拍摄"],
    ["09:45:11", "回传画面 24 帧 · 链路 SNR 18.4 dB"],
  ];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">上下文观测面 · 任务日志</span>
        <span className="status-pill status-running">任务执行中</span>
      </div>
      <div className="flex flex-col">
        {lines.map(([t, l]) => (
          <div key={t} className="log-line">
            <time>{t}</time>
            <span className="text-zinc-300">{l}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        每条日志可回溯到源数据帧 —— 不是事后补写，是运行时记下的。
      </p>
    </div>
  );
}

function PanelApproval() {
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">审批队列</span>
        <span className="status-pill status-waiting">等待人工确认</span>
      </div>
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
        <h4 className="text-sm font-semibold text-amber-200">
          无人机请求进入边界限飞区
        </h4>
        <p className="mt-1.5 text-xs leading-5 text-zinc-400">
          3 号基站东侧 40 m，当前风力 5 级。超出预设安全边界，已暂停等待。
        </p>
        <div className="mt-4 flex gap-2.5">
          <button className="flex-1 rounded-lg bg-gradient-to-r from-cyan-400 to-violet-500 px-3 py-2 text-xs font-semibold text-black">
            批准绕行
          </button>
          <button className="glass flex-1 rounded-lg px-3 py-2 text-xs font-semibold text-zinc-300">
            暂停任务
          </button>
        </div>
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        批准后将沉淀为技能：基站巡检-03 · 下次同场景自动复用
      </p>
    </div>
  );
}

const PANELS = [PanelScene, PanelBoot, PanelRun, PanelApproval];

function StepItem({
  index,
  onActive,
  active,
}: {
  index: number;
  onActive: (i: number) => void;
  active: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-45% 0px -45% 0px" });
  const s = STEPS[index];

  useEffect(() => {
    if (inView) onActive(index);
  }, [inView, index, onActive]);

  return (
    <motion.div
      ref={ref}
      onClick={() => onActive(index)}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay: index * 0.08 }}
      className={cn(
        "glass relative cursor-pointer rounded-2xl p-6 transition-colors duration-300",
        active
          ? "border-cyan-400/30 shadow-[0_0_50px_-20px_rgba(34,211,238,0.45)]"
          : "hover:border-white/20"
      )}
    >
      <div className="flex items-baseline justify-between">
        <h3 className={cn("font-semibold transition-colors", active ? "text-white" : "text-zinc-300")}>
          {s.title}
        </h3>
        <span
          className={cn(
            "font-mono text-2xl font-bold transition-colors",
            active ? "text-cyan-300/40" : "text-white/10"
          )}
        >
          {s.step}
        </span>
      </div>
      <p className="mt-1 font-mono text-[11px] leading-5 text-cyan-300/80">{s.tech}</p>
      <p className="mt-2 text-sm leading-6 text-zinc-400">{s.desc}</p>
      {active && (
        <motion.span
          layoutId="how-step-indicator"
          className="absolute inset-y-4 -left-px w-px rounded bg-gradient-to-b from-cyan-400 to-violet-500"
        />
      )}
    </motion.div>
  );
}

export default function HowItWorks() {
  const [active, setActive] = useState(0);
  const Panel = PANELS[active];

  return (
    <section id="how" className="relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            01 / 工作原理
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            它运行，
            <span className="text-gradient">你观测</span>
          </h2>
          <p className="mt-4 text-zinc-400">
            从一句话任务描述到一次可审计的仿真实验 —— 场景构建、内核启动、逐步执行、敏感操作停下等批准。
            右侧窗口随每一步切换。
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr,1.1fr] lg:gap-14">
          {/* 左列步骤 */}
          <div className="flex flex-col gap-4">
            {STEPS.map((_, i) => (
              <StepItem key={i} index={i} onActive={setActive} active={active === i} />
            ))}
          </div>

          {/* 右列粘性产品窗口 */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.7 }}
              className="glass overflow-hidden rounded-2xl bg-[#0a0a12]"
            >
              {/* 窗口 chrome */}
              <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-4 py-3">
                <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
                <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
                <span className="h-3 w-3 rounded-full bg-[#28c840]" />
                <span className="ml-4 flex-1 truncate font-mono text-xs text-zinc-500">
                  airobotsim · 仿真观测面
                </span>
              </div>
              {/* 面板切换 */}
              <div className="flex min-h-[340px] flex-col p-5 sm:min-h-[360px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.3 }}
                  >
                    <Panel />
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
            <p className="mt-4 text-center text-xs text-zinc-600">
              界面为演示模拟 · 实际观测面随仿真会话实时输出
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
