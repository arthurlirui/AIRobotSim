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
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/* 卡片图标与跨列布局（文案在 lib/strings.ts 中按语言维护） */
const FEATURE_ICONS = [Boxes, Bot, Eye, Radio, Map, BrainCircuit];
const FEATURE_CLASSES = [
  "md:col-span-2",
  "",
  "",
  "",
  "md:col-span-2",
  "md:col-span-2",
];

export default function Features() {
  const { t } = useI18n();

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
            {t.features.kicker}
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.features.titleA}
            <span className="text-gradient">{t.features.titleB}</span>
          </h2>
          <p className="mt-4 text-zinc-400">{t.features.lead}</p>
        </motion.div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {t.features.items.map((f, i) => {
            const Icon = FEATURE_ICONS[i];
            return (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.5, delay: i * 0.06 }}
                className={cn(
                  "glass group relative overflow-hidden rounded-2xl p-6 transition-colors hover:border-cyan-400/30",
                  FEATURE_CLASSES[i]
                )}
              >
                <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-cyan-400/10 blur-3xl transition-opacity opacity-0 group-hover:opacity-100" />
                <Icon className="h-7 w-7 text-cyan-300" />
                <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-zinc-400">{f.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
