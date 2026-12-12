// RF Coverage Lab — deterministic procedural city.
// A seeded street-grid town: blocks of 1–4 buildings separated by streets,
// laid out so the coverage sampler and the Node headless test see the exact
// same geometry every run.

/** Mulberry32 — tiny deterministic PRNG. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CITY = {
  size: 360, // ground extends ±size/2
  street: 18, // street width
  blockCount: 5, // 5×5 blocks
  rxHeight: 1.6, // receiver (robot) antenna height
};

/**
 * Build the city: returns { buildings: [{x,z,w,d,h}], blocks, streetCenter }.
 * `streetCenter(i)` gives the world coordinate of the i-th street centreline
 * (used by the robot patrol loop and the default gNB placement).
 */
export function buildCity(seed = 20261212) {
  const rng = makeRng(seed);
  const n = CITY.blockCount;
  const pitch = CITY.size / n; // one block + one street
  const blockSize = pitch - CITY.street;
  const buildings = [];

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const bx = -CITY.size / 2 + i * pitch;
      const bz = -CITY.size / 2 + j * pitch;
      // 1–3 buildings per block, packed left-to-right with gaps
      const count = 1 + Math.floor(rng() * 3);
      const cellW = blockSize / count;
      for (let k = 0; k < count; k++) {
        const inset = 1.5 + rng() * 3;
        const w = cellW - 2 * inset - rng() * 4;
        const d = blockSize - 2 * (2 + rng() * 5);
        if (w < 4 || d < 4) continue;
        // taller near the centre — a little downtown skyline
        const centreBoost = 1 - (Math.abs(i - 2) + Math.abs(j - 2)) / 4;
        const h = 8 + rng() * 14 + centreBoost * 26;
        buildings.push({
          x: bx + k * cellW + inset,
          z: bz + 2 + rng() * 3,
          w,
          d,
          h: Math.round(h),
        });
      }
    }
  }
  return { buildings, pitch };
}

/** World coordinate of street centreline `i` (0..blockCount).
 * Each pitch cell holds the block first, then the street at its end. */
export function streetCenter(i) {
  const pitch = CITY.size / CITY.blockCount;
  return -CITY.size / 2 + (i + 1) * pitch - CITY.street / 2;
}
