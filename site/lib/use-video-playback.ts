"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useReducedMotion } from "motion/react";

declare global {
  interface Window {
    __airobotsimIOFallback?: boolean;
  }
}

export type PlaybackFailure = "autoplay" | "media" | "frozen" | null;

export function useVideoPlayback() {
  const reduceMotion = useReducedMotion();
  const containerRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualPlayPendingRef = useRef(false);
  const progressRef = useRef(0);
  const pendingSeekRef = useRef<number | null>(null);
  const inViewRef = useRef(false);
  const shouldPlayRef = useRef(false);  const visibleRef = useRef(true);
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [wantsPlayback, setWantsPlayback] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [sourceEnabled, setSourceEnabled] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [failure, setFailure] = useState<PlaybackFailure>(null);
  const [attempt, setAttempt] = useState(0);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    shouldPlayRef.current = wantsPlayback && inView && pageVisible && !failure;
  }, [failure, inView, pageVisible, wantsPlayback]);
  const clearWatchdog = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const stopForFreeze = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.paused || !inViewRef.current || !visibleRef.current) return;
    if (video.readyState < 2 || video.currentTime !== progressRef.current) return;
    setFailure("frozen");
    setWantsPlayback(false);
    video.pause();
  }, []);

  const armWatchdog = useCallback(() => {
    clearWatchdog();
    timerRef.current = setTimeout(stopForFreeze, 4500);
  }, [clearWatchdog, stopForFreeze]);

  const finishPlayback = useCallback(() => {
    clearWatchdog();
    setPlaying(false);
    setWantsPlayback(false);
    setEnded(true);
  }, [clearWatchdog]);

  // Keep a long-lived native listener for completion. The final media event must
  // not depend on a synthetic event being delivered after the last timestamp.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !sourceEnabled) return;
    video.addEventListener("ended", finishPlayback);
    return () => video.removeEventListener("ended", finishPlayback);
  }, [finishPlayback, sourceEnabled]);

  // Reuse the site's IO fallback, but never mistake its "all intersecting" behavior
  // for permission to autoplay. In that degraded mode use scrolling and actual rects.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const saveData = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection?.saveData;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const decideAutoplay = () => {
      if (!reduceMotion && !saveData && !coarsePointer && !window.__airobotsimIOFallback) {
        setWantsPlayback(true);
      }
    };
    // __airobotsimIOFallback 要等 io-fallback.ts 的 600ms 探针才有结论
    //（无原生 IO 时才同步置位）。在 t=0 读它永远 undefined，守卫恰好
    // 在它要保护的降级 webview 里失效 —— 所以等探针落地再决策。
    let autoplayTimer = 0;
    let autoplayPoll = 0;
    if (typeof window.__airobotsimIOFallback === "boolean") {
      autoplayTimer = window.setTimeout(decideAutoplay, 0);
    } else {
      let waited = 0;
      autoplayPoll = window.setInterval(() => {
        waited += 100;
        if (typeof window.__airobotsimIOFallback === "boolean" || waited >= 1500) {
          window.clearInterval(autoplayPoll);
          autoplayPoll = 0;
          decideAutoplay();
        }
      }, 100);
    }

    const measure = () => {
      const rect = container.getBoundingClientRect();
      const rootHeight = window.innerHeight;
      const nearViewport = rect.bottom > -200 && rect.top < rootHeight + 200;
      const overlapping = Math.max(0, Math.min(rect.bottom, rootHeight) - Math.max(rect.top, 0));
      const enoughVisible = overlapping / Math.max(1, Math.min(rect.height, rootHeight)) >= 0.3;
      inViewRef.current = enoughVisible;
      setNear(nearViewport);
      setInView(enoughVisible);
      if (nearViewport) setSourceEnabled(true);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((candidate) => candidate.target === container) ?? entries[0];
        if (!entry) return;
        if (window.__airobotsimIOFallback) {
          measure();
          return;
        }
        inViewRef.current = entry.intersectionRatio >= 0.3;
        setNear(entry.isIntersecting);
        setInView(entry.intersectionRatio >= 0.3);
        if (entry.isIntersecting) setSourceEnabled(true);
      },
      { rootMargin: "200px 0px", threshold: [0, 0.3] }
    );

    observer.observe(container);
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);

    return () => {
      clearTimeout(autoplayTimer);
      if (autoplayPoll) clearInterval(autoplayPoll);
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, [reduceMotion]);

  useEffect(() => {
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      visibleRef.current = visible;
      setPageVisible(visible);
      if (!visible) clearWatchdog();
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    window.addEventListener("pageshow", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
      window.removeEventListener("pageshow", onVisibility);
      clearWatchdog();
    };
  }, [clearWatchdog]);

  // Do not clear the src or currentTime when leaving view. Playback intent and
  // position survive a scroll or a background-tab visit.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !sourceEnabled) return;
    if (wantsPlayback && (inView || manualPlayPendingRef.current) && pageVisible && !failure) {
      // Coalesce IO callbacks instead of submitting the same play command twice.
      if (!video.paused && video.readyState >= 2) {
        if (timerRef.current === null) armWatchdog();
        return;
      }
      video.play().catch((error) => {
        if (video.error?.code || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
          setFailure("media");
        } else if (error instanceof DOMException && error.name === "NotAllowedError") {
          setFailure("autoplay");
        } else {
          setFailure("frozen");
        }
        setPlaying(false);
      });
    } else if (!video.paused) {
      video.pause();
      clearWatchdog();
    }
  }, [attempt, armWatchdog, clearWatchdog, failure, inView, pageVisible, sourceEnabled, wantsPlayback]);

  const toggle = useCallback(() => {
    // An explicit user gesture can finish one pending play through metadata/IO
    // settling; it does not loosen subsequent visibility or autoplay rules.
    manualPlayPendingRef.current = true;
    const video = videoRef.current;
    const shouldPlay = video ? video.paused || video.ended : true;
    if (video && video.ended) {
      video.currentTime = 0;
      setCurrentTime(0);
      setEnded(false);
    }
    setSourceEnabled(true);
    setFailure(null);
    setWantsPlayback(shouldPlay);
    setAttempt((value) => value + 1);
  }, []);

  const seek = useCallback((time: number) => {
    manualPlayPendingRef.current = true;
    pendingSeekRef.current = time;
    setSourceEnabled(true);
    setEnded(false);
    setFailure(null);
    const video = videoRef.current;
    if (video && video.readyState >= 1) {
      video.currentTime = time;
      pendingSeekRef.current = null;
    }
    setCurrentTime(time);
    setWantsPlayback(true);
    setAttempt((value) => value + 1);
  }, []);

  const onPlay = () => {
    manualPlayPendingRef.current = false;
    setPlaying(true);
    setWantsPlayback(true);
    setEnded(false);
    setFailure(null);
    progressRef.current = videoRef.current?.currentTime ?? 0;
    armWatchdog();
  };

  const onPause = (event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    setPlaying(false);
    clearWatchdog();
    // Some media engines reach their final timestamp through the timeupdate or
    // pause event without a matching React onEnded callback on the same frame.
    if (video.ended || (video.duration > 0 && video.currentTime >= video.duration)) {
      finishPlayback();
      return;
    }
    // A native-control pause must not be forgotten when re-entering the viewport.
    if (shouldPlayRef.current && !video.ended) {
      shouldPlayRef.current = false;
      setWantsPlayback(false);
    }
  };

  const onTimeUpdate = (event: SyntheticEvent<HTMLVideoElement>) => {
    const time = event.currentTarget.currentTime;
    progressRef.current = time;
    setCurrentTime(time);
    if (event.currentTarget.ended) {
      finishPlayback();
    } else {
      armWatchdog();
    }
  };

  const onLoadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (pendingSeekRef.current !== null) {
      video.currentTime = pendingSeekRef.current;
      pendingSeekRef.current = null;
    }
    progressRef.current = video.currentTime;
  };

  return {
    containerRef,
    videoRef,
    near,
    sourceEnabled,
    playing,
    currentTime,
    failure,
    ended,
    toggle,
    seek,
    handlers: {
      onPlay,
      onPause,
      onTimeUpdate,
      onLoadedMetadata,
      onWaiting: clearWatchdog,
      onPlaying: onPlay,
      onError: () => {
        clearWatchdog();
        setPlaying(false);
        setWantsPlayback(false);
        setFailure("media");
      },
    },
  };
}
