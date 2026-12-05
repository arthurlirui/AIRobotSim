// Seeded RNG source. In normal use this is Math.random; the capture pipeline
// (scripts/capture_demo.cjs) seeds it so workpiece spawns and detection noise
// replay identically frame by frame.

let randomSource = Math.random;

// mulberry32 — small, fast, deterministic.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedRandom(seed) {
  randomSource = mulberry32(seed);
}

export function restoreRandom() {
  randomSource = Math.random;
}

export function rng() {
  return randomSource();
}
