"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { GithubIcon } from "@/components/icons";
import { getModules, pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function LangToggle() {
  const { lang, setLang, t } = useI18n();
  return (
    <button
      onClick={() => setLang(lang === "en" ? "zh" : "en")}
      aria-label={t.nav.switchLang}
      title={t.nav.switchLang}
      className="glass flex shrink-0 items-center rounded-full p-0.5 font-mono text-[11px] leading-none"
    >
      <span
        className={cn(
          "rounded-full px-2 py-1 transition-colors",
          lang === "en"
            ? "bg-gradient-to-r from-cyan-400 to-violet-500 font-semibold text-black"
            : "text-zinc-400"
        )}
      >
        EN
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-1 transition-colors",
          lang === "zh"
            ? "bg-gradient-to-r from-cyan-400 to-violet-500 font-semibold text-black"
            : "text-zinc-400"
        )}
      >
        中文
      </span>
    </button>
  );
}

export default function Navbar() {
  const { lang, t } = useI18n();
  const modules = getModules();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  const LINKS = [
    { href: "#how", label: t.nav.how },
    { href: "#features", label: t.nav.features },
    { href: "#videos", label: t.nav.videos },
    { href: "#demo", label: t.nav.demo },
    { href: "#pipeline", label: t.nav.pipeline },
    { href: "#faq", label: t.nav.faq },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        scrolled
          ? "border-b border-white/5 bg-[#050508]/80 backdrop-blur-xl"
          : "bg-transparent"
      )}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <a href="#top" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 font-mono text-sm font-bold text-black">
            A
          </span>
          <span className="font-mono text-sm font-semibold tracking-wide">
            AIRobotSim
            <span className="ml-1.5 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-cyan-300">
              v1.0.0
            </span>
          </span>
        </a>

        <div className="hidden items-center gap-6 lg:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm text-zinc-400 transition-colors hover:text-white"
            >
              {l.label}
            </a>
          ))}

          {/* 四大仿真模块下拉 */}
          <div className="group relative">
            <button
              type="button"
              className="flex items-center gap-1 text-sm text-zinc-400 transition-colors hover:text-white"
              aria-label={t.nav.modules}
            >
              {t.nav.modules}
              <ChevronDown className="h-3 w-3 transition-transform group-hover:rotate-180" />
            </button>
            <div className="invisible absolute left-1/2 top-full z-50 w-64 -translate-x-1/2 pt-2 opacity-0 transition-all duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
              <div className="glass rounded-xl border border-white/10 p-2 shadow-2xl">
                {modules.map((m) => (
                  <a
                    key={m.slug}
                    href={`/modules/${m.slug}`}
                    className="block rounded-lg px-3 py-2.5 transition-colors hover:bg-white/5"
                  >
                    <span className="block text-sm text-zinc-200">
                      {pick(m, "name", lang)}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      {pick(m, "tagline", lang)}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          <LangToggle />
          <a
            href="https://github.com/arthurlirui/AIRobotSim"
            target="_blank"
            rel="noopener noreferrer"
            className="glass flex items-center gap-2 rounded-full px-4 py-1.5 text-sm text-zinc-300 transition-colors hover:text-white"
          >
            <GithubIcon className="h-4 w-4" />
            GitHub
          </a>
        </div>

        {/* 移动端：语言切换常驻，汉堡菜单收纳链接 */}
        <div className="flex items-center gap-3 lg:hidden">
          <LangToggle />
          <button
            className="text-zinc-300"
            onClick={() => setOpen(!open)}
            aria-label={t.nav.menu}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-b border-white/5 bg-[#050508]/95 px-6 py-4 backdrop-blur-xl lg:hidden">
          <div className="flex flex-col gap-4">
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="text-sm text-zinc-300"
              >
                {l.label}
              </a>
            ))}
            <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
              <span className="font-mono text-[10px] tracking-widest text-zinc-500">
                {t.nav.modules}
              </span>
              {modules.map((m) => (
                <a
                  key={m.slug}
                  href={`/modules/${m.slug}`}
                  onClick={() => setOpen(false)}
                  className="text-sm text-zinc-300"
                >
                  {pick(m, "name", lang)}
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
