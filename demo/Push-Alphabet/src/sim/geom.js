// 2D polygon helpers for the letter blocks (footprints are the upstream planner's
// simplified DejaVu Sans polygons in metres, centred on each block's COM).

import { clamp, rot2 } from './mathx.js';

// Transform a letter's body-frame rings into world coordinates at pose (x, y, yaw).
export function poseRings(letter, x, y, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return letter.rings.map((ring) =>
    ring.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c])
  );
}

export function ringsBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

// Even-odd ray casting across every ring: inside the exterior, outside every hole.
export function pointInRings(rings, px, py) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      if ((yi > py) !== (yj > py) &&
          px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function segPointDist2(ax, ay, bx, by, px, py) {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = clamp(t, 0, 1);
  const dx = px - (ax + t * vx), dy = py - (ay + t * vy);
  return dx * dx + dy * dy;
}

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function segSegDist2(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay;
  const sx = dx - cx, sy = dy - cy;
  if (cross(rx, ry, cx - ax, cy - ay) * cross(rx, ry, dx - ax, dy - ay) <= 0 &&
      cross(sx, sy, ax - cx, ay - cy) * cross(sx, sy, bx - cx, by - cy) <= 0) {
    return 0; // segments touch or cross
  }
  return Math.min(
    segPointDist2(ax, ay, bx, by, cx, cy),
    segPointDist2(ax, ay, bx, by, dx, dy),
    segPointDist2(cx, cy, dx, dy, ax, ay),
    segPointDist2(cx, cy, dx, dy, bx, by)
  );
}

export function ringsPointDistance(rings, px, py) {
  if (pointInRings(rings, px, py)) return 0;
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const d2 = segPointDist2(ring[j][0], ring[j][1], ring[i][0], ring[i][1], px, py);
      if (d2 < best) best = d2;
    }
  }
  return Math.sqrt(best);
}

export function ringsDistance(a, b) {
  for (const ring of a) if (pointInRings(b, ring[0][0], ring[0][1])) return 0;
  for (const ring of b) if (pointInRings(a, ring[0][0], ring[0][1])) return 0;
  let best = Infinity;
  for (const ra of a) {
    for (const rb of b) {
      for (let i = 0, j = ra.length - 1; i < ra.length; j = i++) {
        const ax = ra[j][0], ay = ra[j][1], bx = ra[i][0], by = ra[i][1];
        for (let k = 0, l = rb.length - 1; k < rb.length; l = k++) {
          const d2 = segSegDist2(ax, ay, bx, by, rb[l][0], rb[l][1], rb[k][0], rb[k][1]);
          if (d2 < best) best = d2;
          if (best === 0) return 0;
        }
      }
    }
  }
  return Math.sqrt(best);
}

// Contact library derived from the polygon alone -- port of upstream
// pushmpc.mpc_letter.contact_library (metres instead of arena pixels).
// Returns {c:[x,y], u:[nx,ny], tsign, lever} in the block's body frame: push on
// the face around c along the inward normal u; lever / tsign give the torque.
export function contactLibrary(letter, opts = {}) {
  const minFace = opts.minFace ?? 0.005;
  const out = [];
  const rings = letter.rings;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const L = Math.hypot(ex, ey);
      if (L < minFace) continue;
      let nx = -ey / L, ny = ex / L;
      const mx = a[0] + 0.5 * ex, my = a[1] + 0.5 * ey;
      if (!pointInRings(rings, mx + nx * 0.0005, my + ny * 0.0005)) {
        nx = -nx; ny = -ny;
      }
      const margin = clamp(0.25 * L, 0.0025, 0.012);
      const k = Math.max(1, Math.floor(L / 0.030));
      let ts;
      if (k > 1) {
        ts = [];
        for (let q = 0; q <= k; q++) ts.push(margin / L + ((1 - 2 * margin / L) * q) / k);
      } else {
        ts = [0.5];
      }
      const tFoot = ((0 - a[0]) * ex + (0 - a[1]) * ey) / (L * L); // COM at origin
      if (tFoot >= margin / L && tFoot <= 1 - margin / L) ts.push(tFoot);
      const uniq = [...new Set(ts.map((t) => Math.round(t * 1000) / 1000))].sort((p, q) => p - q);
      for (const t of uniq) {
        const cx = a[0] + t * ex, cy = a[1] + t * ey;
        const cz = cx * ny - cy * nx; // (r x n)_z with r = c - COM
        const rz = Math.round(cz * 10000) / 10000;
        out.push({
          c: [cx, cy],
          u: [nx, ny],
          tsign: Math.sign(rz),
          lever: Math.abs(cz),
        });
      }
    }
  }
  return out;
}
