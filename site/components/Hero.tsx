"use client";

import dynamic from "next/dynamic";
import { motion } from "motion/react";
import { ArrowDown, ArrowUpRight, Play } from "lucide-react";
import { GithubIcon } from "@/components/icons";
import { getMetadata, pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";

const CityScene = dynamic(() => import("./CityScene"), {
  ssr: false,
  loading: () => null,
});

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
};

export default function Hero() {
  const meta = getMetadata();
  const { lang, t } = useI18n();

  return (
    <section id="top" className="relative h-svh min-h-[680px] overflow-hidden">
      {/* 3D 城市背景 */}
      <div className="absolute inset-0">
        <CityScene />
      </div>
      {/* 上下渐晕，保证文字可读 */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050508]/70 via-transparent to-[#050508]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,#050508_100%)]" />

      <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col items-start justify-center px-6 pb-28 pt-24 text-left">
        <motion.div
          {...fadeUp}
          transition={{ duration: 0.7, delay: 0.1 }}
          className="glass mb-6 flex items-center gap-2 rounded-full px-4 py-1.5 text-xs text-cyan-300"
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
          {t.hero.badge}
        </motion.div>

        <motion.h1
          {...fadeUp}
          transition={{ duration: 0.7, delay: 0.25 }}
          className="max-w-5xl text-5xl font-semibold leading-[0.98] tracking-[-0.045em] sm:text-7xl lg:text-8xl"
        >
          {t.hero.titleA}
          {" "}
          <span className="text-gradient">{t.hero.titleB}</span>
        </motion.h1>

        <motion.p
          {...fadeUp}
          transition={{ duration: 0.7, delay: 0.4 }}
          className="mt-6 max-w-2xl text-base leading-7 text-zinc-400 sm:text-lg sm:leading-8"
        >
          {t.hero.subtitle}
        </motion.p>

        <motion.div
          {...fadeUp}
          transition={{ duration: 0.7, delay: 0.55 }}
          className="mt-10 flex flex-wrap items-center justify-start gap-4"
        >
          <a
            href="#demo"
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 px-7 py-3 text-sm font-semibold text-black transition-transform hover:scale-105"
          >
            <Play className="h-4 w-4 fill-black" />
            {t.hero.tryLive}
          </a>
          <a
            href="#solutions"
            className="glass flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-zinc-200 transition-colors hover:text-white"
          >
            {t.hero.watch}
            <ArrowUpRight className="h-4 w-4" />
          </a>
          <a
            href={meta.links.github}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub"
            className="glass flex h-11 w-11 items-center justify-center rounded-full text-zinc-300 transition-colors hover:text-white"
          >
            <GithubIcon className="h-5 w-5" />
          </a>
        </motion.div>
      </div>

      {/* 底部统计条 */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.75 }}
        className="absolute inset-x-0 bottom-0 z-10"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-px border-t border-white/5 bg-white/5 sm:grid-cols-4">
          {meta.stats.map((s) => (
            <div
              key={s.label}
              className="flex flex-col items-start bg-[#050508]/65 px-6 py-5 backdrop-blur-sm"
            >
              <span className="font-mono text-lg font-bold text-cyan-300 sm:text-xl">
                {pick(s, "value", lang)}
              </span>
              <span className="mt-0.5 text-xs text-zinc-500">
                {pick(s, "label", lang)}
              </span>
            </div>
          ))}
        </div>
      </motion.div>

      <motion.a
        href="#solutions"
        aria-label={t.hero.scrollDown}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2 }}
        className="absolute bottom-24 left-1/2 z-10 hidden -translate-x-1/2 text-zinc-500 md:block"
      >
        <ArrowDown className="h-5 w-5 animate-bounce" />
      </motion.a>
    </section>
  );
}
