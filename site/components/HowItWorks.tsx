"use client";

import { useI18n } from "@/lib/i18n";
import TechnicalRouteDiagram from "@/components/TechnicalRouteDiagram";
import RouteExplainerDemo from "@/components/RouteExplainerDemo";
import type { RouteDemoItem } from "@/lib/content";

export default function HowItWorks({ demo }: { demo: RouteDemoItem }) {
  const { t } = useI18n();

  return (
    <section id="how" className="relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <div style={{ animation: "reveal-in 0.5s ease" }} className="mb-12 max-w-3xl">
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">{t.how.kicker}</p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.how.titleA}
            <span className="text-gradient">{t.how.titleB}</span>
          </h2>
          <p className="mt-4 leading-7 text-zinc-400">{t.how.lead}</p>
        </div>
        <TechnicalRouteDiagram />
        <RouteExplainerDemo demo={demo} />
      </div>
    </section>
  );
}
