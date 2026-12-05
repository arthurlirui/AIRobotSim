"use client";

import { motion } from "motion/react";
import {
  Boxes,
  Bot,
  Radio,
  Eye,
  Map,
  BrainCircuit,
} from "lucide-react";
import { cn } from "@/lib/utils";

const FEATURES = [
  {
    icon: Boxes,
    title: "3DGS 高保真空间底座",
    desc: "以 3D Gaussian Splatting 重建真实场景作为仿真环境，替代低保真白模，让感知与交互算法在照片级世界中训练验证。",
    className: "md:col-span-2",
  },
  {
    icon: Bot,
    title: "真实 URDF 机器人",
    desc: "Unitree 系列等真实机器人模型直接加载，10 种运动形态：四足、双足人形、四旋翼、轮式……",
    className: "",
  },
  {
    icon: Eye,
    title: "物理级传感器模型",
    desc: "相机 / LiDAR / GNSS 真实传感器物理模型，RGB、点云、深度、语义分割同帧对齐。",
    className: "",
  },
  {
    icon: Radio,
    title: "集群通信仿真",
    desc: "NR 统计信道 + 多跳中继路由，链路质量按 SNR 逐帧计算，真实反映移动节点的链路中断。",
    className: "",
  },
  {
    icon: Map,
    title: "真实城市路网接入",
    desc: "OSM 衍生深圳路网（392 条道路 / 97.3 km）经 OpenDRIVE 运行时加载，1,080 栋真实建筑体量。",
    className: "md:col-span-2",
  },
  {
    icon: BrainCircuit,
    title: "智能体编排",
    desc: "对话式 Agent 编排仿真流程 + 技能系统（M1–M6），用自然语言驱动场景构建与实验。",
    className: "md:col-span-2",
  },
];

export default function Features() {
  return (
    <section id="features" className="section-grid relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            02 / 核心能力
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            真实世界保真度 ×
            <span className="text-gradient"> 可复现仿真</span>
          </h2>
          <p className="mt-4 text-zinc-400">
            每一项能力都对应一个可复现实验：画面上的每个指标 —— 链路质量、传感器读数、任务状态 ——
            都来自真实计算，而非美术绘制。
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.06 }}
              className={cn(
                "glass group relative overflow-hidden rounded-2xl p-6 transition-colors hover:border-cyan-400/30",
                f.className
              )}
            >
              <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-cyan-400/10 blur-3xl transition-opacity opacity-0 group-hover:opacity-100" />
              <f.icon className="h-7 w-7 text-cyan-300" />
              <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{f.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
