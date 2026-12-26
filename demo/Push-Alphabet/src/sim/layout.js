// Word -> goal row -> start layout, mirroring external/push-alphabet:
//   tasks/ur5_bimanual/records.py (WordSet / word_goals_rel / check_word / up-down sampler)
//   push_alphabet/words.py (tags, inks)

import { LETTERS, REACH, LAYOUT } from '../data/letters.js';
import { makeRng, shuffled } from './mathx.js';
import { poseRings, ringsBounds, ringsDistance } from './geom.js';

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const ARM_NAMES = ['left', 'right'];

// ------------------------------------------------------------------ reach masks
function decodeBits(b64, nx, ny) {
  const bin = atob(b64);
  const bits = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bits[i] = bin.charCodeAt(i);
  const out = new Uint8Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) out[k] = (bits[k >> 3] >> (k & 7)) & 1;
  return out;
}

const REACH_MASKS = {};
for (const arm of ARM_NAMES) {
  REACH_MASKS[arm] = {
    start: decodeBits(REACH.masks[arm].start, REACH.nx, REACH.ny),
    work: decodeBits(REACH.masks[arm].work, REACH.nx, REACH.ny),
  };
}

// Whether an arm reaches work-surface point (x, y) on the upstream reach map
// (grid in the board frame, turned back about its pivot before lookup).
export function reachable(kind, arm, x, y) {
  let wx = x, wy = y + LAYOUT.rigY;
  const piv = REACH.pivot;
  if (piv) {
    wx = 2 * piv[0] - wx;
    wy = 2 * piv[1] - wy;
  }
  const i = Math.round((wx - REACH.x0) / REACH.step);
  const j = Math.round((wy - REACH.y0) / REACH.step);
  if (i < 0 || i >= REACH.nx || j < 0 || j >= REACH.ny) return false;
  return REACH_MASKS[arm][kind][i * REACH.ny + j] === 1;
}

// ------------------------------------------------------------------ word checks
export function wordTags(word) {
  const seen = {};
  return word.split('').map((ch) => {
    seen[ch] = (seen[ch] || 0) + 1;
    return word.split(ch).length - 1 > 1 ? `${ch.toLowerCase()}_${seen[ch]}` : ch.toLowerCase();
  });
}

export function wordInks(word) {
  const n = word.length;
  const k = Math.ceil(n / 2);
  return word.split('').map((_, i) => (i < k ? 'navy' : 'gold'));
}

// word_goals_rel: pack glyphs side by side along the row (y), 32 mm gaps, one
// baseline, centred; then the flipped cell's frame (WordSet.__init__).
export function wordGoals(word) {
  const yawPack = Math.PI / 2;
  const widths = {};
  for (const ch of new Set(word)) {
    const [minX, minY, maxX] = LETTERS[ch].bounds;
    widths[ch] = { lo: minX, hi: maxX, base: minY };
  }
  const xs = [];
  const bases = [];
  let cursor = 0;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const w = widths[ch];
    if (i) cursor += LAYOUT.gap;
    xs.push(cursor - w.lo);
    bases.push(w.base);
    cursor += w.hi - w.lo;
  }
  const centre = cursor / 2;
  const meanBase = bases.reduce((a, b) => a + b, 0) / bases.length;
  const goals = word.split('').map((ch, i) => ({
    ch,
    x: bases[i] - meanBase - 0.15,
    y: xs[i] - centre,
    // wrap(yawPack + PI) + PI (flip_pose adds the cell's half turn) = +PI/2:
    // glyphs upright for the far-side viewer, their tops pointing at the arms
    yaw: Math.PI / 2,
  }));
  return { word, goals, rowLength: cursor };
}

export function checkWord(raw) {
  const w = raw == null ? '' : String(raw).trim().toUpperCase();
  if (!w) return { ok: false, code: 'empty', reason: 'the word is empty', word: '' };
  const bad = [...new Set(w.split('').filter((c) => !ALPHABET.includes(c)))].sort().join('');
  if (bad) {
    return { ok: false, code: 'invalid', vars: { bad }, reason: `only the letters A-Z can be pushed (not ${bad})`, word: '' };
  }
  if (w.length > LAYOUT.maxWord) {
    return {
      ok: false, code: 'length', vars: { word: w, n: w.length, max: LAYOUT.maxWord },
      reason: `${w} has ${w.length} letters; at most ${LAYOUT.maxWord} fit the row`, word: '',
    };
  }
  const { rowLength } = wordGoals(w);
  if (rowLength > LAYOUT.rowMax + 1e-9) {
    return {
      ok: false, word: '',
      code: 'row',
      vars: { word: w, mm: Math.round(rowLength * 1000), max: Math.round(LAYOUT.rowMax * 1000) },
      reason: `${w}: its row is ${Math.round(rowLength * 1000)} mm long; at most ${Math.round(LAYOUT.rowMax * 1000)} mm fits both arms (AUTOLAB's is 644 mm). Use fewer or narrower letters.`,
    };
  }
  return { ok: true, word: w, reason: '', rowLength };
}

export function buildWord(raw) {
  const chk = checkWord(raw);
  if (!chk.ok) return chk;
  const { word, goals, rowLength } = wordGoals(chk.word);
  const tags = wordTags(word);
  const inks = wordInks(word);
  return {
    ok: true,
    word,
    rowLength,
    letters: goals.map((g, i) => ({
      index: i,
      ch: g.ch,
      tag: tags[i],
      ink: inks[i],
      goal: { x: g.x, y: g.y, yaw: g.yaw },
      data: LETTERS[g.ch],
    })),
  };
}

// ------------------------------------------------------------------ start sampler
// Each letter starts 100-135 mm in front of or behind its goal across the row
// (side drawn per letter), jittered along the row and in yaw, clear of the
// goal row, of the other letters by a closed hand's width, and reachable.
export function sampleStart(wordInfo, seed) {
  const goals = wordInfo.letters.map((l) => l.goal);
  const n = goals.length;
  const rng = makeRng(seed);
  const goalPolys = wordInfo.letters.map((l) => poseRings(l.data, l.goal.x, l.goal.y, l.goal.yaw));
  const [offMin, offMax] = LAYOUT.offset;
  for (let attempt = 0; attempt < 500; attempt++) {
    const poses = new Array(n).fill(null);
    const polys = new Array(n).fill(null);
    const order = shuffled(n, rng);
    let ok = true;
    for (const i of order) {
      const l = wordInfo.letters[i];
      let placed = false;
      for (let tries = 0; tries < 200; tries++) {
        const side = rng() < 0.5 ? 1 : -1;
        const x = l.goal.x + side * (offMin + rng() * (offMax - offMin));
        const y = l.goal.y + (-LAYOUT.jitter + rng() * 2 * LAYOUT.jitter);
        const yaw = l.goal.yaw + (-LAYOUT.yawJitter + rng() * 2 * LAYOUT.yawJitter);
        const rings = poseRings(l.data, x, y, yaw);
        const b = ringsBounds(rings);
        if (b.minX < LAYOUT.xRange[0] || b.maxX > LAYOUT.xRange[1]) continue;
        let bad = false;
        for (let k = 0; k < n; k++) {
          if (ringsDistance(rings, goalPolys[k]) < LAYOUT.goalClear) { bad = true; break; }
        }
        if (bad) continue;
        if (!reachable('start', 'left', x, y) && !reachable('start', 'right', x, y)) continue;
        for (let k = 0; k < n; k++) {
          if (polys[k] && ringsDistance(rings, polys[k]) < LAYOUT.blockClear) { bad = true; break; }
        }
        if (bad) continue;
        poses[i] = { x, y, yaw };
        polys[i] = rings;
        placed = true;
        break;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return poses;
  }
  throw new Error(`no start layout packed for seed ${seed}`);
}

// Split goals between arms: each goal to the arm whose base is nearer, in
// phrase order (upstream bimanual_rss._split + keep_order).
export function splitArms(wordInfo) {
  const bases = {
    left: LAYOUT.arms.left.base,
    right: LAYOUT.arms.right.base,
  };
  const out = { left: [], right: [] };
  for (const l of wordInfo.letters) {
    const dL = Math.hypot(l.goal.x - bases.left[0], l.goal.y - bases.left[1]);
    const dR = Math.hypot(l.goal.x - bases.right[0], l.goal.y - bases.right[1]);
    out[dL <= dR ? 'left' : 'right'].push(l.index);
  }
  return out;
}
