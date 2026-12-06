// Synthetic "aerial orthophoto" generator — the demo's built-in imagery
// source. Draws a procedural city plan top-down (roads, blocks, buildings
// with cast shadows, parks, a pond) into a canvas so the whole
// imagery → semantics → 3D pipeline can be exercised end to end without
// drone data. Deterministic via the seeded RNG.

import { rng, rngRange, rngInt, seedRandom } from '../random.js';

export function generateSampleAerial(size = 512, { sunElevation = 45, sunAzimuth = 315 } = {}) {
  seedRandom(20261206);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  const px = size / 512; // scale strokes with resolution

  // ------------------------------------------------------------ ground base
  g.fillStyle = '#6f8f52';
  g.fillRect(0, 0, size, size);
  // soil / grass mottle
  for (let i = 0; i < 2600; i++) {
    const v = rng();
    g.fillStyle =
      v > 0.55 ? `rgba(190,200,120,${(v - 0.55) * 0.35})` : `rgba(40,70,30,${v * 0.5})`;
    const r = rngRange(1, 5) * px;
    g.fillRect(rng() * size, rng() * size, r, r);
  }

  // ------------------------------------------------------------ road network
  // classes: highway 10px, avenue 6px, street 3px (at 512)
  const roads = [];
  const mid = size / 2;

  // ring road (highway)
  roads.push({ pts: roundedRing(mid, mid, size * 0.4), w: 10 });
  // cross avenues
  roads.push({ pts: [[size * 0.05, mid], [size * 0.95, mid]], w: 6 });
  roads.push({ pts: [[mid, size * 0.05], [mid, size * 0.95]], w: 6 });
  // outer bypass arc (clear of the built-up area inside the ring)
  roads.push({ pts: arcPts(mid, mid, size * 0.47, -0.75 * Math.PI, 0.1 * Math.PI), w: 10 });
  // inner streets: grid crossing the full frame (connected to the ring, so
  // flood-fill block segmentation actually encloses city blocks). Jitter is
  // small enough that buildings keep a safe margin from the corridors.
  const cells = 5;
  for (let i = 1; i < cells; i++) {
    const t = i / cells;
    const jitter = rngRange(-8, 8) * px;
    roads.push({
      pts: [
        [size * 0.02, mid - size * 0.4 * (1 - 2 * t) + jitter],
        [size * 0.98, mid - size * 0.4 * (1 - 2 * t) + jitter],
      ],
      w: 3,
    });
    const jitter2 = rngRange(-8, 8) * px;
    roads.push({
      pts: [
        [mid - size * 0.4 * (1 - 2 * t) + jitter2, size * 0.02],
        [mid - size * 0.4 * (1 - 2 * t) + jitter2, size * 0.98],
      ],
      w: 3,
    });
  }

  for (const road of roads) {
    g.strokeStyle = '#565b63';
    g.lineWidth = road.w * px;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(road.pts[0][0], road.pts[0][1]);
    for (const [x, y] of road.pts.slice(1)) g.lineTo(x, y);
    g.stroke();
    // worn center
    g.strokeStyle = 'rgba(90,95,102,0.7)';
    g.lineWidth = road.w * px * 0.5;
    g.stroke();
  }

  // ------------------------------------------------------------ pond
  // placed clear of the ring road so it never covers road pixels
  g.fillStyle = '#2f4f76';
  g.beginPath();
  g.ellipse(size * 0.86, size * 0.85, size * 0.06, size * 0.04, 0.4, 0, Math.PI * 2);
  g.fill();

  // ------------------------------------------------------------ parks
  // centered on street-grid cells so they never cover a road corridor
  const parkSpots = [
    [size * 0.3, size * 0.3, size * 0.055],
    [size * 0.5, size * 0.7, size * 0.05],
  ];
  for (const [cx, cy, r] of parkSpots) {
    g.fillStyle = '#4f7a42';
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.8, rngRange(0, 3), 0, Math.PI * 2);
    g.fill();
    // tree canopies
    for (let i = 0; i < 46; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * r;
      g.fillStyle = `rgb(${rngInt(38, 70)},${rngInt(96, 140)},${rngInt(34, 60)})`;
      g.beginPath();
      g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8, rngRange(2, 4.5) * px, 0, Math.PI * 2);
      g.fill();
    }
  }

  // street trees along avenues
  for (const road of roads) {
    if (road.w < 5) continue;
    for (let t = 0.06; t < 1; t += 0.055) {
      const [x, y] = lerpPoly(road.pts, t);
      const off = road.w * 0.9 * px;
      g.fillStyle = `rgb(${rngInt(40, 66)},${rngInt(100, 138)},${rngInt(36, 58)})`;
      g.beginPath();
      g.arc(x + off, y + off * 0.4, rngRange(1.8, 3.2) * px, 0, Math.PI * 2);
      g.fill();
    }
  }

  // ------------------------------------------------------------ buildings
  // block-aligned rows of rect roofs with heights (m). shadowDir derived from
  // sun azimuth: shadows fall towards azimuth + 180°.
  const elevRad = (sunElevation * Math.PI) / 180;
  const azimRad = ((sunAzimuth + 180) * Math.PI) / 180;
  const shadowVec = [Math.sin(azimRad), -Math.cos(azimRad)]; // +y down in image

  const buildings = [];
  // Buildings live strictly inside street-grid cells with a safe margin from
  // every road corridor (jitter ≤ 8px + half street width ≤ 14px), inside the
  // ring, and away from the parks — so roofs never cover road pixels and the
  // block segmentation stays watertight.
  const gridLines = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
  const margin = 14 * px;
  const ringR = size * 0.4;
  for (let cy = 0; cy < 5; cy++) {
    for (let cx = 0; cx < 5; cx++) {
      const x0 = size * gridLines[cx] + margin;
      const x1 = size * gridLines[cx + 1] - margin;
      const y0 = size * gridLines[cy] + margin;
      const y1 = size * gridLines[cy + 1] - margin;
      if (x1 - x0 < 18 * px || y1 - y0 < 18 * px) continue;
      const ccx = (x0 + x1) / 2;
      const ccy = (y0 + y1) / 2;
      if (Math.hypot(ccx - mid, ccy - mid) > ringR - 24 * px) continue; // outside ring
      let inPark = false;
      for (const [pcx, pcy, pr] of parkSpots) {
        if (Math.hypot(ccx - pcx, ccy - pcy) < pr + Math.max(x1 - x0, y1 - y0) * 0.55) inPark = true;
      }
      if (inPark) continue;
      const cols = rngInt(2, 3);
      const rows = rngInt(2, 3);
      const bw = (x1 - x0) / cols;
      const bh = (y1 - y0) / rows;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (rng() < 0.18) continue; // gaps
          const x = x0 + c * bw + rngRange(2, 5) * px;
          const y = y0 + r * bh + rngRange(2, 5) * px;
          const w = bw * rngRange(0.6, 0.85);
          const h = bh * rngRange(0.6, 0.85);
          const tall = rng();
          const heightM = tall > 0.86 ? rngRange(48, 88) : tall > 0.45 ? rngRange(15, 32) : rngRange(6, 12);
          buildings.push({ x, y, w, h, heightM });
        }
      }
    }
  }

  // cast shadows first (under roofs)
  const mpp = 1128 / size; // scene ~1.13 km wide at 512 px → 2.2 m/px
  for (const b of buildings) {
    const lenPx = Math.max(2, (b.heightM / Math.tan(elevRad)) / mpp);
    const dx = shadowVec[0] * lenPx;
    const dy = shadowVec[1] * lenPx;
    g.fillStyle = 'rgba(18, 22, 30, 0.55)';
    g.beginPath();
    g.moveTo(b.x, b.y);
    g.lineTo(b.x + b.w, b.y);
    g.lineTo(b.x + b.w + dx, b.y + dy);
    g.lineTo(b.x + b.w + dx, b.y + b.h + dy);
    g.lineTo(b.x + dx, b.y + b.h + dy);
    g.lineTo(b.x, b.y + b.h);
    g.closePath();
    g.fill();
  }

  // roofs
  for (const b of buildings) {
    const warm = b.heightM < 14;
    // keep roofs clearly brighter than asphalt so low-sat concrete roofs
    // don't fall into the road class (v < 0.52)
    const base = warm
      ? [rngInt(160, 195), rngInt(130, 158), rngInt(100, 125)]
      : [rngInt(138, 172), rngInt(146, 172), rngInt(165, 190)];
    g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
    g.fillRect(b.x, b.y, b.w, b.h);
    // roof detail: AC units / ridge
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(b.x + b.w * 0.2, b.y + b.h * 0.3, b.w * 0.18, b.h * 0.16);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(b.x + 1, b.y + 1, b.w - 2 * px, 2 * px);
  }

  // ------------------------------------------------------------ vignette
  const grd = g.createRadialGradient(mid, mid, size * 0.35, mid, mid, size * 0.75);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,0.08)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);

  return g.getImageData(0, 0, size, size);
}

function arcPts(cx, cy, r, a0, a1) {
  const pts = [];
  const n = 36;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function roundedRing(cx, cy, r) {
  const pts = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 + Math.sin(a * 3) * 0.02);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

function lerpPoly(pts, t) {
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(d);
    total += d;
  }
  let target = t * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const f = segs[i] > 0 ? target / segs[i] : 0;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
      ];
    }
    target -= segs[i];
  }
  return pts[pts.length - 1];
}
