"use client";

import { useEffect } from "react";
import Lenis from "lenis";

/** 平滑滚动：Lenis 拦截 wheel/touch，锚点跳转走 lenis.scrollTo */
export default function SmoothScroll({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.12, anchors: true });
    let rafId = requestAnimationFrame(function raf(time: number) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    });
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  return <>{children}</>;
}
