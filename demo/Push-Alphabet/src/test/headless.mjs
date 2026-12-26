// Headless verification of the Push Alphabet browser port (same modules the page runs).
//
//   node src/test/headless.mjs            full suite (~10 s)
//
// Checks:
//   1. AUTOLAB's goal layout matches upstream layout.json (goals_rel, row length)
//   2. word validation: empty / non A-Z / >7 letters / row > 660 mm
//   3. start sampler honours the up/down offsets and keeps blocks off the goal row
//   4. every single letter A-Z (seed 0) is pushed into its goal within +-10 mm
//   5. five words succeed: AUTOLAB s7, CAT s1, ROBOTIC s0, HELLO s0, JAZZ s0
//   6. runs are deterministic: the same word + seed gives the same verdict

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';

import { initRapier } from '../sim/sim.js';
import {
  buildWord, checkWord, sampleStart, splitArms, reachable,
} from '../sim/layout.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../..');
const UP_LAYOUT = resolve(
  REPO,
  'external/push-alphabet/tasks/ur5_bimanual/assets/letters_h80_t25/layout.json'
);

let failures = 0;
const ok = (name) => console.log(`PASS  ${name}`);
const bad = (name, err) => {
  failures++;
  console.log(`FAIL  ${name}: ${err?.message || err}`);
};

function check(name, fn) {
  try { fn(); ok(name); } catch (e) { bad(name, e); }
}

const R = await initRapier();
const { WordRunner } = await import('../sim/planner.js');

function runWord(word, seed, limit = 60) {
  const info = buildWord(word);
  assert.ok(info.ok, `buildWord(${word}) failed: ${info.reason}`);
  const runner = new WordRunner(R, info, seed);
  while (!runner.done && runner.time < limit) runner.stepOnce();
  const verdict = runner.verdict;
  runner.dispose();
  return verdict;
}

// ---------------------------------------------------------------- 1. layout vs upstream
check('AUTOLAB goals match upstream layout.json', () => {
  const info = buildWord('AUTOLAB');
  const layout = JSON.parse(readFileSync(UP_LAYOUT, 'utf8'));
  assert.ok(Math.abs(info.rowLength - layout.row_length_m) < 1e-6,
    `row length ${info.rowLength} != ${layout.row_length_m}`);
  assert.equal(info.letters.length, layout.goals_rel.length);
  for (let i = 0; i < info.letters.length; i++) {
    const g = info.letters[i].goal;
    const [dx, dy, yaw] = layout.goals_rel[i];
    assert.ok(Math.abs(g.x - (dx - 0.15)) < 1e-6, `letter ${i} x ${g.x} != ${dx - 0.15}`);
    assert.ok(Math.abs(g.y - dy) < 1e-6, `letter ${i} y ${g.y} != ${dy}`);
    assert.ok(Math.abs(g.yaw - yaw) < 1e-9, `letter ${i} yaw ${g.yaw} != ${yaw}`);
  }
});

// ---------------------------------------------------------------- 2. word checks
check('word validation', () => {
  assert.equal(checkWord('').ok, false);
  assert.equal(checkWord('HELLO1').ok, false);
  assert.equal(checkWord('ABCDEFGH').ok, false);
  assert.equal(checkWord('WWWWWWW').ok, false);   // row 901 mm > 660 mm
  assert.equal(checkWord('autolab').word, 'AUTOLAB');
  assert.equal(buildWord('AUTOLAB').letters.map((l) => l.tag).join(','), 'a_1,u,t,o,l,a_2,b');
  assert.deepEqual(buildWord('AUTOLAB').letters.map((l) => l.ink),
    ['navy', 'navy', 'navy', 'navy', 'gold', 'gold', 'gold']);
});

// ---------------------------------------------------------------- 3. start sampler
check('start sampler: offsets, clearance, reach', () => {
  const info = buildWord('AUTOLAB');
  const starts = sampleStart(info, 7);
  assert.equal(starts.length, 7);
  for (let i = 0; i < starts.length; i++) {
    const p = starts[i], g = info.letters[i].goal;
    const dx = Math.abs(p.x - g.x);
    assert.ok(dx >= 0.100 - 1e-9 && dx <= 0.135 + 1e-9, `offset ${dx}`);
    assert.ok(Math.abs(p.y - g.y) <= 0.012 + 1e-9, 'y jitter');
    assert.ok(Math.abs(p.yaw - g.yaw) <= 0.5 + 1e-9, 'yaw jitter');
    assert.ok(reachable('start', 'left', p.x, p.y) || reachable('start', 'right', p.x, p.y), 'reach');
  }
  assert.deepEqual(splitArms(info), { left: [3, 4, 5, 6], right: [0, 1, 2] });
});

// ---------------------------------------------------------------- 4. single letters
console.log('--- single letters, seed 0 ---');
for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  try {
    const v = runWord(ch, 0, 40);
    if (!v || !v.success) throw new Error(v ? `${v.nPlaced}/1 placed, ${v.letters[0].centreErrMm} mm` : 'no verdict');
    ok(`letter ${ch}  dp=${v.letters[0].centreErrMm} mm  t=${v.simTime} s`);
  } catch (e) {
    bad(`letter ${ch}`, e);
  }
}

// ---------------------------------------------------------------- 5. words
console.log('--- words ---');
for (const [word, seed] of [['AUTOLAB', 7], ['CAT', 1], ['ROBOTIC', 0], ['HELLO', 0], ['JAZZ', 0]]) {
  try {
    const v = runWord(word, seed, 90);
    if (!v || !v.success) {
      const miss = v ? v.letters.filter((l) => !l.placed)
        .map((l) => `${l.tag}:${l.centreErrMm}mm/${l.yawErrDeg}°`).join(' ') : 'no verdict';
      throw new Error(`${v?.nPlaced}/${v?.nLetters} placed  ${miss}`);
    }
    ok(`${word} seed ${seed}  ${v.nPlaced}/${v.nLetters}  t=${v.simTime}s  pushes=${v.pushes}  ` +
       `maxErr=${Math.max(...v.letters.map((l) => l.centreErrMm))}mm`);
  } catch (e) {
    bad(`${word} seed ${seed}`, e);
  }
}

// ---------------------------------------------------------------- 6. determinism
check('deterministic replay (CAT seed 2)', () => {
  const a = runWord('CAT', 2, 60);
  const b = runWord('CAT', 2, 60);
  assert.deepEqual(a, b);
});

if (existsSync(UP_LAYOUT)) {
  console.log('(layout comparison used external/push-alphabet)');
}

if (failures) {
  console.log(`\n${failures} FAILED`);
  process.exit(1);
}
console.log('\nall checks passed');
