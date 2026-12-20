"use client";

import { useId } from "react";
import { useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Boxes,
  BrainCircuit,
  Cpu,
  MonitorSmartphone,
  ScanLine,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STAGE_ICONS = [
  ScanLine,
  Boxes,
  Cpu,
  BrainCircuit,
  Workflow,
  MonitorSmartphone,
];

const ROUTE_PATH = "M216 170 H1180 V633 H18 V170 H216";

function StageCard({ index, mobile = false }: { index: number; mobile?: boolean }) {
  const { t } = useI18n();
  const stage = t.how.steps[index];
  const Icon = STAGE_ICONS[index];
  const FlowIcon = mobile ? ArrowDown : index === 3 || index === 4 ? ArrowLeft : ArrowRight;

  return (
    <article
      className={cn(
        "route-node group relative flex h-full flex-col overflow-hidden rounded-2xl p-5",
        mobile && "min-h-0"
      )}
      style={{ animation: "reveal-in 0.65s ease both", animationDelay: `${index * 70}ms` }}
    >
      <div className="flex items-start gap-3">
        <span className="route-node-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <Icon className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
        </span>
        <div className="min-w-0 pr-8">
          <p className="font-mono text-[9px] tracking-[0.16em] text-cyan-300/60">{stage.signal}</p>
          <h3 className="mt-1.5 text-base font-semibold leading-6 text-zinc-100">{stage.title}</h3>
        </div>
        <span className="absolute right-5 top-4 font-mono text-2xl font-semibold text-white/[0.07]">
          {String(index + 1).padStart(2, "0")}
        </span>
      </div>
      <p className="mt-4 font-mono text-[10px] leading-5 text-cyan-200/75">{stage.tech}</p>
      <p className="mt-2 text-xs leading-5 text-zinc-400">{stage.desc}</p>
      <div className="mt-auto flex items-center justify-between pt-4 font-mono text-[9px] tracking-wider text-zinc-600">
        <span>{String(index + 1).padStart(2, "0")} / 06</span>
        {index < 5 ? (
          <FlowIcon className="h-3.5 w-3.5 text-cyan-300/35" aria-hidden="true" />
        ) : (
          <span className="text-violet-300/50">LOOP ↺</span>
        )}
      </div>
    </article>
  );
}

function AiLayer({ mobile = false }: { mobile?: boolean }) {
  const { t } = useI18n();

  return (
    <section
      className={cn(
        "route-ai-layer relative overflow-hidden rounded-2xl border border-violet-300/[0.12]",
        mobile ? "p-5" : "h-full px-6 py-4"
      )}
      aria-label={t.how.ai.kicker}
    >
      <div className={cn(mobile ? "space-y-5" : "grid h-full grid-cols-[1.15fr_2.85fr]")}>
        <div className={cn(!mobile && "flex flex-col justify-center border-r border-white/[0.07] pr-6")}>
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.18em] text-violet-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t.how.ai.kicker}
          </div>
          <h3 className="mt-2.5 max-w-md text-sm font-semibold leading-5 text-zinc-100">{t.how.ai.title}</h3>
          <p className="mt-2 max-w-md text-[11px] leading-[1.6] text-zinc-500">{t.how.ai.desc}</p>
        </div>
        <div className={cn("grid grid-cols-2 gap-3", !mobile && "gap-0 pl-6")}>
          {t.how.ai.capabilities.map((capability, index) => (
            <div
              key={capability.title}
              className={cn(
                "relative rounded-xl border border-white/[0.06] bg-white/[0.025] p-3",
                !mobile && "flex flex-col justify-center border-0 bg-transparent px-3 py-0"
              )}
            >
              <span className="font-mono text-[9px] text-violet-300/45">0{index + 1}</span>
              <h4 className="mt-1 text-xs font-medium text-zinc-200">{capability.title}</h4>
              <p className="mt-1.5 text-[10px] leading-4 text-zinc-500">{capability.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function DeliveryPath({ mobile = false }: { mobile?: boolean }) {
  const { t } = useI18n();
  const items = t.how.diagram.evolution;

  return (
    <div className="border-t border-white/[0.07] bg-black/10 px-5 py-5 sm:px-8">
      <div className={cn("flex gap-4", mobile ? "flex-col" : "items-center")}>
        <span className="shrink-0 font-mono text-[9px] tracking-[0.18em] text-zinc-500">
          {t.how.diagram.evolutionLabel}
        </span>
        <ol className={cn("grid flex-1 gap-3", mobile ? "grid-cols-1" : "grid-cols-3")}>
          {items.map((item, index) => (
            <li key={item.label} className="relative flex items-center gap-3">
              <div className="min-w-0 flex-1 rounded-lg border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
                <span
                  className={cn(
                    "font-mono text-[9px] tracking-wider",
                    index === items.length - 1 ? "text-violet-300" : "text-cyan-300/80"
                  )}
                >
                  {item.label}
                </span>
                <p className="mt-1 text-[11px] leading-4 text-zinc-400">{item.value}</p>
              </div>
              {!mobile && index < items.length - 1 && (
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-700" aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-3 text-[10px] leading-4 text-zinc-600">{t.how.diagram.note}</p>
    </div>
  );
}

export default function TechnicalRouteDiagram() {
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const gradientId = `route-gradient-${useId().replace(/:/g, "")}`;
  const glowId = `route-glow-${useId().replace(/:/g, "")}`;

  return (
    <figure className="glass relative overflow-hidden rounded-[28px] bg-[#07070d] shadow-[0_30px_100px_-45px_rgba(34,211,238,0.18)]">
      <div className="route-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <figcaption className="relative border-b border-white/[0.07] bg-white/[0.015] px-5 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-50 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
            </span>
            <span className="font-mono text-[10px] tracking-[0.18em] text-zinc-400">{t.how.diagram.label}</span>
          </div>
          <span className="font-mono text-[9px] tracking-wider text-cyan-200/55">{t.how.diagram.routeLabel}</span>
        </div>
        <p className="mt-2.5 text-xs leading-5 text-zinc-500">{t.how.diagram.caption}</p>
      </figcaption>

      {/* Desktop: clockwise route 01 → 03 → 04 → 06, with 06 feeding new evidence back to 01. */}
      <div className="relative hidden h-[780px] lg:block" role="list" aria-label={t.how.diagram.routeLabel}>
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 1200 780"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="52%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
            <filter id={glowId} x="-200%" y="-200%" width="400%" height="400%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <path d={ROUTE_PATH} className="route-track" />
          <path d={ROUTE_PATH} className="route-flow" stroke={`url(#${gradientId})`} />

          {[216, 600, 984].map((x) => (
            <g key={x}>
              <line x1={x} y1="288" x2={x} y2="330" className="route-ai-link" />
              <line x1={x} y1="474" x2={x} y2="528" className="route-ai-link" />
            </g>
          ))}

          <g className="route-arrows" fill="#67e8f9">
            <path d="M404 166 L414 170 L404 174 Z" />
            <path d="M790 166 L800 170 L790 174 Z" />
            <path d="M1176 392 L1180 402 L1184 392 Z" />
            <path d="M791 629 L781 633 L791 637 Z" />
            <path d="M405 629 L395 633 L405 637 Z" />
            <path d="M14 392 L18 382 L22 392 Z" />
          </g>

          {!reduceMotion && (
            <g filter={`url(#${glowId})`}>
              {[0, -4, -8].map((begin) => (
                <circle key={begin} r="3.5" fill="#a5f3fc" className="route-packet">
                  <animateMotion
                    dur="12s"
                    begin={`${begin}s`}
                    repeatCount="indefinite"
                    path={ROUTE_PATH}
                  />
                </circle>
              ))}
            </g>
          )}
        </svg>

        <div className="absolute inset-x-[3.333%] top-[52px] grid h-[236px] grid-cols-3 gap-[2.667%]">
          {[0, 1, 2].map((index) => (
            <div key={index} role="listitem">
              <StageCard index={index} />
            </div>
          ))}
        </div>

        <div className="absolute inset-x-[3.333%] top-[330px] h-[144px]">
          <AiLayer />
        </div>

        <div className="absolute inset-x-[3.333%] top-[528px] grid h-[210px] grid-cols-3 gap-[2.667%]">
          {[5, 4, 3].map((index) => (
            <div key={index} role="listitem">
              <StageCard index={index} />
            </div>
          ))}
        </div>

        <div className="pointer-events-none absolute left-[1.5%] top-[385px] -rotate-90 font-mono text-[8px] tracking-[0.18em] text-violet-300/45">
          {t.how.diagram.loop}
        </div>
      </div>

      {/* Mobile: preserve the same route and all content without shrinking the desktop drawing. */}
      <div className="relative px-4 py-6 sm:px-6 lg:hidden">
        <AiLayer mobile />
        <div className="relative mt-8" role="list" aria-label={t.how.diagram.routeLabel}>
          <div className="route-mobile-track absolute bottom-6 left-[19px] top-4 w-px" aria-hidden="true" />
          <div className="space-y-4">
            {t.how.steps.map((stage, index) => (
              <div key={stage.title} className="relative pl-12" role="listitem">
                <span className="absolute left-[13px] top-7 z-10 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-cyan-300/40 bg-[#090910]">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-300/70" />
                </span>
                <StageCard index={index} mobile />
                {index < t.how.steps.length - 1 && (
                  <ArrowDown className="absolute -bottom-4 left-[14px] h-3.5 w-3.5 text-cyan-300/40" aria-hidden="true" />
                )}
              </div>
            ))}
          </div>
        </div>
        <p className="mt-5 pl-12 font-mono text-[9px] tracking-wider text-violet-300/55">{t.how.diagram.loop}</p>
      </div>

      <div className="hidden lg:block">
        <DeliveryPath />
      </div>
      <div className="lg:hidden">
        <DeliveryPath mobile />
      </div>
    </figure>
  );
}
