"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import type { DemoItem } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import DemoGrid from "@/components/DemoGrid";

const FEATURED_IDS = ["rf-coverage-lab", "robot-arm", "city-online", "chemlab"];

export default function DemoShowcase({ demos }: { demos: DemoItem[] }) {
  const { t } = useI18n();
  const featured = FEATURED_IDS.map((id) => demos.find((demo) => demo.id === id)).filter(
    (demo): demo is DemoItem => Boolean(demo)
  );

  return (
    <section id="demo" className="relative py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-6">
        <motion.div
          style={{ animation: "reveal-in 0.5s ease" }}
          className="mb-12 flex flex-wrap items-end justify-between gap-6"
        >
          <div className="max-w-3xl">
            <p className="mb-4 font-mono text-xs tracking-[0.18em] text-cyan-300">
              {t.demoShowcase.kicker}
            </p>
            <h2 className="text-3xl font-semibold tracking-[-0.035em] sm:text-5xl">
              {t.demoShowcase.titleA}
              <span className="text-gradient">{t.demoShowcase.titleB}</span>
            </h2>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
              {t.demoShowcase.lead}
            </p>
          </div>
          <span className="status-pill status-running">{t.demoShowcase.badge}</span>
        </motion.div>

        <DemoGrid demos={featured} gridClassName="grid-cols-1 gap-6 md:grid-cols-2" />

        <motion.div
          style={{ animation: "reveal-in 0.5s ease" }}
          className="mt-10 flex flex-wrap items-center justify-between gap-5 border-t border-white/[0.07] pt-7"
        >
          <p className="text-sm text-zinc-500">{t.demoShowcase.catalogHint}</p>
          <Link
            href="#solutions"
            className="group flex items-center gap-2 text-sm font-medium text-cyan-300 transition-colors hover:text-cyan-200"
          >
            {t.demoShowcase.catalog}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
