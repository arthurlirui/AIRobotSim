"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Expand, ExternalLink, Maximize2, Minimize2, X } from "lucide-react";
import type { DemoItem } from "@/lib/content";
import { pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** demo id -> 独立全屏页路由（弹层顶栏外链按钮的目标） */
const FULLPAGE_ROUTES: Record<string, string> = {
  "robot-arm": "/demo/robot-arm",
  "smart-factory-twin": "/demo/smart-factory-twin",
};

/**
 * 首次进入视口才挂载实时 iframe，此后保持存活（避免滚动反复重载 demo）。
 * 返回 inView 只会从 false 翻转为 true 一次。
 */
function useEverInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (inView) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  return { ref, inView };
}

function LiveBadge({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-300 ring-1 ring-emerald-400/30">
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
      </span>
      {label}
    </span>
  );
}

function WindowDots() {
  return (
    <span className="flex items-center gap-1.5" aria-hidden>
      <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
    </span>
  );
}

function DemoTile({
  demo,
  index,
  suspended,
  onOpen,
}: {
  demo: DemoItem;
  index: number;
  /** 全屏弹层打开时卸载小窗口 iframe，把 GPU 让给弹层里的 demo */
  suspended: boolean;
  onOpen: (d: DemoItem) => void;
}) {
  const { lang, t } = useI18n();
  const { ref, inView } = useEverInView<HTMLDivElement>();
  // 悬停/键盘聚焦时预热：个别嵌入式 webview 不派发 IntersectionObserver 回调，兜底保证可加载
  const [warmed, setWarmed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const title = pick(demo, "title", lang) as string;
  const hint = demo.hint ? (pick(demo, "hint", lang) as string) : t.demoMatrix.defaultHint;
  const tags = pick(demo, "tags", lang) as string[];
  const live = (inView || warmed) && !suspended;

  return (
    <motion.article
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay: (index % 3) * 0.08 }}
      onPointerEnter={() => setWarmed(true)}
      onFocus={() => setWarmed(true)}
      className="glass group relative flex flex-col overflow-hidden rounded-2xl transition-all hover:border-cyan-400/30 hover:shadow-[0_0_50px_-18px_rgba(34,211,238,0.4)]"
    >
      {/* 迷你浏览器窗口外框 */}
      <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-2">
        <WindowDots />
        <span className="ml-1 flex-1 truncate rounded-md bg-black/30 px-2 py-0.5 font-mono text-[10px] text-zinc-500">
          airobotsim.site{demo.src}
        </span>
        <LiveBadge label={t.demoMatrix.live} />
      </div>

      {/* 实时小窗口：海报打底，进入视口后挂载 iframe */}
      <div className="relative aspect-video w-full bg-black">
        {demo.poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={demo.poster}
            alt=""
            aria-hidden
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-opacity duration-700",
              loaded && live ? "opacity-0" : "opacity-60"
            )}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/10 via-transparent to-violet-500/10" />
        )}
        {live && (
          <iframe
            src={demo.src}
            title={title}
            loading="lazy"
            allow="fullscreen"
            onLoad={() => setLoaded(true)}
            className={cn(
              "absolute inset-0 h-full w-full bg-black transition-opacity duration-700",
              loaded ? "opacity-100" : "opacity-0"
            )}
          />
        )}
        {/* 点击热区：整个小窗口即全屏入口（覆盖 iframe，阻止小窗内的误交互） */}
        <button
          type="button"
          onClick={() => onOpen(demo)}
          aria-label={`${t.demoMatrix.open}: ${title}`}
          title={t.demoMatrix.open}
          className="absolute inset-0 z-10 flex cursor-pointer items-center justify-center bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 group-hover:bg-cyan-400/0"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 opacity-0 ring-1 ring-white/20 backdrop-blur-sm transition-all duration-300 group-hover:scale-110 group-hover:opacity-100">
            <Expand className="h-5 w-5 text-white" />
          </span>
        </button>
      </div>

      {/* 信息条 */}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-sm font-semibold leading-5">{title}</h3>
        <p className="line-clamp-2 text-xs leading-5 text-zinc-500">
          {pick(demo, "description", lang)}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400"
            >
              {tag}
            </span>
          ))}
          <span className="ml-auto hidden truncate font-mono text-[10px] text-zinc-600 sm:inline">
            {hint}
          </span>
        </div>
      </div>
    </motion.article>
  );
}

export default function DemoMatrix({ demos }: { demos: DemoItem[] }) {
  const { lang, t } = useI18n();
  const [active, setActive] = useState<DemoItem | null>(null);
  const [isNativeFs, setIsNativeFs] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  // Esc 关闭 + 弹层打开时锁定背景滚动（与 DemoWall 弹层同一套约定）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setActive(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.documentElement.style.overflow = active ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [active]);

  // 原生全屏状态跟踪（Esc 退出原生全屏时同步图标）
  useEffect(() => {
    const onFsChange = () => setIsNativeFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleNativeFs = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void stageRef.current?.requestFullscreen();
    }
  }, []);

  const activeTitle = active ? (pick(active, "title", lang) as string) : "";
  const activeHint = active
    ? active.hint
      ? (pick(active, "hint", lang) as string)
      : t.demoMatrix.defaultHint
    : "";
  const activeFootnote = active
    ? active.footnote
      ? (pick(active, "footnote", lang) as string)
      : t.demoMatrix.defaultFootnote
    : "";
  const fullpage = active ? FULLPAGE_ROUTES[active.id] : undefined;

  return (
    <section id="demo" className="section-grid relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-12 flex flex-wrap items-end justify-between gap-6"
        >
          <div className="max-w-2xl">
            <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
              {t.demoMatrix.kicker}
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {t.demoMatrix.titleA}
              <span className="text-gradient">{t.demoMatrix.titleB}</span>
            </h2>
            <p className="mt-4 text-zinc-400">{t.demoMatrix.lead}</p>
          </div>
          <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-xs text-zinc-400">
            <LiveBadge label={t.demoMatrix.live} />
            {t.demoMatrix.count.replace("{n}", String(demos.length))}
          </span>
        </motion.div>

        {/* demo 矩阵：每个小窗口都是一个正在运行的实时 demo */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {demos.map((d, i) => (
            <DemoTile key={d.id} demo={d} index={i} suspended={!!active} onOpen={setActive} />
          ))}
        </div>
      </div>

      {/* 全屏沉浸弹层：点击小窗口后在此全尺寸运行 demo */}
      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/90 p-2 backdrop-blur-sm md:p-4"
            onClick={() => setActive(null)}
          >
            <motion.div
              ref={stageRef}
              initial={{ scale: 0.97, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.97, y: 12 }}
              transition={{ type: "spring", damping: 28, stiffness: 320 }}
              className="glass flex h-full w-full flex-col overflow-hidden rounded-2xl bg-[#0a0a12]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* 顶栏：窗口外框 + 操作 */}
              <div className="flex items-center gap-3 border-b border-white/10 bg-white/[0.04] px-4 py-3">
                <WindowDots />
                <div className="ml-2 min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs text-zinc-500">
                    airobotsim.site{active.src}
                  </span>
                </div>
                <span className="hidden max-w-xs truncate text-xs text-zinc-400 md:inline">
                  {activeHint}
                </span>
                <LiveBadge label={t.demoMatrix.live} />
                {fullpage && (
                  <a
                    href={fullpage}
                    className="rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-cyan-300"
                    aria-label={t.demoMatrix.openFullpage}
                    title={t.demoMatrix.openFullpage}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={toggleNativeFs}
                  className="rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                  aria-label={isNativeFs ? t.demoMatrix.exitFullscreen : t.demoMatrix.fullscreen}
                  title={isNativeFs ? t.demoMatrix.exitFullscreen : t.demoMatrix.fullscreen}
                >
                  {isNativeFs ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  className="rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                  aria-label={t.demoMatrix.close}
                  title={t.demoMatrix.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* key 随 demo 切换强制重挂载，避免多个 WebGL 上下文并存 */}
              <iframe
                key={active.id}
                src={active.src}
                title={activeTitle}
                allow="fullscreen"
                className="min-h-0 w-full flex-1 bg-black"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span className="text-sm font-semibold">{activeTitle}</span>
                <span className="truncate text-xs text-zinc-500">{activeFootnote}</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
