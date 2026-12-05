"use client";

import { motion } from "motion/react";
import { ExternalLink, MousePointerClick } from "lucide-react";
import type { DemoItem } from "@/lib/content";

export default function LiveDemo({ demos }: { demos: DemoItem[] }) {
  const demo = demos[0];
  if (!demo) return null;

  return (
    <section id="demo" className="section-grid relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-12 flex flex-wrap items-end justify-between gap-6"
        >
          <div className="max-w-2xl">
            <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
              04 / 在线体验
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              不止是视频，
              <span className="text-gradient">上手玩一下</span>
            </h2>
            <p className="mt-4 text-zinc-400">{demo.description}</p>
          </div>
          <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-xs text-zinc-400">
            <MousePointerClick className="h-3.5 w-3.5 text-cyan-300" />
            拖拽旋转 · 滚轮缩放
          </span>
        </motion.div>

        {/* 浏览器窗口外框 */}
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7 }}
          className="glass overflow-hidden rounded-2xl"
        >
          <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-4 py-3">
            <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
            <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
            <span className="h-3 w-3 rounded-full bg-[#28c840]" />
            <span className="ml-4 flex-1 truncate rounded-md bg-black/30 px-3 py-1 font-mono text-xs text-zinc-500">
              airobotsim.site/demos/threejs_city_demo.html
            </span>
            <ExternalLink className="h-3.5 w-3.5 text-zinc-600" />
          </div>
          <iframe
            src={demo.src}
            title={demo.title}
            loading="lazy"
            allow="fullscreen"
            className="aspect-[16/9] w-full bg-black"
          />
        </motion.div>

        <p className="mt-4 text-center text-xs text-zinc-600">
          场景由 citymap 白模 + 程序化细节层实时生成，单文件自包含 · Three.js 实时渲染
        </p>
      </div>
    </section>
  );
}
