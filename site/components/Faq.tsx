"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, MessageSquareQuote } from "lucide-react";
import type { FaqItem } from "@/lib/content";
import { getMetadata, pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function Faq({ faqs }: { faqs: FaqItem[] }) {
  const { lang, t } = useI18n();
  const [open, setOpen] = useState<number | null>(0);
  const github = getMetadata().links.github;

  return (
    <section id="faq" className="relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            {t.faq.kicker}
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.faq.titleA}
            <span className="text-gradient">{t.faq.titleB}</span>
          </h2>
          <p className="mt-4 text-zinc-400">{t.faq.lead}</p>
        </motion.div>

        <div className="flex flex-col gap-3">
          {faqs.map((f, i) => {
            const isOpen = open === i;
            return (
              <motion.div
                key={f.id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.4, delay: i * 0.04 }}
                className={cn(
                  "glass overflow-hidden rounded-2xl transition-colors",
                  isOpen && "border-cyan-400/25"
                )}
              >
                <button
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
                  aria-expanded={isOpen}
                >
                  <span
                    className={cn(
                      "text-sm font-semibold transition-colors sm:text-base",
                      isOpen ? "text-white" : "text-zinc-300"
                    )}
                  >
                    {pick(f, "q", lang)}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-300",
                      isOpen && "rotate-180 text-cyan-300"
                    )}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key="content"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3 }}
                      className="overflow-hidden"
                    >
                      <p className="px-6 pb-5 text-sm leading-7 text-zinc-400">
                        {pick(f, "a", lang)}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>

        {/* 尾部 CTA —— 借鉴 Sutro 的收束式问答 */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6 }}
          className="glass mt-16 flex flex-col items-center gap-5 rounded-2xl px-6 py-12 text-center"
        >
          <MessageSquareQuote className="h-6 w-6 text-cyan-300" />
          <h3 className="text-xl font-bold sm:text-2xl">
            {t.faq.ctaTitleA}
            <span className="text-gradient">{t.faq.ctaTitleB}</span>
          </h3>
          <p className="max-w-md text-sm leading-6 text-zinc-400">{t.faq.ctaLead}</p>
          <a
            href={`${github}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 px-7 py-3 text-sm font-semibold text-black transition-transform hover:scale-105"
          >
            {t.faq.ctaButton}
          </a>
        </motion.div>
      </div>
    </section>
  );
}
