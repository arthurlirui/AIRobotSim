// Small 2D math helpers + a seedable RNG for the planner and layout sampler.

export const PI2 = Math.PI * 2;

export function wrapAngle(a) {
  let x = (a + Math.PI) % PI2;
  if (x < 0) x += PI2;
  return x - Math.PI;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function rot2(x, y, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

export function dot(ax, ay, bx, by) {
  return ax * bx + ay * by;
}

export function hypot(x, y) {
  return Math.sqrt(x * x + y * y);
}

// Deterministic 32-bit RNG (mulberry32); seeds in the demo map to start layouts.
export function makeRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle over [0..n-1] driven by rng.
export function shuffled(n, rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
