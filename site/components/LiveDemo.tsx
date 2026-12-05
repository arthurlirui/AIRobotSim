"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ExternalLink, MousePointerClick } from "lucide-react";
import type { DemoItem } from "@/lib/content";

export default function LiveDemo({ demos }: { demos: DemoItem[] }) {
  const [activeId, setActiveId] = useState(demos[0]?.id);
  const demo = demos.find((d) => d.id === activeId) ?? demos[0];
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
            {demo.hint ?? "拖拽旋转 · 滚轮缩放"}
          </span>
        </motion.div>

        {/* demo 切换标签 */}
        {demos.length > 1 && (
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="在线 Demo 列表">
            {demos.map((d) => {
              const active = d.id === demo.id;
              return (
                <button
                  key={d.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveId(d.id)}
                  className={`rounded-full px-4 py-2 text-xs font-medium transition-colors ${
                    active
                      ? "bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/40"
                      : "glass text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {d.title}
                </button>
              );
            })}
          </div>
        )}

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
              airobotsim.site{demo.src}
            </span>
            <ExternalLink className="h-3.5 w-3.5 text-zinc-600" />
          </div>
          {/* key 切换时强制重挂载，避免多个 WebGL 上下文并存 */}
          <iframe
            key={demo.id}
            src={demo.src}
            title={demo.title}
            loading="lazy"
            allow="fullscreen"
            className="aspect-[16/9] w-full bg-black"
          />
        </motion.div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {demo.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-white/10 px-3 py-1 font-mono text-[11px] text-zinc-500"
            >
              {tag}
            </span>
          ))}
        </div>
        <p className="mt-3 text-center text-xs text-zinc-600">
          {demo.footnote ?? "Three.js 实时渲染 · 纯浏览器运行"}
        </p>
      </div>
    </section>
  );
}
