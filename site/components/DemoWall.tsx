"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Play, X } from "lucide-react";
import type { VideoItem } from "@/lib/content";
import { pick } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function VideoCard({
  video,
  featured,
  onPlay,
  index,
}: {
  video: VideoItem;
  featured?: boolean;
  onPlay: (v: VideoItem) => void;
  index: number;
}) {
  const { lang } = useI18n();
  const tags = pick(video, "tags", lang) as string[];

  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay: (index % 4) * 0.07 }}
      onClick={() => onPlay(video)}
      className={cn(
        "glass group relative overflow-hidden rounded-2xl text-left transition-all hover:border-cyan-400/30 hover:shadow-[0_0_50px_-18px_rgba(34,211,238,0.4)]",
        featured && "md:col-span-2"
      )}
    >
      <div className={cn("relative overflow-hidden", featured ? "aspect-[16/10]" : "aspect-[16/10]")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={video.poster}
          alt={pick(video, "title", lang) as string}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050508] via-transparent to-transparent" />
        {/* 播放按钮 */}
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm ring-1 ring-white/20 transition-all group-hover:scale-110 group-hover:bg-cyan-400/90 group-hover:ring-cyan-300">
            <Play className="ml-0.5 h-6 w-6 fill-white text-white transition-colors group-hover:fill-black group-hover:text-black" />
          </span>
        </div>
        <span className="absolute bottom-3 right-3 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
          {fmtDuration(video.duration)}
        </span>
        <span className="absolute left-3 top-3 rounded-md bg-black/60 px-2 py-0.5 text-[10px] tracking-wide text-cyan-300 ring-1 ring-cyan-400/30 backdrop-blur-sm">
          {pick(video, "engine", lang)}
        </span>
      </div>
      <div className="p-5">
        <h3 className="font-semibold leading-6">{pick(video, "title", lang)}</h3>
        <p className="mt-1 text-xs text-zinc-500">{pick(video, "subtitle", lang)}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-zinc-400"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </motion.button>
  );
}

export default function DemoWall({ videos }: { videos: VideoItem[] }) {
  const { lang, t } = useI18n();
  const [active, setActive] = useState<VideoItem | null>(null);
  // null = 全部；否则保存原始（中文）category 值，切换语言后仍有效
  const [filter, setFilter] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setActive(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 弹层打开时锁定背景滚动（Lenis 仍会响应滚轮事件）
  useEffect(() => {
    document.documentElement.style.overflow = active ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [active]);

  const categories = Array.from(new Set(videos.map((v) => v.category)));
  const filtered = filter === null ? videos : videos.filter((v) => v.category === filter);
  const featured = filtered[0];
  const rest = filtered.slice(1);

  return (
    <section id="videos" className="relative py-28">
      <div className="mx-auto max-w-6xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="mb-16 max-w-2xl"
        >
          <p className="mb-3 font-mono text-xs tracking-widest text-cyan-400">
            {t.demoWall.kicker}
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.demoWall.titleA}
            <span className="text-gradient">{t.demoWall.titleB}</span>
          </h2>
          <p className="mt-4 text-zinc-400">{t.demoWall.lead}</p>
        </motion.div>

        {/* 分类筛选 */}
        <div className="mb-8 flex flex-wrap gap-2">
          <button
            onClick={() => setFilter(null)}
            className={cn(
              "rounded-full px-4 py-1.5 text-xs transition-colors",
              filter === null
                ? "bg-gradient-to-r from-cyan-400 to-violet-500 font-semibold text-black"
                : "glass text-zinc-400 hover:text-white"
            )}
          >
            {t.demoWall.all}
          </button>
          {categories.map((c) => {
            const label = pick(videos.find((v) => v.category === c)!, "category", lang);
            return (
              <button
                key={c}
                onClick={() => setFilter(c)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs transition-colors",
                  filter === c
                    ? "bg-gradient-to-r from-cyan-400 to-violet-500 font-semibold text-black"
                    : "glass text-zinc-400 hover:text-white"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        <motion.div layout className="grid grid-cols-1 gap-5 md:grid-cols-4">
          <AnimatePresence mode="popLayout">
            {featured && (
              <VideoCard
                key={featured.id}
                video={featured}
                featured={!!featured.featured}
                onPlay={setActive}
                index={0}
              />
            )}
            {rest.map((v, i) => (
              <VideoCard key={v.id} video={v} onPlay={setActive} index={i + 1} />
            ))}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* 弹层播放器 */}
      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm md:p-10"
            onClick={() => setActive(null)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 16 }}
              transition={{ type: "spring", damping: 26, stiffness: 300 }}
              className="glass w-full max-w-4xl overflow-hidden rounded-2xl bg-[#0a0a12]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold">
                    {pick(active, "title", lang)}
                  </h3>
                  <p className="truncate text-xs text-zinc-500">
                    {pick(active, "subtitle", lang)}
                  </p>
                </div>
                <button
                  onClick={() => setActive(null)}
                  aria-label={t.demoWall.close}
                  className="rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {/* 16:10 匹配 CARLA demo 画幅（800×674），黑边自动填充 */}
              <video
                key={active.id}
                src={active.src}
                poster={active.poster}
                controls
                autoPlay
                playsInline
                className="aspect-video w-full bg-black"
              />
              <p className="px-5 py-4 text-sm leading-6 text-zinc-400">
                {pick(active, "description", lang)}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
