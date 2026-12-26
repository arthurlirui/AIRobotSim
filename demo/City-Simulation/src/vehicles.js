import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Procedural city traffic.
 *
 * Vehicles are detailed low-poly cars assembled from ~6 instanced part groups:
 *   - sculpted body: extruded side profile with real wheel-arch cut-outs, roof,
 *     A/B/C pillars and door mirrors merged into one body-coloured shell
 *   - tinted glass volume (side windows, windscreen and rear screen)
 *   - four tyres + four alloy hubs (front pair steers into corners)
 *   - emissive headlights and tail lights (brighten in evening mode)
 *   - roof taxi signs for cab variants
 * Sedans, SUVs, vans and taxis share one geometry and differ by scale and paint.
 */

const PAINTS = ['#e8ebe9', '#b9c0c6', '#3a4046', '#171b1f', '#26374b', '#a8322c', '#2e5f86', '#4b6b5a', '#c7b389', '#d9d2c0', '#6b7280', '#1f3d4d', '#7e2f38', '#e4e0d5'];
const TAXI_PAINT = '#e8b62e';
const VAN_PAINT = ['#e9e9e4', '#cfd3d6', '#4a5055', '#8a99a6'];

const CAR_FORWARD_X = true; // geometry authored with +X as forward

function stripShape(ax, ay, bx, by, width) {
  const dx = bx - ax;
  const dy = by - ay;
  const L = Math.hypot(dx, dy) || 1;
  const nx = (-dy / L) * (width / 2);
  const ny = (dx / L) * (width / 2);
  const s = new THREE.Shape();
  s.moveTo(ax + nx, ay + ny);
  s.lineTo(bx + nx, by + ny);
  s.lineTo(bx - nx, by - ny);
  s.lineTo(ax - nx, ay - ny);
  s.closePath();
  return s;
}

function nonIndexed(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  return g;
}

function buildCarGeometry() {
  // ---------- body shell (length x, height y, width z) ----------
  const body = new THREE.Shape();
  body.moveTo(-2.16, 0.28);
  body.lineTo(-2.27, 0.43);
  body.lineTo(-2.25, 0.66);
  body.lineTo(-2.12, 0.8);
  body.lineTo(-1.86, 0.89);
  body.lineTo(-1.45, 0.94);
  body.lineTo(1.05, 0.92);
  body.lineTo(1.72, 0.86);
  body.lineTo(2.02, 0.8);
  body.lineTo(2.22, 0.68);
  body.lineTo(2.27, 0.52);
  body.lineTo(2.19, 0.37);
  body.lineTo(2.03, 0.28);
  body.lineTo(1.77, 0.3);
  body.absarc(1.35, 0.3, 0.42, 0, Math.PI, false);
  body.lineTo(-0.93, 0.3);
  body.absarc(-1.35, 0.3, 0.42, 0, Math.PI, false);
  body.lineTo(-2.16, 0.28);

  const shell = new THREE.ExtrudeGeometry(body, {
    depth: 1.7,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.05,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 10,
  });
  shell.translate(0, 0, -0.85);
  const parts = [nonIndexed(shell)];

  // roof panel
  const roof = new THREE.BoxGeometry(1.66, 0.075, 1.7);
  roof.translate(-0.3, 1.475, 0);
  parts.push(nonIndexed(roof));

  // A / B / C pillars on both sides (slightly proud of the glass volume)
  const pillarShapes = [
    stripShape(1.02, 0.92, 0.45, 1.45, 0.075), // A pillar
    stripShape(-0.22, 0.92, -0.22, 1.45, 0.06), // B pillar
    stripShape(-1.44, 0.94, -1.05, 1.45, 0.11), // C pillar
  ];
  for (const shape of pillarShapes) {
    for (const side of [-1, 1]) {
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.055, bevelEnabled: false, steps: 1 });
      geo.translate(0, 0, side * 0.87 - 0.0275 + side * 0.028);
      parts.push(nonIndexed(geo));
    }
  }

  // door mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.BoxGeometry(0.16, 0.09, 0.1);
    mirror.translate(0.9, 0.99, side * 0.97);
    parts.push(nonIndexed(mirror));
  }

  // subtle front & rear bumper lips / splitter
  const rearLip = new THREE.BoxGeometry(0.1, 0.1, 1.52);
  rearLip.translate(-2.18, 0.24, 0);
  parts.push(nonIndexed(rearLip));
  const frontLip = new THREE.BoxGeometry(0.12, 0.09, 1.5);
  frontLip.translate(2.12, 0.23, 0);
  parts.push(nonIndexed(frontLip));

  const bodyGeo = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();

  // ---------- glass volume ----------
  const glassProfile = new THREE.Shape();
  glassProfile.moveTo(-1.45, 0.95);
  glassProfile.lineTo(1.05, 0.93);
  glassProfile.lineTo(0.45, 1.45);
  glassProfile.lineTo(-1.05, 1.45);
  glassProfile.closePath();
  const glassGeo = new THREE.ExtrudeGeometry(glassProfile, { depth: 1.74, bevelEnabled: false, steps: 1 });
  glassGeo.translate(0, 0, -0.87);

  // ---------- wheels ----------
  const tyreGeo = new THREE.CylinderGeometry(0.335, 0.335, 0.21, 18, 1).rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.225, 12, 1).rotateX(Math.PI / 2);

  // ---------- lights ----------
  const headGeo = new THREE.BoxGeometry(0.16, 0.12, 0.13);
  const tailGeo = new THREE.BoxGeometry(0.07, 0.15, 0.25);
  const signGeo = new THREE.BoxGeometry(0.34, 0.14, 0.16);

  return { bodyGeo, glassGeo, tyreGeo, hubGeo, headGeo, tailGeo, signGeo };
}

class PathTrack {
  constructor(points, closed = true) {
    const pts = closed ? points.concat([points[0]]) : points;
    this.segs = [];
    this.total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      this.segs.push({ ax, az, bx, bz, len, start: this.total });
      this.total += len;
    }
  }

  sample(dist) {
    if (!this.total) return { x: 0, z: 0, tx: 1, tz: 0 };
    const d = ((dist % this.total) + this.total) % this.total;
    for (let i = 0; i < this.segs.length; i++) {
      const s = this.segs[i];
      if (d <= s.start + s.len || i === this.segs.length - 1) {
        const t = Math.min(1, Math.max(0, (d - s.start) / s.len));
        return {
          x: s.ax + (s.bx - s.ax) * t,
          z: s.az + (s.bz - s.az) * t,
          tx: (s.bx - s.ax) / s.len,
          tz: (s.bz - s.az) / s.len,
        };
      }
    }
    const last = this.segs[this.segs.length - 1];
    return { x: last.bx, z: last.bz, tx: 1, tz: 0 };
  }
}

const nextRand = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export class VehicleTraffic {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'city-vehicles';
    this.scene.add(this.group);
    this.vehicles = [];
    this.meshes = [];
    this.meshByPart = null;
    this.count = 0;
    this.night = false;
  }

  load({ paths = [], groundY = 0.02, metersPerUnit = 1, seed = 5 }, night = false) {
    if (!Array.isArray(paths) || !paths.length) return 0;
    this.night = night;
    const rnd = nextRand(seed * 811 + 37);
    const unitScale = 1 / metersPerUnit; // vehicles are authored in metres
    const tracks = [];
    const vehicles = [];

    for (const spec of paths) {
      if (!spec.points || spec.points.length < 3) continue;
      const track = new PathTrack(spec.points, spec.closed !== false);
      if (!track.total) continue;
      tracks.push(track);
      const count = spec.count || 0;
      const speedRange = spec.speed || [5, 9];
      for (let i = 0; i < count; i++) {
        const roll = rnd();
        let type = 'sedan';
        if (roll > 0.86) type = 'van';
        else if (roll > 0.72) type = 'suv';
        else if (roll > 0.56) type = 'taxi';
        let paint;
        if (type === 'taxi') paint = TAXI_PAINT;
        else if (type === 'van') paint = VAN_PAINT[Math.floor(rnd() * VAN_PAINT.length)];
        else paint = PAINTS[Math.floor(rnd() * PAINTS.length)];
        const scale = type === 'suv' ? new THREE.Vector3(1.06, 1.16, 1.07)
          : type === 'van' ? new THREE.Vector3(1.06, 1.3, 1.08)
            : new THREE.Vector3(1, 1, 1);
        const speedMs = speedRange[0] + rnd() * (speedRange[1] - speedRange[0]);
        vehicles.push({
          track,
          offset: (i / count + rnd() * 0.04) * track.total,
          dir: spec.dir === -1 ? -1 : 1,
          speed: speedMs * unitScale,
          y: (spec.y !== undefined ? spec.y : groundY) * unitScale,
          scale: scale.multiplyScalar(unitScale),
          color: paint,
          type,
          signIndex: -1,
          wheelRadius: 0.335 * unitScale,
        });
      }
    }
    if (!vehicles.length) return 0;

    let signCount = 0;
    for (const v of vehicles) if (v.type === 'taxi') v.signIndex = signCount++;
    for (const track of tracks) track.total = track.total; // keep tracks referenced

    const geos = buildCarGeometry();
    const materials = {
      paint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.42, envMapIntensity: 1.0 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x162730, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.78, envMapIntensity: 1.2, depthWrite: false }),
      tyre: new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.94, metalness: 0.02 }),
      hub: new THREE.MeshStandardMaterial({ color: 0xb8bec3, roughness: 0.3, metalness: 0.86, envMapIntensity: 1.0 }),
      head: new THREE.MeshStandardMaterial({ color: 0xfff6dc, roughness: 0.22, metalness: 0.05, emissive: 0xffe2a8, emissiveIntensity: night ? 3.8 : 0.55 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x7a0f0a, roughness: 0.3, metalness: 0.1, emissive: 0xff2a1a, emissiveIntensity: night ? 2.6 : 0.7 }),
      sign: new THREE.MeshStandardMaterial({ color: 0xffe9ab, roughness: 0.4, metalness: 0.05, emissive: 0xffd35c, emissiveIntensity: night ? 3.2 : 0.55 }),
    };
    this.materials = materials;

    const N = vehicles.length;
    const mk = (geometry, material, count, name) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = `vehicles-${name}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      return mesh;
    };
    const meshes = {
      body: mk(geos.bodyGeo, materials.paint, N, 'body'),
      glass: mk(geos.glassGeo, materials.glass, N, 'glass'),
      tyre: mk(geos.tyreGeo, materials.tyre, N * 4, 'tyre'),
      hub: mk(geos.hubGeo, materials.hub, N * 4, 'hub'),
      head: mk(geos.headGeo, materials.head, N * 2, 'headlights'),
      tail: mk(geos.tailGeo, materials.tail, N * 2, 'taillights'),
      sign: mk(geos.signGeo, materials.sign, signCount, 'taxi-signs'),
    };
    this.meshByPart = meshes;
    this.meshes = Object.values(meshes);
    // taxi-sign material is not needed when a scene has no cabs
    if (!signCount) {
      meshes.sign.visible = false;
      meshes.sign.material.visible = false;
    }

    const color = new THREE.Color();
    vehicles.forEach((v, i) => {
      meshes.body.setColorAt(i, color.set(v.color));
      if (v.signIndex >= 0) meshes.sign.setColorAt(v.signIndex, color.set('#fff0b8'));
    });
    for (const mesh of this.meshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.vehicles = vehicles;
    this.count = N;
    this.update(0);
    return N;
  }

  setNight(night) {
    this.night = !!night;
    if (!this.materials) return;
    this.materials.head.emissiveIntensity = night ? 3.8 : 0.55;
    this.materials.tail.emissiveIntensity = night ? 2.6 : 0.7;
    this.materials.sign.emissiveIntensity = night ? 3.2 : 0.55;
  }

  update(elapsedSeconds) {
    if (!this.vehicles.length || !this.meshByPart) return;
    const m = this.meshByPart;
    const root = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const localStep = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const rot = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const Y_AXIS = new THREE.Vector3(0, 1, 0);
    const Z_AXIS = new THREE.Vector3(0, 0, 1);
    const scaleOne = new THREE.Vector3(1, 1, 1);

    const place = (target, from, px, py, pz, rx = 0, ry = 0, rz = 0) => {
      euler.set(rx, ry, rz);
      rot.setFromEuler(euler);
      pos.set(px, py, pz);
      local.compose(pos, rot, scaleOne);
      target.multiplyMatrices(from, local);
    };

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const dist = v.offset + v.dir * v.speed * elapsedSeconds;
      const s = v.track.sample(dist);
      const yaw = Math.atan2(-s.tz, s.tx); // local +X follows the tangent
      const ahead = v.track.sample(dist + 0.7);
      const behind = v.track.sample(dist - 0.7);
      const yawAhead = Math.atan2(-ahead.tz, ahead.tx);
      const yawBehind = Math.atan2(-behind.tz, behind.tx);
      const steer = THREE.MathUtils.clamp(wrapAngle(yawAhead - yawBehind) * 0.55, -0.45, 0.45);

      pos.set(s.x, v.y + 0.012 * Math.sin(elapsedSeconds * 7 + i), s.z);
      quat.setFromAxisAngle(Y_AXIS, yaw);
      root.compose(pos, quat, v.scale);

      // body & glass
      out.copy(root);
      m.body.setMatrixAt(i, out);
      m.glass.setMatrixAt(i, out);

      // wheels: front pair steers, all spin
      const spin = -dist / v.wheelRadius;
      const wheelPositions = [
        [1.35, 0.335, 0.805, steer],
        [1.35, 0.335, -0.805, steer],
        [-1.35, 0.335, 0.805, 0],
        [-1.35, 0.335, -0.805, 0],
      ];
      for (let w = 0; w < 4; w++) {
        const [wx, wy, wz, st] = wheelPositions[w];
        if (st) {
          place(localStep, root, wx, wy, wz, 0, -st, 0);
          place(out, localStep, 0, 0, 0, 0, 0, spin);
        } else {
          place(out, root, wx, wy, wz, 0, 0, spin);
        }
        m.tyre.setMatrixAt(i * 4 + w, out);
        m.hub.setMatrixAt(i * 4 + w, out);
      }

      // lamps
      place(out, root, 2.2, 0.735, 0.58);
      m.head.setMatrixAt(i * 2, out);
      place(out, root, 2.2, 0.735, -0.58);
      m.head.setMatrixAt(i * 2 + 1, out);
      place(out, root, -2.22, 0.78, 0.56);
      m.tail.setMatrixAt(i * 2, out);
      place(out, root, -2.22, 0.78, -0.56);
      m.tail.setMatrixAt(i * 2 + 1, out);

      if (v.signIndex >= 0) {
        place(out, root, -0.28, 1.565, 0);
        m.sign.setMatrixAt(v.signIndex, out);
      }
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  setVisible(visible) {
    this.group.visible = !!visible;
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose?.();
    }
    this.meshes = [];
    this.vehicles = [];
    this.meshByPart = null;
    this.group.clear();
  }
}
