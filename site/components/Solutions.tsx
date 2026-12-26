"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Beaker,
  Bot,
  Building2,
  FlaskConical,
  RadioTower,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import type { DemoItem, ModuleItem } from "@/lib/content";
import { pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";

const SCENE_META: Record<
  string,
  {
    icon: LucideIcon;
    accent: string;
    iconBg: string;
    glow: string;
    posterDemoId?: string;
  }
> = {
  wireless: {
    icon: RadioTower,
    accent: "text-cyan-300",
    iconBg: "border-cyan-400/20 bg-cyan-400/10",
    glow: "from-cyan-500/20",
    posterDemoId: "rf-coverage-lab",
  },
  robotics: {
    icon: Bot,
    accent: "text-violet-300",
    iconBg: "border-violet-400/20 bg-violet-400/10",
    glow: "from-violet-500/20",
    posterDemoId: "smart-factory-twin",
  },
  city: {
    icon: Building2,
    accent: "text-amber-200",
    iconBg: "border-amber-300/20 bg-amber-300/10",
    glow: "from-amber-400/20",
    posterDemoId: "city-online",
  },
  home: {
    icon: FlaskConical,
    accent: "text-emerald-300",
    iconBg: "border-emerald-400/20 bg-emerald-400/10",
    glow: "from-emerald-500/20",
  },
};

function HomePreview({
  preview,
}: {
  preview: { kicker: string; title: string; steps: string[] };
}) {
  const icons = [Beaker, FlaskConical, Sparkles];

  return (
    <div className="relative flex aspect-[16/10] flex-col justify-between overflow-hidden bg-[#081411] p-6 sm:aspect-video sm:p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_30%,rgba(52,211,153,0.2),transparent_55%)]" />
      <div className="pointer-events-none absolute -bottom-20 -right-12 h-72 w-72 rounded-full border border-emerald-300/10" />
      <div className="pointer-events-none absolute -bottom-12 -right-4 h-56 w-56 rounded-full border border-emerald-300/10" />
      <div className="relative flex items-center justify-between gap-4">
        <span className="font-mono text-[10px] tracking-[0.18em] text-emerald-300/80">
          {preview.kicker}
        </span>
        <FlaskConical className="h-10 w-10 text-emerald-300/70" strokeWidth={1.2} />
      </div>
      <p className="relative max-w-xs text-xl font-medium leading-snug text-emerald-50 sm:text-2xl">
        {preview.title}
      </p>
      <ol className="relative flex flex-wrap gap-x-5 gap-y-2">
        {preview.steps.map((step, index) => {
          const Icon = icons[index];
          return (
            <li key={step} className="flex items-center gap-2 text-[11px] text-emerald-100/60">
              <Icon className="h-3.5 w-3.5 text-emerald-300/70" />
              {step}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function Solutions({
  modules,
  demos,
}: {
  modules: ModuleItem[];
  demos: DemoItem[];
}) {
  const { lang, t } = useI18n();

  return (
    <section id="solutions" className="relative border-y border-white/[0.06] bg-[#07070b] py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-6">
        <motion.div
          style={{ animation: "reveal-in 0.5s ease" }}
          className="mb-12 flex flex-wrap items-end justify-between gap-6"
        >
          <div className="max-w-3xl">
            <p className="mb-4 font-mono text-xs tracking-[0.18em] text-cyan-300">
              {t.solutions.kicker}
            </p>
            <h2 className="max-w-2xl text-3xl font-semibold tracking-[-0.035em] sm:text-5xl">
              {t.solutions.titleA}
              <span className="text-gradient">{t.solutions.titleB}</span>
            </h2>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-zinc-400 sm:text-base">
              {t.solutions.lead}
            </p>
          </div>
          <span className="font-mono text-[10px] tracking-[0.16em] text-zinc-600">
            {t.solutions.dossier}
          </span>
        </motion.div>

        <div className="grid gap-5 lg:grid-cols-2">
          {modules.map((module, moduleIndex) => {
            const track = t.solutions.tracks.find((item) => item.slug === module.slug);
            const meta = SCENE_META[module.slug];
            if (!track || !meta) return null;

            const Icon = meta.icon;
            const poster = demos.find((demo) => demo.id === meta.posterDemoId);

            return (
              <motion.article
                key={module.slug}
                style={{ animation: "reveal-in 0.5s ease" }}
                className="group relative flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.025] transition-colors duration-300 hover:border-white/20"
              >
                <div className={`relative overflow-hidden bg-gradient-to-br ${meta.glow} to-transparent`}>
                  {poster?.poster ? (
                    <div className="relative aspect-[16/10] overflow-hidden sm:aspect-video">
                      <Image
                        src={poster.poster}
                        alt={pick(poster, "title", lang) as string}
                        fill
                        sizes="(min-width: 1024px) 45vw, 100vw"
                        className="object-cover transition duration-700 group-hover:scale-[1.025]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08080e] via-transparent to-black/20" />
                    </div>
                  ) : module.slug === "home" ? (
                    <HomePreview preview={t.solutions.homePreview} />
                  ) : (
                    <div className="flex aspect-video items-center justify-center">
                      <Icon className={`h-20 w-20 ${meta.accent}`} strokeWidth={1} />
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-x-5 top-5 z-10 flex items-center justify-between gap-4 sm:inset-x-7 sm:top-7">
                    <span className={`flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[10px] tracking-wide backdrop-blur-md ${meta.iconBg} ${meta.accent}`}>
                      <Icon className="h-3.5 w-3.5" />
                      {pick(module, "name", lang)}
                    </span>
                    <span className="font-mono text-xs text-white/50">0{moduleIndex + 1}</span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6 sm:p-8">
                  <h3 className="max-w-md text-2xl font-medium leading-tight tracking-[-0.025em] sm:text-[28px]">
                    {track.title}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-zinc-500">{track.summary}</p>

                  <ol className="mt-7 space-y-4 border-t border-white/[0.07] pt-6">
                    {track.cases.map((item) => {
                      const demo = demos.find((entry) => entry.id === item.id);
                      if (!demo) return null;
                      return (
                        <li key={item.id} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                          <span className={`text-sm font-medium ${meta.accent}`}>
                            {pick(demo, "title", lang)}
                          </span>
                          <p className="text-xs leading-5 text-zinc-400">{item.focus}</p>
                        </li>
                      );
                    })}
                  </ol>

                  <Link
                    href={`/modules/${module.slug}`}
                    className="mt-auto flex items-center justify-between gap-4 pt-7 text-sm font-medium text-zinc-200 transition-colors hover:text-white"
                  >
                    {t.solutions.moduleLink}
                    <ArrowUpRight className={`h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${meta.accent}`} />
                  </Link>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
