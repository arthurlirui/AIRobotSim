// Polygon extraction from binary masks: marching squares contours plus
// Douglas–Peucker simplification and 2D polygon helpers. Pure JS.

// Ramer–Douglas–Peucker polyline simplification.
export function simplify(points, tolerance) {
  if (points.length <= 2) return points.slice();
  const sqTol = tolerance * tolerance;

  function sqSegDist(px, py, ax, ay, bx, by) {
    let dx = bx - ax;
    let dy = by - ay;
    if (dx === 0 && dy === 0) {
      dx = px - ax;
      dy = py - ay;
      return dx * dx + dy * dy;
    }
    let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  const marked = new Uint8Array(points.length);
  marked[0] = 1;
  marked[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];

  while (stack.length) {
    const [first, last] = stack.pop();
    let maxD = -1;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(points[i][0], points[i][1], points[first][0], points[first][1], points[last][0], points[last][1]);
      if (d > maxD) {
        maxD = d;
        index = i;
      }
    }
    if (maxD > sqTol && index > 0) {
      marked[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const out = [];
  for (let i = 0; i < points.length; i++) if (marked[i]) out.push(points[i]);
  return out;
}

// Marching squares over a binary mask (threshold 0.5).
// Returns an array of closed contours: [{ points: [[x,y],...] }, ...].
// Contours are traced by walking the iso-lines, so every returned polyline is
// already an ordered loop (last point ≈ first point, not duplicated).
export function traceContours(mask, width, height) {
  // sample grid: value at integer lattice points = mask pixel
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? mask[y * width + x] : 0);

  // We walk boundary edges of filled pixels directly (cell boundary tracing):
  // for each pixel boundary edge that separates a filled pixel from an empty
  // neighbor, emit the directed edge so that filled is on the left. Then chain
  // directed edges into loops.
  const edgeStart = new Map(); // "x,y" -> [edge...]
  const dirs = [
    [1, 0], // →
    [0, 1], // ↓
    [-1, 0], // ←
    [0, -1], // ↑
  ];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!at(x, y)) continue;
      // pixel corner coordinates: (x,y) top-left … in image space +y down.
      // Directed boundary edges with the interior on the left (in image space):
      if (!at(x, y - 1)) addEdge(edgeStart, [x, y], [x + 1, y]);
      if (!at(x + 1, y)) addEdge(edgeStart, [x + 1, y], [x + 1, y + 1]);
      if (!at(x, y + 1)) addEdge(edgeStart, [x + 1, y + 1], [x, y + 1]);
      if (!at(x - 1, y)) addEdge(edgeStart, [x, y + 1], [x, y]);
    }
  }

  const loops = [];
  const used = new Set();
  for (const [key, edges] of edgeStart) {
    for (let ei = 0; ei < edges.length; ei++) {
      const startKey = key + ':' + ei;
      if (used.has(startKey)) continue;
      const loop = [];
      let cur = edges[ei];
      used.add(startKey);
      loop.push(cur[0]);
      let guard = 0;
      while (guard++ < mask.length * 4) {
        loop.push(cur[1]);
        if (cur[1][0] === edges[ei][0][0] && cur[1][1] === edges[ei][0][1]) break;
        const nKey = cur[1][0] + ',' + cur[1][1];
        const candidates = edgeStart.get(nKey);
        if (!candidates || candidates.length === 0) break;
        let next = null;
        let nextIdx = -1;
        for (let c = 0; c < candidates.length; c++) {
          const ck = nKey + ':' + c;
          if (!used.has(ck)) {
            next = candidates[c];
            nextIdx = c;
            break;
          }
        }
        if (!next) break;
        used.add(nKey + ':' + nextIdx);
        cur = next;
      }
      if (loop.length >= 4) loops.push({ points: loop });
    }
  }
  return loops;
}

function addEdge(map, from, to) {
  const key = from[0] + ',' + from[1];
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push([from, to]);
}

// Polygon area (shoelace; positive = counterclockwise in standard math space,
// sign flips in image space with +y down — use abs()).
export function polygonArea(points) {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    a += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return a / 2;
}

export function polygonPerimeter(points) {
  let p = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    p += Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]);
  }
  return p;
}

export function centroid(points) {
  let sx = 0;
  let sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  return [sx / points.length, sy / points.length];
}

// Winding-agnostic point-in-polygon.
export function pointInPolygon(points, px, py) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Convert a traced loop (pixel-corner coordinates, image space +y down) into a
// footprint polygon in meters: image px → world (x, z) with y flipped so the
// polygon ends up counterclockwise when viewed from above (+y up).
export function loopToWorld(loop, { mpp, width, height, simplifyTol = 1.5 }) {
  const pts = simplify(loop, simplifyTol);
  if (pts.length < 3) return null;
  const world = pts.map(([x, y]) => [(x - width / 2) * mpp, (y - height / 2) * mpp]);
  if (polygonArea(world) < 0) world.reverse(); // ensure CCW in world XZ
  return world;
}

// Snap near-axis-aligned segments to exact axis directions (footprint
// regularization for blocky buildings). Tolerance in radians around 45°.
export function orthogonalize(points, snapDeg = 20) {
  if (points.length < 3) return points;
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const out = points.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const ang = Math.atan2(dy, dx);
    const oct = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
    const diff = Math.abs(ang - oct);
    if (diff < (snapDeg * Math.PI) / 180) {
      const len = Math.hypot(dx, dy);
      return [cx + Math.cos(oct) * len, cy + Math.sin(oct) * len];
    }
    return [x, y];
  });
  return out;
}
