// Minimal math helpers for the balance controller (no three.js dependency,
// so the same code runs headless in Node for verification).

export const V = {
  set: (x, y, z) => ({ x, y, z }),
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  addScaled: (a, b, s) => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s }),
  dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  cross: (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }),
  len: (a) => Math.hypot(a.x, a.y, a.z),
  len2: (a) => a.x * a.x + a.y * a.y + a.z * a.z,
  norm: (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  },
  copy: (a) => ({ x: a.x, y: a.y, z: a.z }),
};

export const Q = {
  identity: () => ({ x: 0, y: 0, z: 0, w: 1 }),
  // Quaternion multiply: a * b (apply b first, then a)
  mul: (a, b) => ({
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  }),
  conj: (a) => ({ x: -a.x, y: -a.y, z: -a.z, w: a.w }),
  norm: (a) => {
    const l = Math.hypot(a.x, a.y, a.z, a.w) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l, w: a.w / l };
  },
  // Rotate vector v by quaternion q: v' = v + 2w(u×v) + 2(u×(u×v))
  rotate: (q, v) => {
    const u = { x: q.x, y: q.y, z: q.z };
    const t = V.cross(u, v);
    return V.add(v, V.add(V.scale(t, 2 * q.w), V.scale(V.cross(u, t), 2)));
  },
  // Rotate vector by the inverse of q
  invRotate: (q, v) => Q.rotate(Q.conj(q), v),
  // Error rotation taking current -> target (shortest arc): qe = target * current^-1
  error: (target, current) => Q.norm(Q.mul(target, Q.conj(current))),
  // Quaternion -> (axis * angle) where |axis|=1; returns angle and axis
  toAxisAngle: (q) => {
    const n = Math.hypot(q.x, q.y, q.z);
    if (n < 1e-9) return { angle: 0, axis: { x: 1, y: 0, z: 0 } };
    const angle = 2 * Math.atan2(n, Math.abs(q.w));
    const s = q.w >= 0 ? 1 : -1; // keep angle <= pi
    return { angle, axis: { x: (q.x / n) * s, y: (q.y / n) * s, z: (q.z / n) * s } };
  },
  // Rotation of `angle` radians about world axis
  fromAxisAngle: (axis, angle) => {
    const h = angle / 2;
    const s = Math.sin(h);
    const a = V.norm(axis);
    return { x: a.x * s, y: a.y * s, z: a.z * s, w: Math.cos(h) };
  },
};

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
