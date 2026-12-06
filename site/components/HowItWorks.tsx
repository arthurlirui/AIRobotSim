"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/* 右侧粘性窗口的 4 个面板（纯前端模拟的观测面） */
function PanelScene() {
  const { t } = useI18n();
  const p = t.how.panel.scene;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">{p.title}</span>
        <span className="status-pill status-ready">{p.ready}</span>
      </div>
      <div className="flex flex-col divide-y divide-white/5">
        {p.rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-3">
            <span className="font-mono text-xs text-zinc-500">{k}</span>
            <span className="text-right text-xs text-zinc-200">{v}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        {p.note}
      </p>
    </div>
  );
}

function PanelBoot() {
  const { t } = useI18n();
  const p = t.how.panel.boot;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">{p.title}</span>
        <span className="status-pill status-running">{p.running}</span>
      </div>
      <div className="flex flex-col">
        {p.lines.map(([time, l]) => (
          <div key={time} className="log-line">
            <time>{time}</time>
            <span className="text-zinc-300">{l}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        {p.note}
      </p>
    </div>
  );
}

function PanelRun() {
  const { t } = useI18n();
  const p = t.how.panel.run;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">{p.title}</span>
        <span className="status-pill status-running">{p.running}</span>
      </div>
      <div className="flex flex-col">
        {p.lines.map(([time, l]) => (
          <div key={time} className="log-line">
            <time>{time}</time>
            <span className="text-zinc-300">{l}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        {p.note}
      </p>
    </div>
  );
}

function PanelApproval() {
  const { t } = useI18n();
  const p = t.how.panel.approval;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-400">{p.title}</span>
        <span className="status-pill status-waiting">{p.waiting}</span>
      </div>
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
        <h4 className="text-sm font-semibold text-amber-200">{p.card.title}</h4>
        <p className="mt-1.5 text-xs leading-5 text-zinc-400">{p.card.desc}</p>
        <div className="mt-4 flex gap-2.5">
          <button className="flex-1 rounded-lg bg-gradient-to-r from-cyan-400 to-violet-500 px-3 py-2 text-xs font-semibold text-black">
            {p.card.approve}
          </button>
          <button className="glass flex-1 rounded-lg px-3 py-2 text-xs font-semibold text-zinc-300">
            {p.card.pause}
          </button>
        </div>
      </div>
      <p className="mt-5 rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] leading-5 text-zinc-500">
        {p.note}
      </p>
    </div>
  );
}

const PANELS = [PanelScene, PanelBoot, PanelRun, PanelApproval];

function StepItem({
  index,
  onActive,
  active,
}: {
  index: number;
  onActive: (i: number) => void;
  active: boolean;
}) {
  const { t } = useI18n();
  const s = t.how.steps[index];
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-45% 0px -45% 0px" });

  useEffect(() => {
    if (inView) onActive(index);
  }, [inView, index, onActive]);

  return (
    <motion.div
      ref={ref}
      onClick={() => onActive(index)}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay: index * 0.08 }}
      className={cn(
        "glass relative cursor-pointer rounded-2xl p-6 transition-colors duration-300",
        active
          ? "border-cyan-400/30 shadow-[0_0_50px_-20px_rgba(34,211,238,0.45)]"
          : "hover:border-white/20"
      )}
    >
      <div className="flex items-baseline justify-between">
        <h3 className={cn("font-semibold transition-colors", active ? "text-white" : "text-zinc-300")}>
          {s.title}
        </h3>
        <span
          className={cn(
            "font-mono text-2xl font-bold transition-colors",
            active ? "text-cyan-300/40" : "text-white/10"
          )}
        >
          {String(index + 1).padStart(2, "0")}
        </span>
      </div>
      <p className="mt-1 font-mono text-[11px] leading-5 text-cyan-300/80">{s.tech}</p>
      <p className="mt-2 text-sm leading-6 text-zinc-400">{s.desc}</p>
      {active && (
        <motion.span
          layoutId="how-step-indicator"
          className="absolute inset-y-4 -left-px w-px rounded bg-gradient-to-b from-cyan-400 to-violet-500"
        />
      )}
    </motion.div>
  );
}

export default function HowItWorks() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const Panel = PANELS[active];

  return (
    <section id="how" className="relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            {t.how.kicker}
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.how.titleA}
            <span className="text-gradient">{t.how.titleB}</span>
          </h2>
          <p className="mt-4 text-zinc-400">{t.how.lead}</p>
        </motion.div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr,1.1fr] lg:gap-14">
          {/* 左列步骤 */}
          <div className="flex flex-col gap-4">
            {t.how.steps.map((_, i) => (
              <StepItem key={i} index={i} onActive={setActive} active={active === i} />
            ))}
          </div>

          {/* 右列粘性产品窗口 */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.7 }}
              className="glass overflow-hidden rounded-2xl bg-[#0a0a12]"
            >
              {/* 窗口 chrome */}
              <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-4 py-3">
                <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
                <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
                <span className="h-3 w-3 rounded-full bg-[#28c840]" />
                <span className="ml-4 flex-1 truncate font-mono text-xs text-zinc-500">
                  {t.how.panel.windowTitle}
                </span>
              </div>
              {/* 面板切换 */}
              <div className="flex min-h-[340px] flex-col p-5 sm:min-h-[360px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.3 }}
                  >
                    <Panel />
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
            <p className="mt-4 text-center text-xs text-zinc-600">
              {t.how.panel.mockNote}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
