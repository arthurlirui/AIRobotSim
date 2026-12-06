// Binary morphology primitives over Uint8Array masks (0/1), pure JS — no DOM.
// All radius-based ops use a two-pass chamfer distance transform so a radius-r
// dilate/erode costs O(n) instead of O(n·r²).

// Two-pass chamfer distance transform.
// Output Float32Array: distance (in pixels) to the nearest zero pixel
// (for a 1-mask), or to the nearest one pixel when invert=true.
export function distanceTransform(mask, width, height, { invert = false } = {}) {
  const INF = 1e9;
  const dist = new Float32Array(width * height);
  const a = 1; // orthogonal step
  const b = Math.SQRT2; // diagonal step

  for (let i = 0; i < mask.length; i++) {
    const v = invert ? 1 - mask[i] : mask[i];
    dist[i] = v ? INF : 0;
  }

  const at = (x, y) => dist[y * width + x];

  // forward pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (at(x, y) === 0) continue;
      let d = at(x, y);
      if (x > 0) d = Math.min(d, at(x - 1, y) + a);
      if (y > 0) {
        d = Math.min(d, at(x, y - 1) + a);
        if (x > 0) d = Math.min(d, at(x - 1, y - 1) + b);
        if (x < width - 1) d = Math.min(d, at(x + 1, y - 1) + b);
      }
      dist[y * width + x] = d;
    }
  }
  // backward pass
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      if (at(x, y) === 0) continue;
      let d = at(x, y);
      if (x < width - 1) d = Math.min(d, at(x + 1, y) + a);
      if (y < height - 1) {
        d = Math.min(d, at(x, y + 1) + a);
        if (x < width - 1) d = Math.min(d, at(x + 1, y + 1) + b);
        if (x > 0) d = Math.min(d, at(x - 1, y + 1) + b);
      }
      dist[y * width + x] = d;
    }
  }
  return dist;
}

// dilate: pixel becomes 1 if it lies within `radius` of any mask pixel
// (distance-to-nearest-mask-pixel, i.e. the inverted transform).
export function dilate(mask, width, height, radius) {
  const dist = distanceTransform(mask, width, height, { invert: true });
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = dist[i] <= radius ? 1 : 0;
  return out;
}

// erode: mask pixel survives only if it is more than `radius` away from the
// background (distance-to-nearest-background transform).
export function erode(mask, width, height, radius) {
  const dist = distanceTransform(mask, width, height);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] && dist[i] > radius ? 1 : 0;
  return out;
}

export function open(mask, width, height, radius) {
  return dilate(erode(mask, width, height, radius), width, height, radius);
}

export function close(mask, width, height, radius) {
  return erode(dilate(mask, width, height, radius), width, height, radius);
}

// 4-connected connected components.
// Returns { count, labels: Int32Array (−1 = unlabeled), stats: [{area, minX, minY, maxX, maxY, cx, cy}] }
export function connectedComponents(mask, width, height) {
  const labels = new Int32Array(mask.length).fill(-1);
  const stats = [];
  const queue = new Int32Array(mask.length);

  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1 || labels[start] !== -1) continue;
    const id = stats.length;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = id;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sx = 0;
    let sy = 0;

    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p / width) | 0;
      area++;
      sx += x;
      sy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && mask[p - 1] === 1 && labels[p - 1] === -1) {
        labels[p - 1] = id;
        queue[tail++] = p - 1;
      }
      if (x < width - 1 && mask[p + 1] === 1 && labels[p + 1] === -1) {
        labels[p + 1] = id;
        queue[tail++] = p + 1;
      }
      if (y > 0 && mask[p - width] === 1 && labels[p - width] === -1) {
        labels[p - width] = id;
        queue[tail++] = p - width;
      }
      if (y < height - 1 && mask[p + width] === 1 && labels[p + width] === -1) {
        labels[p + width] = id;
        queue[tail++] = p + width;
      }
    }
    stats.push({ id, area, minX, minY, maxX, maxY, cx: sx / area, cy: sy / area });
  }
  return { count: stats.length, labels, stats };
}

// Keep only components whose id is in the allow set; drop the rest.
export function filterComponents(labels, allowIds) {
  const allow = new Set(allowIds);
  const out = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) out[i] = allow.has(labels[i]) ? 1 : 0;
  return out;
}
