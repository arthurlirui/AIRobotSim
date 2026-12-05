"use client";

import { motion } from "motion/react";
import { Cpu, Database, MonitorSmartphone, Sparkles } from "lucide-react";

const STEPS = [
  {
    icon: Cpu,
    step: "01",
    title: "仿真内核",
    tech: "Python · core/ · robots/ · sensors/ · comm/",
    desc: "3DGS 高保真环境、URDF 机器人步态与控制、真实传感器物理、NR 信道与多跳中继 —— 重型引擎可选、优雅降级。",
  },
  {
    icon: Database,
    step: "02",
    title: "数据契约",
    tech: "JSON 动画数据 · WebSocket 帧流",
    desc: "仿真与渲染彻底解耦：批处理走 JSON 动画数据，交互式会话走 WebSocket 实时帧流，两端独立演进。",
  },
  {
    icon: MonitorSmartphone,
    step: "03",
    title: "数字孪生前端",
    tech: "Vue 3 + Three.js + Vite · FastAPI",
    desc: "Web 控制台实时渲染地形、机器人、激光点云与通信链路；FastAPI 同进程托管 REST API 与 WebSocket。",
  },
  {
    icon: Sparkles,
    step: "04",
    title: "智能编排",
    tech: "Agent 对话式编排 · 技能系统 M1–M6",
    desc: "自然语言驱动场景构建与实验执行，技能系统沉淀可复用操作，上下文观测面全程可审计。",
  },
];

/* 生态集成 hub-spoke：中心 = 仿真内核，辐条 = 协同工具（均为仓库实际使用的组件） */
const HUB = { x: 50, y: 46 };
const SPOKES = [
  { name: "CARLA", role: "重型仿真引擎", x: 16, y: 16 },
  { name: "3DGS", role: "空间底座", x: 50, y: 6 },
  { name: "URDF", role: "机器人模型", x: 84, y: 16 },
  { name: "Three.js", role: "数字孪生前端", x: 90, y: 52 },
  { name: "FastAPI", role: "服务与帧流", x: 72, y: 86 },
  { name: "Sionna", role: "NR 信道", x: 28, y: 86 },
  { name: "OpenStreetMap", role: "真实路网", x: 10, y: 52 },
];

export default function Pipeline() {
  return (
    <section id="pipeline" className="section-grid relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            05 / 技术架构
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            从仿真内核到
            <span className="text-gradient"> 数字孪生前端</span>
          </h2>
          <p className="mt-4 text-zinc-400">
            Python 仿真内核与 Web 前端通过数据契约解耦 —— 同一套内核既驱动批处理实验，也驱动浏览器里的实时孪生。
          </p>
        </motion.div>

        <div className="relative grid grid-cols-1 gap-4 md:grid-cols-4">
          {/* 连接线 */}
          <div className="pointer-events-none absolute left-0 right-0 top-10 hidden h-px bg-gradient-to-r from-transparent via-cyan-400/40 to-transparent md:block" />
          {STEPS.map((s, i) => (
            <motion.div
              key={s.step}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.12 }}
              className="glass relative rounded-2xl p-6"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 ring-1 ring-cyan-400/30">
                <s.icon className="h-6 w-6 text-cyan-300" />
              </div>
              <span className="absolute right-5 top-5 font-mono text-2xl font-bold text-white/10">
                {s.step}
              </span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1 font-mono text-[11px] leading-5 text-cyan-300/80">
                {s.tech}
              </p>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{s.desc}</p>
            </motion.div>
          ))}
        </div>

        {/* 生态集成 hub-spoke 图 —— 借鉴 Sutro "Works in the tools you already use" */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="mt-20"
        >
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="text-xl font-bold sm:text-2xl">
                用的都是
                <span className="text-gradient"> 生态里现成的工具</span>
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
                不另起炉灶：引擎、模型、路网、信道各有成熟组件，AIRobotSim 用数据契约把它们接成一条管线。
              </p>
            </div>
            <span className="glass hidden rounded-full px-4 py-1.5 font-mono text-xs text-zinc-400 md:block">
              7 个生态组件 · 1 条数据契约
            </span>
          </div>

          {/* 桌面端：hub-spoke 连线图 */}
          <div className="relative hidden h-[420px] lg:block">
            <svg
              className="absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="spoke-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#67e8f9" />
                  <stop offset="100%" stopColor="#a78bfa" />
                </linearGradient>
              </defs>
              {SPOKES.map((s) => (
                <line
                  key={s.name}
                  className="spoke-line"
                  x1={`${HUB.x}%`}
                  y1={`${HUB.y}%`}
                  x2={`${s.x}%`}
                  y2={`${s.y}%`}
                  stroke="url(#spoke-grad)"
                  strokeWidth="1"
                  strokeOpacity="0.45"
                />
              ))}
            </svg>

            {/* 中心节点 */}
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${HUB.x}%`, top: `${HUB.y}%` }}
            >
              <div className="flex flex-col items-center rounded-2xl bg-gradient-to-br from-cyan-400/25 to-violet-500/25 px-6 py-4 text-center ring-1 ring-cyan-400/40 shadow-[0_0_60px_-15px_rgba(34,211,238,0.5)]">
                <span className="font-mono text-sm font-bold text-white">AIRobotSim</span>
                <span className="mt-0.5 font-mono text-[10px] text-cyan-200/80">
                  仿真内核 · 数据契约
                </span>
              </div>
            </div>

            {/* 辐条节点 */}
            {SPOKES.map((s) => (
              <div
                key={s.name}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${s.x}%`, top: `${s.y}%` }}
              >
                <div className="glass flex flex-col items-center rounded-xl px-4 py-2.5 text-center transition-colors hover:border-cyan-400/40">
                  <span className="font-mono text-xs font-semibold text-zinc-200">{s.name}</span>
                  <span className="mt-0.5 text-[10px] text-zinc-500">{s.role}</span>
                </div>
              </div>
            ))}
          </div>

          {/* 移动端：退化为简单网格 */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:hidden">
            {SPOKES.map((s) => (
              <div
                key={s.name}
                className="glass flex flex-col items-center rounded-xl px-3 py-3 text-center"
              >
                <span className="font-mono text-xs font-semibold text-zinc-200">{s.name}</span>
                <span className="mt-0.5 text-[10px] text-zinc-500">{s.role}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
