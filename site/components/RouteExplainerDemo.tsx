"use client";

import { useId } from "react";
import { ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import { pick, type RouteDemoItem } from "@/lib/content";
import { useI18n } from "@/lib/i18n";
import { useVideoPlayback } from "@/lib/use-video-playback";
import { cn } from "@/lib/utils";

function formatTime(seconds: number) {
  const wholeSeconds = Math.floor(Math.max(0, seconds));
  return `${String(Math.floor(wholeSeconds / 60)).padStart(2, "0")}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}

export default function RouteExplainerDemo({ demo }: { demo: RouteDemoItem }) {
  const { lang, t } = useI18n();
  const {
    containerRef,
    videoRef,
    sourceEnabled,
    playing,
    currentTime,
    failure,
    ended,
    toggle,
    seek,
    handlers: eventHandlers,
  } = useVideoPlayback();
  const headingId = useId();
  const descriptionId = useId();
  const chapterIndex = demo.chapters.findIndex((chapter, index) =>
    currentTime >= chapter.start &&
    (currentTime < chapter.end || index === demo.chapters.length - 1)
  );
  const activeIndex = chapterIndex < 0 ? 0 : chapterIndex;
  const chapter = demo.chapters[activeIndex];
  const title = pick(demo, "title", lang) as string;
  const chapterTitle = pick(chapter, "title", lang) as string;
  const description = pick(chapter, "description", lang) as string;
  const badge = pick(chapter, "badge", lang) as string;
  const playLabel = ended ? t.how.demo.replay : playing ? t.how.demo.pause : t.how.demo.play;
  const failureMessage = failure
    ? t.how.demo[`${failure === "autoplay" ? "autoplay" : failure === "frozen" ? "freeze" : "media"}Error`]
    : null;

  return (
    <section ref={containerRef} aria-labelledby={headingId} className="mt-20">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl" style={{ animation: "reveal-in 0.5s ease both" }}>
          <p className="font-mono text-[10px] tracking-[0.18em] text-violet-300">{t.how.demo.eyebrow}</p>
          <h3 id={headingId} className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">
            {t.how.demo.titleA}<span className="text-gradient">{t.how.demo.titleB}</span>
          </h3>
          <p className="mt-3 text-sm leading-6 text-zinc-400">{t.how.demo.lead}</p>
        </div>
        <span className="glass rounded-full px-3 py-1.5 font-mono text-[10px] text-zinc-400">
          {pick(demo, "engine", lang)}
        </span>
      </div>

      <div className="glass relative overflow-hidden rounded-[26px] bg-[#08080f]" style={{ animation: "reveal-in 0.65s ease both" }}>
        <div className="grid lg:grid-cols-[minmax(0,1.58fr)_minmax(300px,1fr)]">
          <div className="relative border-b border-white/[0.07] lg:border-r lg:border-b-0">
            <div className="relative aspect-video overflow-hidden bg-black">
              {/* The poster remains underneath the media, so a rejected play or an IO-dead
                  WebView never turns this section into an empty black rectangle. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={demo.poster} alt={title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
              <video
                {...eventHandlers}
                ref={videoRef}
                aria-label={`${title} · ${t.how.demo.controlsLabel}`}
                aria-describedby={descriptionId}
                className={cn(
                  "absolute inset-0 h-full w-full bg-black object-contain",
                  failure && failure !== "autoplay" && "pointer-events-none opacity-0"
                )}
                src={sourceEnabled ? demo.src : undefined}
                poster={demo.poster}
                width={demo.width}
                height={demo.height}
                muted
                playsInline
                controls
                preload="none"
              >
                <a href={demo.src}>{title}</a>
              </video>

              <div className="pointer-events-none absolute left-4 top-4 z-20 flex items-center gap-2 sm:left-5 sm:top-5">
                <span className="rounded-full border border-cyan-300/25 bg-black/60 px-3 py-1.5 font-mono text-[9px] tracking-wider text-cyan-200/90">
                  {String(activeIndex + 1).padStart(2, "0")} / 06
                </span>
                <span className="hidden rounded-full border border-white/10 bg-black/55 px-3 py-1.5 font-mono text-[9px] tracking-wider text-zinc-300 sm:inline">
                  {currentTime.toFixed(1)} / {demo.duration.toFixed(0)}s
                </span>
              </div>

              {!playing && (
                <div className="absolute inset-0 z-20 flex items-center justify-center p-8">
                  <button
                    type="button"
                    onClick={toggle}
                    className="flex min-h-11 items-center gap-3 rounded-full border border-cyan-200/35 bg-[#090b14]/90 px-5 py-3 text-sm font-semibold text-cyan-100 shadow-[0_12px_45px_-12px_rgba(34,211,238,0.35)] transition-colors hover:border-cyan-200/65 hover:bg-[#101522]/95"
                  >
                    {ended ? <RotateCcw className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5 fill-current" aria-hidden="true" />}
                    {playLabel}
                  </button>
                </div>
              )}
            </div>
            <div className="relative flex h-1 bg-white/[0.05]">
              <progress
                aria-label={t.how.demo.progressLabel}
                className="route-tour-progress"
                value={Math.min(currentTime, demo.duration)}
                max={demo.duration}
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 font-mono text-[9px] tracking-[0.16em] text-violet-300/80">
              <span>{t.how.demo.currentLabel}</span>
              <span>{formatTime(currentTime)} / {formatTime(demo.duration)}</span>
            </div>
            <h3 className="mt-3 text-xl font-semibold leading-7 text-zinc-100">{chapterTitle}</h3>
            <p id={descriptionId} className="mt-3 text-sm leading-6 text-zinc-400">{description}</p>
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
              <p className="font-mono text-[9px] leading-4 tracking-[0.12em] text-cyan-200/70">{badge}</p>
              <p className="mt-1.5 text-[10px] leading-4 text-zinc-500">
                <span className="mr-1.5 text-zinc-600">{t.how.demo.sourceLabel}</span>{chapter.source}
              </p>
            </div>

            {failureMessage && (
              <p role="status" className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-xs leading-5 text-amber-100/80">
                {failureMessage}
              </p>
            )}

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={toggle}
                className="glass flex min-h-11 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-cyan-100 transition-colors hover:border-cyan-300/30"
              >
                {ended ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
                {playLabel}
              </button>
              <p className="text-[10px] leading-4 text-zinc-600">{t.how.demo.clickHint}</p>
            </div>

            <nav aria-label={t.how.demo.chaptersLabel} className="mt-6">
              <ol className="flex snap-x gap-2 overflow-x-auto pb-2 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
                {demo.chapters.map((item, index) => {
                  const active = index === activeIndex;
                  return (
                    <li key={item.step} className="min-w-[176px] shrink-0 snap-start lg:min-w-0">
                      <button
                        type="button"
                        onClick={() => seek(item.start)}
                        aria-current={active ? "step" : undefined}
                        className={cn(
                          "group relative flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
                          active
                            ? "border-cyan-300/25 bg-cyan-300/[0.07] text-zinc-100"
                            : "border-transparent text-zinc-500 hover:bg-white/[0.025] hover:text-zinc-300"
                        )}
                      >
                        <span className={cn("font-mono text-[10px]", active ? "text-cyan-300" : "text-zinc-600")}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="text-xs font-medium leading-5">{pick(item, "title", lang)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <a
              href="#demo"
              className="mt-auto flex min-h-11 items-center justify-between gap-3 border-t border-white/[0.07] pt-4 text-xs font-semibold text-cyan-200/85 transition-colors hover:text-cyan-100 lg:mt-6"
            >
              {t.how.demo.openDemo}
              <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <details className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.015] px-4 py-3 text-xs text-zinc-500">
        <summary className="cursor-pointer font-medium text-zinc-400">{t.how.demo.transcriptLabel}</summary>
        <ol className="mt-4 grid gap-4 md:grid-cols-2">
          {demo.chapters.map((item, index) => (
            <li key={item.step} className="leading-5">
              <span className="mr-2 font-mono text-[10px] text-cyan-300/60">{String(index + 1).padStart(2, "0")}</span>
              <strong className="font-medium text-zinc-300">{pick(item, "title", lang)}</strong>
              <span className="mt-1 block text-zinc-500">{pick(item, "description", lang)}</span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
