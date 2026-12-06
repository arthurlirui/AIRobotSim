"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, Maximize2, MousePointerClick, Palette } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** 嵌入模式：隐藏装饰覆盖层、英雄机位、干净的默认卡片布局 */
const DEMO_SRC = "/demos/robot-arm-simulator/index.html?embed=1";

export default function RobotArmDemo() {
  const { t } = useI18n();
  const copy = t.robotArmPage;

  return (
    <section className="mx-auto w-full max-w-[1720px] px-4 pb-16 pt-20 sm:px-6">
      {/* 紧凑页头：demo 占据首屏主体 */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">
            {copy.titleA}
            <span className="text-gradient">{copy.titleB}</span>
          </h1>
          <p className="mt-1 hidden max-w-3xl text-xs leading-5 text-zinc-500 sm:block">
            {copy.lead}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <Link
            href="/"
            className="glass flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-zinc-300 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {copy.back}
          </Link>
          <a
            href={DEMO_SRC}
            target="_blank"
            rel="noopener noreferrer"
            className="glass flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs text-zinc-300 transition-colors hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            {copy.fullscreen}
          </a>
        </div>
      </div>

      {/* 浏览器窗口外框：全高 iframe，demo 居中占据视口大部分 */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="glass overflow-hidden rounded-2xl"
      >
        <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-4 py-2.5">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          <span className="ml-4 flex-1 truncate rounded-md bg-black/30 px-3 py-1 font-mono text-xs text-zinc-500">
            airobotsim.site{DEMO_SRC}
          </span>
        </div>
        <iframe
          src={DEMO_SRC}
          title="Robot Arm Simulator"
          loading="lazy"
          allow="fullscreen"
          className="w-full bg-black"
          style={{ height: "calc(100dvh - 13rem)", minHeight: 560 }}
        />
      </motion.div>

      {/* 操作与主题提示 */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-zinc-500">
        <span className="glass flex items-center gap-2 rounded-full px-4 py-2">
          <MousePointerClick className="h-3.5 w-3.5 text-cyan-300" />
          {copy.hint}
        </span>
        <span className="glass flex items-center gap-2 rounded-full px-4 py-2">
          <Palette className="h-3.5 w-3.5 text-cyan-300" />
          {copy.themeHint}
        </span>
      </div>

      {/* 能力点：下移到首屏之后 */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {copy.features.map((f) => (
          <div key={f.title} className="glass rounded-xl p-4">
            <h3 className="text-sm font-semibold text-zinc-100">{f.title}</h3>
            <p className="mt-1 text-xs leading-5 text-zinc-500">{f.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
