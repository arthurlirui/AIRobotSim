"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import type { DemoItem, ModuleItem } from "@/lib/content";
import { pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import DemoGrid from "@/components/DemoGrid";

/**
 * 首页「在线体验矩阵」：按四大模块（无线 6G / 机器人 / 城市 / 居家）筛选
 * 实时 demo 小窗口，网格与全屏弹层交互复用 DemoGrid。
 */
export default function DemoMatrix({
  demos,
  modules,
}: {
  demos: DemoItem[];
  modules: ModuleItem[];
}) {
  const { lang, t } = useI18n();
  // null = 全部；否则为模块 slug
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  const visible = useMemo(
    () => (activeSlug ? demos.filter((d) => d.category === activeSlug) : demos),
    [demos, activeSlug]
  );

  const countFor = (slug: string) => demos.filter((d) => d.category === slug).length;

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
              {t.demoMatrix.kicker}
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {t.demoMatrix.titleA}
              <span className="text-gradient">{t.demoMatrix.titleB}</span>
            </h2>
            <p className="mt-4 text-zinc-400">{t.demoMatrix.lead}</p>
          </div>
          <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-xs text-zinc-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden />
            {t.demoMatrix.count.replace("{n}", String(demos.length))}
          </span>
        </motion.div>

        {/* 模块筛选 tab：全部 + 四大模块（带各自 demo 数） */}
        <div className="mb-8 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSlug(null)}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
              activeSlug === null
                ? "bg-gradient-to-r from-cyan-400 to-violet-500 text-black"
                : "glass text-zinc-400 hover:text-white"
            )}
          >
            {t.demoMatrix.filterAll}
            <span className="ml-1.5 font-mono text-[10px] opacity-70">{demos.length}</span>
          </button>
          {modules.map((m) => (
            <button
              key={m.slug}
              type="button"
              onClick={() => setActiveSlug(m.slug)}
              className={cn(
                "rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
                activeSlug === m.slug
                  ? "bg-gradient-to-r from-cyan-400 to-violet-500 text-black"
                  : "glass text-zinc-400 hover:text-white"
              )}
            >
              {pick(m, "name", lang)}
              <span className="ml-1.5 font-mono text-[10px] opacity-70">{countFor(m.slug)}</span>
            </button>
          ))}
          {activeSlug && (
            <a
              href={`/modules/${activeSlug}`}
              className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-cyan-300 transition-colors hover:text-cyan-200"
            >
              {t.demoMatrix.modulePage}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <DemoGrid demos={visible} />
      </div>
    </section>
  );
}
