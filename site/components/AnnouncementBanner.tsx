"use client";

import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { getMetadata, pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";

export default function AnnouncementBanner() {
  const [open, setOpen] = useState(true);
  const { lang, t } = useI18n();
  const { announcement } = getMetadata();

  if (!announcement || !open) return null;

  return (
    <div className="relative z-40 border-b border-white/5 bg-gradient-to-r from-cyan-400/10 via-violet-500/10 to-fuchsia-400/10 pt-16">
      <div className="relative mx-auto flex max-w-6xl items-center justify-center gap-3 px-14 py-2.5">
        <span className="shrink-0 rounded-full bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-cyan-300 ring-1 ring-cyan-400/30">
          NEW
        </span>
        <a
          href={announcement.href}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex min-w-0 items-center gap-1.5 text-xs text-zinc-300 transition-colors hover:text-white"
        >
          <span className="truncate">{pick(announcement, "text", lang)}</span>
          <ArrowRight className="h-3 w-3 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </a>
        <button
          onClick={() => setOpen(false)}
          aria-label={t.banner.close}
          className="absolute right-4 rounded-full p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
