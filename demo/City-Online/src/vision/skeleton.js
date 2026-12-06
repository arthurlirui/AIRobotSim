// Road centerline extraction: Zhang–Suen thinning of the road mask, then a
// graph trace over the skeleton — endpoints, chain pixels and junction pixels
// become nodes/edges, producing a road network with per-edge widths sampled
// from the mask's distance transform. Pure JS.

import { simplify as simplifyPolyline } from './contours.js';

// Zhang–Suen iterative thinning. mask is modified in place; returns it.
// Image space: +y is down; "N" below is -y. The conditions are symmetric
// under N/S reflection, so the orientation convention is harmless.
export function zhangSuen(mask, width, height) {
  const at = (x, y) =>
    x >= 0 && y >= 0 && x < width && y < height ? mask[y * width + x] : 0;

  let changed = true;
  while (changed) {
    changed = false;
    for (const step of [0, 1]) {
      const toClear = [];
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          if (at(x, y) !== 1) continue;
          const NW = at(x - 1, y - 1);
          const N = at(x, y - 1);
          const NE = at(x + 1, y - 1);
          const W = at(x - 1, y);
          const E = at(x + 1, y);
          const SW = at(x - 1, y + 1);
          const S = at(x, y + 1);
          const SE = at(x + 1, y + 1);

          const b = NW + N + NE + W + E + SW + S + SE;
          if (b < 2 || b > 6) continue;

          // A = number of 0→1 transitions in the circular neighbour sequence
          const seq = [W, NW, N, NE, E, SE, S, SW];
          let a = 0;
          for (let i = 0; i < 8; i++) {
            if (seq[i] === 0 && seq[(i + 1) % 8] === 1) a++;
          }
          if (a !== 1) continue;

          // canonical Zhang–Suen products:
          //   sub-iteration 1: P2·P4·P6 = 0 and P4·P6·P8 = 0
          //   sub-iteration 2: P2·P4·P8 = 0 and P2·P6·P8 = 0
          // with P2=N, P4=E, P6=S, P8=W
          if (step === 0) {
            if (N * E * S !== 0) continue;
            if (E * S * W !== 0) continue;
          } else {
            if (N * E * W !== 0) continue;
            if (N * S * W !== 0) continue;
          }
          toClear.push(y * width + x);
        }
      }
      if (toClear.length) {
        changed = true;
        for (const idx of toClear) mask[idx] = 0;
      }
    }
  }
  return mask;
}

// Trace the skeleton into a graph.
// dist: Float32Array distance transform of the ORIGINAL road mask (distance
// from mask interior to the nearest background pixel) — used for widths.
//
// Junction pixels (≥3 skeleton neighbours) form clusters around crossings;
// clusters within Chebyshev distance 2 are merged into a single node so a
// cross reads as 1 junction + 4 endpoints instead of a fuzz of micro-edges.
// Returns { nodes: [{x, y, id}], edges: [{a, b, points: [[x,y],...], width}] }.
export function traceSkeleton(skeleton, dist, width, height) {
  const at = (x, y) =>
    x >= 0 && y >= 0 && x < width && y < height ? skeleton[y * width + x] : 0;
  const pixelKey = (x, y) => y * width + x;

  // ------------------------------------------------ classify node pixels
  // Branch count A = number of 0→1 transitions in the circular neighbour
  // sequence: chain pixels have A≤2 even in staircase diagonals (where raw
  // neighbour count would misfire), junctions have A≥3, endpoints A=1&n=1.
  const CIRC = [
    [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1],
  ];
  const nodePixels = [];
  const branchCount = new Map(); // pixelKey → A
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (at(x, y) !== 1) continue;
      const p = CIRC.map(([dx, dy]) => at(x + dx, y + dy));
      let a = 0;
      for (let i = 0; i < 8; i++) {
        if (p[i] === 0 && p[(i + 1) % 8] === 1) a++;
      }
      const n = p.reduce((s, v) => s + v, 0);
      if (a >= 3 || (a === 1 && n === 1)) {
        nodePixels.push({ x, y, junction: a >= 3 });
        branchCount.set(pixelKey(x, y), a);
      }
    }
  }

  // ------------------------------------------------ cluster close node pixels
  const isNodePixel = new Set(nodePixels.map((p) => pixelKey(p.x, p.y)));
  const parent = new Map();
  const find = (k) => {
    while (parent.get(k) !== k) {
      parent.set(k, parent.get(parent.get(k)));
      k = parent.get(k);
    }
    return k;
  };
  const union = (a, b) => {
    parent.set(find(a), find(b));
  };
  for (const k of isNodePixel) parent.set(k, k);

  for (const p of nodePixels) {
    // merge with node pixels within Chebyshev distance 2
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const k = pixelKey(p.x + dx, p.y + dy);
        if (isNodePixel.has(k)) union(pixelKey(p.x, p.y), k);
      }
    }
  }

  const clusters = new Map(); // root → [pixels]
  for (const p of nodePixels) {
    const root = find(pixelKey(p.x, p.y));
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(p);
  }

  const nodes = [];
  const nodeAt = new Map(); // pixel key → node id (all cluster pixels)
  for (const pixels of clusters.values()) {
    const id = nodes.length;
    const isJunction = pixels.some((p) => p.junction);
    let clusterPixels = pixels;
    if (isJunction) {
      // Junction tangles extend one ring beyond the classified pixels (the
      // chain pixels orthogonally adjacent to the crossing). Absorb them so
      // chain walks don't misread the crossing as a branch point.
      const set = new Map(pixels.map((p) => [pixelKey(p.x, p.y), p]));
      for (const p of pixels) {
        for (const [dx, dy] of CIRC) {
          const k = pixelKey(p.x + dx, p.y + dy);
          if (set.has(k)) continue;
          if (at(p.x + dx, p.y + dy) === 1) set.set(k, { x: p.x + dx, y: p.y + dy });
        }
      }
      clusterPixels = [...set.values()];
    }
    const cx = Math.round(clusterPixels.reduce((s, p) => s + p.x, 0) / clusterPixels.length);
    const cy = Math.round(clusterPixels.reduce((s, p) => s + p.y, 0) / clusterPixels.length);
    nodes.push({ x: cx, y: cy, id, pixels: clusterPixels });
    for (const p of clusterPixels) nodeAt.set(pixelKey(p.x, p.y), id);
  }

  const visited = new Uint8Array(skeleton.length);
  for (const k of nodeAt.keys()) visited[k] = 1;

  // ------------------------------------------------ walk chains
  const edges = [];
  const dirs = [
    [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
  ];

  for (const node of nodes) {
    for (const start of node.pixels) {
      for (const [dx, dy] of dirs) {
        const nx = start.x + dx;
        const ny = start.y + dy;
        if (at(nx, ny) !== 1) continue;
        const nIdx = pixelKey(nx, ny);
        if (visited[nIdx]) continue; // other clusters/own cluster pixels

        const points = [[start.x, start.y]];
        let px = start.x;
        let py = start.y;
        let cx = nx;
        let cy = ny;
        let widthSum = 0;
        let widthN = 0;
        let guard = 0;
        let closed = false;
        while (guard++ < skeleton.length) {
          visited[pixelKey(cx, cy)] = 1;
          points.push([cx, cy]);
          widthSum += dist[pixelKey(cx, cy)];
          widthN++;
          const reached = nodeAt.get(pixelKey(cx, cy));
          if (reached !== undefined) {
            edges.push({ a: node.id, b: reached, points, width: (widthSum / widthN) * 2 });
            closed = true;
            break;
          }
          // step to the single unvisited neighbour
          let nextX = -1;
          let nextY = -1;
          let branch = false;
          for (let ddy = -1; ddy <= 1; ddy++) {
            for (let ddx = -1; ddx <= 1; ddx++) {
              if (ddx === 0 && ddy === 0) continue;
              const sx = cx + ddx;
              const sy = cy + ddy;
              if (at(sx, sy) !== 1) continue;
              if (sx === px && sy === py) continue;
              if (visited[pixelKey(sx, sy)]) continue;
              if (nextX !== -1) branch = true;
              else {
                nextX = sx;
                nextY = sy;
              }
            }
          }
          if (nextX === -1 || branch) {
            // all neighbours visited: either we reached another node's cluster
            // (link to it) or this is a genuine dead end (new node)
            let linkNode = null;
            for (let ddy = -1; ddy <= 1; ddy++) {
              for (let ddx = -1; ddx <= 1; ddx++) {
                if (ddx === 0 && ddy === 0) continue;
                const sx = cx + ddx;
                const sy = cy + ddy;
                if (at(sx, sy) !== 1) continue;
                const nid = nodeAt.get(pixelKey(sx, sy));
                if (nid !== undefined && nid !== node.id) linkNode = nid;
              }
            }
            if (linkNode !== null) {
              edges.push({ a: node.id, b: linkNode, points, width: (widthSum / widthN) * 2 });
            } else {
              const id = nodes.length;
              nodes.push({ x: cx, y: cy, id, pixels: [{ x: cx, y: cy }] });
              nodeAt.set(pixelKey(cx, cy), id);
              edges.push({ a: node.id, b: id, points, width: (widthSum / widthN) * 2 });
            }
            closed = true;
            break;
          }
          px = cx;
          py = cy;
          cx = nextX;
          cy = nextY;
        }
        if (!closed && points.length >= 2) {
          // guard exhausted — accept the partial chain
          edges.push({ a: node.id, b: node.id, points, width: (widthSum / Math.max(1, widthN)) * 2 });
        }
      }
    }
  }

  // deduplicate edges (a→b vs b→a), drop self loops
  const seen = new Set();
  const unique = edges.filter((e) => {
    if (e.a === e.b) return false;
    const k = Math.min(e.a, e.b) + '-' + Math.max(e.a, e.b);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return { nodes, edges: unique };
}

// Merge successive collinear-ish points of an edge polyline (Douglas–Peucker)
// and drop zero-length edges.
export function simplifyGraph(graph, tolerance = 1.2) {
  const clean = [];
  for (const edge of graph.edges) {
    let pts = edge.points;
    if (pts.length > 2) {
      pts = simplifyPolyline(pts, tolerance);
    }
    if (pts.length < 2) continue;
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    clean.push({ ...edge, points: pts });
  }
  return { nodes: graph.nodes, edges: clean };
}
