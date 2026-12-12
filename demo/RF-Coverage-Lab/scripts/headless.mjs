// RF Coverage Lab — headless numeric verification, no browser needed.
// Imports the real model modules and asserts the same values the Python
// kernel (comm/) produces. Run: node scripts/headless.mjs

import assert from "node:assert/strict";
import {
  fsplDb, ciPlDb, mmWaveO2DbPerKm, thzAbsorptionDbPerM,
  pathLossDb, thermalNoiseDbm, snrDb, shannonCapacityBps,
  evaluateLink, segmentRectEntry, blocked, TECHNOLOGIES,
} from "../src/channel.js";
import { buildCity, CITY, streetCenter } from "../src/city.js";
import { samplePoint, renderCoverage, MAP_RES } from "../src/coverage.js";

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`[ok] ${name}`);
};

// 1. Friis free-space: PL(100 m, 3.5 GHz) = 20·log10(4πd/λ) ≈ 83.33 dB
check("Friis FSPL(100m, 3.5GHz) ≈ 83.33 dB", () => {
  const pl = fsplDb(100, 3.5e9);
  assert.ok(Math.abs(pl - 83.329) < 0.01, `got ${pl}`);
});

// 2. CI model (38.901): PL(100 m, 3.5 GHz, n=2) = 32.4 + 40 + 10.88 ≈ 83.3 dB
check("CI(100m, 3.5GHz, n=2) ≈ 83.28 dB", () => {
  const pl = ciPlDb(100, 3.5e9, 2.0);
  assert.ok(Math.abs(pl - (32.4 + 40 + 20 * Math.log10(3.5))) < 0.01, `got ${pl}`);
});

// 3. mmWave oxygen absorption table (the 60 GHz peak is the whole point)
check("mmWave O2 absorption: 28→0.1, 60→15 dB/km", () => {
  assert.equal(mmWaveO2DbPerKm(28e9), 0.1);
  assert.equal(mmWaveO2DbPerKm(60e9), 15.0);
  assert.equal(mmWaveO2DbPerKm(45e9), 0.1); // outside ±20 % band → default
});

// 4. THz molecular absorption, log-freq interpolation.
// Kernel formula: t=(log f−log 100G)/(log 200G−log 100G)=0.4854 → 0.02·(1−t)+0.08·t ≈ 0.0491 dB/m
check("THz absorption(140GHz) ≈ 0.0491 dB/m", () => {
  const a = thzAbsorptionDbPerM(140e9);
  assert.ok(Math.abs(a - 0.04913) < 0.001, `got ${a}`);
  assert.equal(thzAbsorptionDbPerM(90e9), 0.02); // clamped below table
});

// 5. NLOS penalties land exactly on the kernel defaults
check("NLOS penalty: NR +20, mmWave +30, THz +40 dB", () => {
  const d = 100;
  assert.ok(Math.abs(pathLossDb(TECHNOLOGIES.nr, d, false) - pathLossDb(TECHNOLOGIES.nr, d, true) - 20) < 1e-9);
  assert.ok(Math.abs(pathLossDb(TECHNOLOGIES.mmwave28, d, false) - pathLossDb(TECHNOLOGIES.mmwave28, d, true) - 30) < 1e-9);
  assert.ok(Math.abs(pathLossDb(TECHNOLOGIES.thz, d, false) - pathLossDb(TECHNOLOGIES.thz, d, true) - 40) < 1e-9);
});

// 6. Thermal noise: N = kTB, 100 MHz @ 290 K NF 7 → −87 dBm
check("thermal noise(100 MHz, NF 7) ≈ −87.0 dBm", () => {
  const n = thermalNoiseDbm({ bandwidthHz: 100e6, noiseFigureDb: 7, temperatureK: 290 });
  assert.ok(Math.abs(n - (-87.0)) < 0.1, `got ${n}`);
});

// 7. Shannon: SNR 10 dB over 100 MHz → ≈ 346 Mbps (within 1 %)
check("Shannon(10 dB, 100 MHz) ≈ 346 Mbps", () => {
  const c = shannonCapacityBps(10, 100e6);
  assert.ok(Math.abs(c / 1e6 - 345.9) < 1, `got ${(c / 1e6).toFixed(1)}`);
});

// 8. Segment-rect entry (Liang–Barsky) geometry
check("segmentRectEntry hits and misses", () => {
  const r = { x: 10, z: 0, w: 10, d: 10 };
  assert.ok(segmentRectEntry(0, 5, 40, 5, r) !== null); // passes through
  assert.equal(segmentRectEntry(0, 20, 40, 20, r), null); // well clear
  assert.equal(segmentRectEntry(25, 5, 40, 5, r), null); // starts inside band, exits — no entry
});

// 9. 2.5-D blockage: a wall between tx and rx blocks; a tall rx sees over it
check("2.5-D LoS blockage verdicts", () => {
  const bld = [{ x: 9, z: -2, w: 2, d: 4, h: 20 }];
  const tx = { x: 0, z: 0, h: 30 };
  assert.equal(blocked(tx, { x: 20, z: 0, h: 1.6 }, bld), true); // ray dips under 20 m
  assert.equal(blocked(tx, { x: 20, z: 0, h: 25 }, bld), false); // clears the roof
  assert.equal(blocked(tx, { x: 20, z: 30, h: 1.6 }, bld), false); // off to the side
});

// 10. City is deterministic and streets are where we say
check("deterministic city + street centrelines", () => {
  const a = buildCity();
  const b = buildCity();
  assert.deepEqual(a.buildings, b.buildings);
  assert.ok(a.buildings.length > 20, "city too empty");
  const pitch = CITY.size / CITY.blockCount;
  assert.ok(Math.abs(streetCenter(0) - (-CITY.size / 2 + pitch - CITY.street / 2)) < 1e-9);
});

// 11. evaluateLink end-to-end: NR @ 100 m LoS → SNR ≈ Pt+Gt+Gr−PL−N
check("evaluateLink NR @100 m LoS sanity", () => {
  const bs = { x: 0, z: 0, h: 26 };
  const rx = { x: 100, z: 0, h: 1.6 };
  const link = evaluateLink(TECHNOLOGIES.nr, 43, bs, rx, []);
  assert.equal(link.los, true);
  const expectSnr = 43 + 17 + 0 - ciPlDb(100, 3.5e9, 2) - thermalNoiseDbm(TECHNOLOGIES.nr.radio);
  assert.ok(Math.abs(link.snrDb - expectSnr) < 1e-9);
  assert.ok(link.capacityBps > 1e9, "NR @100m should exceed 1 Gbps");
});

// 12. Coverage maps: NR blankets the city, THz starves, and the mean-SNR
// ladder is strictly monotone in carrier frequency (CI loss + O2 + penalties).
check("coverage ranking: NR > mmWave28 > mmWave60 > THz", () => {
  const { buildings } = buildCity();
  const stations = [
    { x: streetCenter(1), z: streetCenter(1), h: 26 },
    { x: streetCenter(4), z: streetCenter(1), h: 26 },
    { x: streetCenter(2), z: streetCenter(4), h: 26 },
  ];
  const fakeCtx = { createImageData: () => ({ data: new Uint8ClampedArray(MAP_RES * MAP_RES * 4) }), putImageData: () => {} };
  const cover = (tech) => {
    const s = renderCoverage(fakeCtx, {
      tech, txPowerDbm: tech.radio.txPowerDbm, stations, buildings,
      mode: "heat", groundSize: CITY.size, rxH: CITY.rxHeight,
    });
    return { frac: s.covered / s.samples, mean: s.meanSnrDb };
  };
  const nr = cover(TECHNOLOGIES.nr);
  const mm28 = cover(TECHNOLOGIES.mmwave28);
  const mm60 = cover(TECHNOLOGIES.mmwave60);
  const thz = cover(TECHNOLOGIES.thz);
  assert.ok(nr.frac > 0.6, `NR covered ${nr.frac}`);
  assert.ok(
    nr.mean > mm28.mean && mm28.mean > mm60.mean && mm60.mean > thz.mean,
    `mean-SNR ladder ${nr.mean}/${mm28.mean}/${mm60.mean}/${thz}`
  );
  assert.ok(thz.frac < 0.6, `THz covered ${thz.frac} — the 6G coverage problem should be visible`);
});

// 13. samplePoint best-server pick is the strongest RSRP
check("samplePoint picks the strongest server", () => {
  const { buildings } = buildCity();
  const stations = [
    { x: -40, z: 0, h: 26 },
    { x: 60, z: 0, h: 26 },
  ];
  const near = samplePoint(TECHNOLOGIES.nr, 43, stations, buildings, -36, 0, 1.6);
  assert.equal(near.serverIdx, 0);
  const far = samplePoint(TECHNOLOGIES.nr, 43, stations, buildings, 56, 0, 1.6);
  assert.equal(far.serverIdx, 1);
});

console.log(`\n${passed}/13 HEADLESS OK`);
