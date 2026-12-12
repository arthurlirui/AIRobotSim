"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowLeft, Cpu, FlaskConical, Radio, Building2, Home, ExternalLink } from "lucide-react";
import type { DemoItem, ModuleItem } from "@/lib/content";
import { pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import DemoGrid from "@/components/DemoGrid";

/** 模块 slug -> 顶栏图标 */
const MODULE_ICONS: Record<string, typeof Radio> = {
  wireless: Radio,
  robotics: Cpu,
  city: Building2,
  home: Home,
};

/**
 * /modules/[slug] 模块页：模块叙事 Hero + 内核能力卡 + 该模块的实时 demo 网格。
 * 与首页共用 DemoGrid（小窗口 + 全屏弹层）。
 */
export default function ModulePage({
  module: mod,
  demos,
  modules,
}: {
  module: ModuleItem;
  demos: DemoItem[];
  modules: ModuleItem[];
}) {
  const { lang, t } = useI18n();
  const Icon = MODULE_ICONS[mod.slug] ?? FlaskConical;
  const others = modules.filter((m) => m.slug !== mod.slug);

  return (
    <main className="flex flex-1 flex-col">
      {/* 模块 Hero */}
      <section className="section-grid relative pb-16 pt-32">
        <div className="mx-auto max-w-6xl px-6">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <Link
              href="/#demo"
              className="mb-8 inline-flex items-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.modulePage.back}
            </Link>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-3xl">
                <p className="mb-3 flex items-center gap-2 font-mono text-xs tracking-widest text-cyan-400">
                  <Icon className="h-3.5 w-3.5" />
                  {t.modulePage.kicker}
                </p>
                <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                  {pick(mod, "name", lang)}
                </h1>
                <p className="mt-4 text-lg text-zinc-300">{pick(mod, "tagline", lang)}</p>
                <p className="mt-4 leading-7 text-zinc-400">{pick(mod, "description", lang)}</p>
              </div>
              <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-xs text-zinc-400">
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400"
                  aria-hidden
                />
                {t.modulePage.demoCount.replace("{n}", String(demos.length))}
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 实时 demo 网格（无 demo 时展示建设中占位） */}
      <section className="section-grid relative py-8">
        <div className="mx-auto max-w-6xl px-6">
          <p className="mb-8 font-mono text-xs tracking-widest text-cyan-400">
            {t.modulePage.demosKicker}
          </p>
          {demos.length > 0 ? (
            <DemoGrid demos={demos} />
          ) : (
            <div className="glass flex flex-col items-center gap-3 rounded-2xl px-8 py-16 text-center">
              <Radio className="h-8 w-8 text-zinc-500" aria-hidden />
              <p className="text-sm font-semibold">{t.modulePage.emptyTitle}</p>
              <p className="max-w-md text-xs leading-6 text-zinc-500">
                {t.modulePage.emptyDesc}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 生态外链卡（modules.json links，缺省不渲染） */}
      {mod.links?.length ? (
        <section className="section-grid relative py-8">
          <div className="mx-auto max-w-6xl px-6">
            <p className="mb-8 font-mono text-xs tracking-widest text-cyan-400">
              {t.modulePage.linksKicker}
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {mod.links.map((l, i) => (
                <motion.a
                  key={i}
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.45, delay: (i % 2) * 0.08 }}
                  className={cn(
                    "glass group flex items-start gap-4 rounded-2xl p-6 transition-all",
                    "hover:border-cyan-400/30 hover:shadow-[0_0_50px_-18px_rgba(34,211,238,0.4)]"
                  )}
                >
                  <ExternalLink
                    className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-100">
                      {pick(l, "title", lang)}
                      {l.badge ? (
                        <span className="rounded-full border border-cyan-400/30 px-2 py-0.5 font-mono text-[10px] tracking-wide text-cyan-300">
                          {pick(l, "badge", lang)}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-1.5 block text-xs leading-6 text-zinc-400">
                      {pick(l, "desc", lang)}
                    </span>
                  </span>
                </motion.a>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 内核能力卡 */}
      <section className="section-grid relative py-16">
        <div className="mx-auto max-w-6xl px-6">
          <p className="mb-8 font-mono text-xs tracking-widest text-cyan-400">
            {t.modulePage.capabilitiesKicker}
          </p>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {mod.capabilities.map((c, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.45, delay: (i % 2) * 0.08 }}
                className="glass rounded-2xl p-6"
              >
                <h3 className="text-sm font-semibold text-zinc-100">{pick(c, "title", lang)}</h3>
                <p className="mt-2 text-xs leading-6 text-zinc-400">{pick(c, "desc", lang)}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 其他模块导航 */}
      <section className="section-grid relative py-12">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {others.map((m) => {
              const OtherIcon = MODULE_ICONS[m.slug] ?? FlaskConical;
              return (
                <a
                  key={m.slug}
                  href={`/modules/${m.slug}`}
                  className={cn(
                    "glass group flex items-center gap-3 rounded-2xl px-5 py-4 transition-all",
                    "hover:border-cyan-400/30 hover:shadow-[0_0_50px_-18px_rgba(34,211,238,0.4)]"
                  )}
                >
                  <OtherIcon className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">
                      {pick(m, "name", lang)}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      {pick(m, "tagline", lang)}
                    </span>
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>
    </main>
  );
}
