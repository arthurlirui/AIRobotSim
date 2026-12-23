"use client";

import Link from "next/link";
import { getMetadata, getModules, pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { GithubIcon } from "@/components/icons";

export default function Footer() {
  const { lang, t } = useI18n();
  const meta = getMetadata();
  const modules = getModules();

  const SECTION_LINKS = [
    { href: "/#how", label: t.nav.how },
    { href: "/#features", label: t.nav.features },
    { href: "/#videos", label: t.nav.videos },
    { href: "/#pipeline", label: t.nav.pipeline },
    { href: "/#faq", label: t.nav.faq },
  ];

  return (
    <footer className="border-t border-white/5 py-14">
      <div className="mx-auto max-w-6xl px-6">
        {/* 四列：品牌 / 产品区块 / 仿真模块 / 资源 */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr,1fr,1fr,1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 font-mono text-xs font-bold text-black">
                A
              </span>
              <span className="font-mono text-sm font-semibold">
                {meta.name} <span className="text-zinc-500">{meta.version}</span>
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-6 text-zinc-500">
              {pick(meta, "description", lang)}
            </p>
          </div>

          <div>
            <h4 className="font-mono text-xs tracking-widest text-zinc-500">{t.footer.product}</h4>
            <ul className="mt-4 flex flex-col gap-2.5">
              {SECTION_LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="text-sm text-zinc-400 transition-colors hover:text-white"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-mono text-xs tracking-widest text-zinc-500">{t.footer.modules}</h4>
            <ul className="mt-4 flex flex-col gap-2.5">
              {modules.map((m) => (
                <li key={m.slug}>
                  <a
                    href={`/modules/${m.slug}`}
                    className="text-sm text-zinc-400 transition-colors hover:text-white"
                  >
                    {pick(m, "name", lang)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-mono text-xs tracking-widest text-zinc-500">{t.footer.resources}</h4>
            <ul className="mt-4 flex flex-col gap-2.5">
              <li>
                <a
                  href={meta.links.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  <GithubIcon className="h-4 w-4" />
                  {t.footer.githubRepo}
                </a>
              </li>
              <li>
                <a
                  href={`${meta.links.github}/issues`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  {t.footer.issues}
                </a>
              </li>
              <li>
                <a
                  href={`${meta.links.github}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  {t.footer.releases}
                </a>
              </li>
              <li>
                <Link href="/#demo" className="text-sm text-zinc-400 transition-colors hover:text-white">
                  {t.footer.liveDemo}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* 底栏 */}
        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/5 pt-6 text-xs text-zinc-600 sm:flex-row">
          <span>© 2026 {meta.name} · {t.footer.hosted}</span>
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-zinc-400"
          >
            {/* 上线后替换为实际 ICP 备案号 */}
            {t.footer.icp}
          </a>
        </div>
      </div>
    </footer>
  );
}
