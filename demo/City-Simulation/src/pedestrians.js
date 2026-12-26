import * as THREE from 'three';

/**
 * Articulated animated pedestrian crowd.
 *
 * Every person is assembled from 13 InstancedMesh part groups (torso, pelvis,
 * head, neck, hair cap, long hair, upper arms, forearms, hands, thighs, shins,
 * shoes and backpacks) so 30+ walking figures still cost only ~13 draw calls.
 * Limbs use two-segment hip/knee and shoulder/elbow chains with foot and arm
 * counter-swing, body lean and torso twist. Bodies are authored in metres
 * (≈1.7 m tall) and scaled by `1 / metersPerUnit` into scene units.
 */

const JACKETS = [
  '#e9deca', '#314b61', '#5b6548', '#806246', '#b9553f', '#d8d2c4', '#3e5c76', '#7a6a8a',
  '#b98d5c', '#4c7c78', '#c7a98b', '#2f4a5c', '#d9c15a', '#8a3444', '#7fa6b8', '#d28f6f',
  '#5d7a66', '#3d3f52', '#c9b6d8', '#e7a06c',
];
const PANTS = ['#2b333c', '#3a3f47', '#4b4238', '#2f3a4a', '#1f2933', '#3d5068', '#5a5344', '#4c4f52'];
const SKIN = ['#f1c9a5', '#e0ac82', '#c98f68', '#a87351', '#8b5e42', '#f6d5b4'];
const HAIR = ['#2a211b', '#3b2a1e', '#4a3928', '#1c1a19', '#5b4a3a', '#6e6a66', '#8a5a34', '#b8b2aa'];
const SHOES = ['#1f2226', '#3a3a3c', '#e6e2d8', '#5d4a3a', '#2d4a5e', '#8d8a82'];
const BAGS = ['#22262b', '#2c3e55', '#4d5a3b', '#7a3a33', '#a98b63', '#3b3b3f'];

const nextRand = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

function ellipsePoints(cx, cz, rx, rz, n = 56) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  return pts;
}

function rectPoints(cx, cz, hw, hd) {
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
  ];
}

function buildPolyline(points, closed) {
  const pts = closed ? points.concat([points[0]]) : points;
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    segs.push({ ax, az, bx, bz, len, start: total });
    total += len;
  }
  return { segs, total };
}

function samplePath(path, dist) {
  const d = ((dist % path.total) + path.total) % path.total;
  for (let i = 0; i < path.segs.length; i++) {
    const s = path.segs[i];
    if (d <= s.start + s.len || i === path.segs.length - 1) {
      const t = Math.min(1, Math.max(0, (d - s.start) / s.len));
      return {
        x: s.ax + (s.bx - s.ax) * t,
        z: s.az + (s.bz - s.az) * t,
        tx: (s.bx - s.ax) / s.len,
        tz: (s.bz - s.az) / s.len,
      };
    }
  }
  const last = path.segs[path.segs.length - 1];
  return { x: last.bx, z: last.bz, tx: 1, tz: 0 };
}

/* ------------------------------ geometries ------------------------------ */
function buildGeometries() {
  const geom = {
    torso: new THREE.CapsuleGeometry(0.15, 0.30, 4, 10).scale(1.16, 1, 0.82),
    pelvis: new THREE.CapsuleGeometry(0.125, 0.06, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.84),
    neck: new THREE.CylinderGeometry(0.048, 0.058, 0.11, 8),
    head: new THREE.SphereGeometry(0.112, 12, 10).scale(0.92, 1.08, 0.98),
    hair: new THREE.SphereGeometry(0.119, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.57).scale(0.95, 1.05, 1.02),
    hairLong: new THREE.CapsuleGeometry(0.07, 0.14, 3, 6).scale(1.15, 1, 0.6),
    upperArm: new THREE.CapsuleGeometry(0.058, 0.18, 3, 7).translate(0, -0.14, 0),
    forearm: new THREE.CapsuleGeometry(0.05, 0.16, 3, 7).translate(0, -0.12, 0),
    hand: new THREE.SphereGeometry(0.052, 8, 6).scale(0.88, 1.25, 0.8),
    thigh: new THREE.CapsuleGeometry(0.074, 0.26, 3, 8).translate(0, -0.2, 0),
    shin: new THREE.CapsuleGeometry(0.058, 0.31, 3, 8).translate(0, -0.215, 0),
    shoe: new THREE.BoxGeometry(0.095, 0.075, 0.25).translate(0, -0.045, 0.055),
    backpack: new THREE.BoxGeometry(0.27, 0.32, 0.14),
  };
  // rounded-ish shoulder caps on the torso top are already supplied by capsule
  return geom;
}

function buildMaterials() {
  const base = { roughness: 0.86, metalness: 0.02 };
  return {
    jacket: new THREE.MeshStandardMaterial({ ...base, roughness: 0.8 }),
    pants: new THREE.MeshStandardMaterial({ ...base, roughness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ ...base, roughness: 0.76 }),
    hair: new THREE.MeshStandardMaterial({ ...base, roughness: 0.92 }),
    shoe: new THREE.MeshStandardMaterial({ ...base, roughness: 0.72 }),
    bag: new THREE.MeshStandardMaterial({ ...base, roughness: 0.88 }),
  };
}

const HIP_Y = 0.92;
const THIGH_LEN = 0.4;
const SHIN_LEN = 0.43;
const SHOULDER_Y = 0.47; // relative to waist pivot (waist at 0.95 -> shoulder at 1.42)
const UPPER_ARM_LEN = 0.28;
const FOREARM_LEN = 0.255;

export class PedestrianCrowd {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'city-pedestrians';
    this.scene.add(this.group);
    this.people = [];
    this.meshes = [];
    this.count = 0;
    this.cancelled = false;
  }

  load({ paths = [], standing = [], groundY = 0, metersPerUnit = 1 }, seed = 1) {
    const hasWalkers = paths.some((p) => (p.count || 0) > 0);
    if (!hasWalkers && !standing.length) return 0;
    const rnd = nextRand(seed * 977 + 13);
    const unitScale = 1 / metersPerUnit;

    // ---- descriptors first, so subset instance counts are known up front ----
    const people = [];
    for (let pi = 0; pi < paths.length; pi++) {
      const spec = paths[pi];
      let pts;
      if (spec.kind === 'ellipse') pts = ellipsePoints(spec.cx, spec.cz, spec.rx, spec.rz);
      else if (spec.kind === 'rect') pts = rectPoints(spec.cx, spec.cz, spec.hw, spec.hd);
      else pts = spec.points;
      const poly = buildPolyline(pts, spec.closed !== false);
      if (!poly.total) continue;
      const count = spec.count || 0;
      for (let k = 0; k < count; k++) {
        const speedRange = spec.speed || [0.85, 1.35];
        const speedMs = speedRange[0] + rnd() * (speedRange[1] - speedRange[0]);
        const stride = 1.24 + rnd() * 0.36;
        people.push({
          path: poly,
          standing: null,
          offset: rnd() * poly.total,
          dir: rnd() < 0.5 ? 1 : -1,
          speed: speedMs * unitScale,
          stride: stride * unitScale,
          scale: (0.86 + rnd() * 0.16) * unitScale,
          groundY: spec.groundY !== undefined ? spec.groundY : groundY,
          phase: rnd() * Math.PI * 2,
          limb: 0.42 + rnd() * 0.14,
          lean: 0.045 + rnd() * 0.03,
          jacket: JACKETS[Math.floor(rnd() * JACKETS.length)],
          pants: PANTS[Math.floor(rnd() * PANTS.length)],
          skin: SKIN[Math.floor(rnd() * SKIN.length)],
          hair: HAIR[Math.floor(rnd() * HAIR.length)],
          shoes: SHOES[Math.floor(rnd() * SHOES.length)],
          bag: BAGS[Math.floor(rnd() * BAGS.length)],
          longHair: rnd() < 0.36,
          backpack: rnd() < 0.26,
          hairIndex: -1,
          bagIndex: -1,
        });
      }
    }
    for (const spec of standing) {
      people.push({
        path: null,
        standing: { x: spec.x, z: spec.z, yaw: spec.yaw || 0, sway: rnd() * Math.PI * 2 },
        offset: 0,
        dir: 1,
        speed: 0,
        stride: 1.4 * unitScale,
        scale: (0.88 + rnd() * 0.14) * unitScale,
        groundY: spec.groundY !== undefined ? spec.groundY : groundY,
        phase: rnd() * Math.PI * 2,
        limb: 0,
        lean: 0.02,
        jacket: JACKETS[Math.floor(rnd() * JACKETS.length)],
        pants: PANTS[Math.floor(rnd() * PANTS.length)],
        skin: SKIN[Math.floor(rnd() * SKIN.length)],
        hair: HAIR[Math.floor(rnd() * HAIR.length)],
        shoes: SHOES[Math.floor(rnd() * SHOES.length)],
        bag: BAGS[Math.floor(rnd() * BAGS.length)],
        longHair: rnd() < 0.36,
        backpack: rnd() < 0.3,
        hairIndex: -1,
        bagIndex: -1,
      });
    }

    const total = people.length;
    if (!total) return 0;
    let hairLongCount = 0;
    let bagCount = 0;
    for (const p of people) {
      if (p.longHair) p.hairIndex = hairLongCount++;
      if (p.backpack) p.bagIndex = bagCount++;
    }

    const geometries = buildGeometries();
    const materials = buildMaterials();
    const mk = (geometry, material, count, name) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = `peds-${name}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };
    const meshes = {
      torso: mk(geometries.torso, materials.jacket, total, 'torso'),
      pelvis: mk(geometries.pelvis, materials.pants, total, 'pelvis'),
      head: mk(geometries.head, materials.skin, total, 'head'),
      neck: mk(geometries.neck, materials.skin, total, 'neck'),
      hair: mk(geometries.hair, materials.hair, total, 'hair'),
      hairLong: mk(geometries.hairLong, materials.hair, hairLongCount, 'hair-long'),
      upperArm: mk(geometries.upperArm, materials.jacket, total * 2, 'upper-arm'),
      forearm: mk(geometries.forearm, materials.jacket, total * 2, 'forearm'),
      hand: mk(geometries.hand, materials.skin, total * 2, 'hand'),
      thigh: mk(geometries.thigh, materials.pants, total * 2, 'thigh'),
      shin: mk(geometries.shin, materials.pants, total * 2, 'shin'),
      shoe: mk(geometries.shoe, materials.shoe, total * 2, 'shoe'),
      backpack: mk(geometries.backpack, materials.bag, bagCount, 'backpack'),
    };
    this.meshes = Object.values(meshes);

    const color = new THREE.Color();
    people.forEach((p, i) => {
      const jacket = color.set(p.jacket);
      meshes.torso.setColorAt(i, jacket);
      meshes.upperArm.setColorAt(i * 2, jacket);
      meshes.upperArm.setColorAt(i * 2 + 1, jacket);
      meshes.forearm.setColorAt(i * 2, jacket);
      meshes.forearm.setColorAt(i * 2 + 1, jacket);
      const pants = color.set(p.pants);
      meshes.pelvis.setColorAt(i, pants);
      meshes.thigh.setColorAt(i * 2, pants);
      meshes.thigh.setColorAt(i * 2 + 1, pants);
      meshes.shin.setColorAt(i * 2, pants);
      meshes.shin.setColorAt(i * 2 + 1, pants);
      const skin = color.set(p.skin);
      meshes.head.setColorAt(i, skin);
      meshes.neck.setColorAt(i, skin);
      meshes.hand.setColorAt(i * 2, skin);
      meshes.hand.setColorAt(i * 2 + 1, skin);
      const hair = color.set(p.hair);
      meshes.hair.setColorAt(i, hair);
      if (p.hairIndex >= 0) meshes.hairLong.setColorAt(p.hairIndex, hair);
      const shoes = color.set(p.shoes);
      meshes.shoe.setColorAt(i * 2, shoes);
      meshes.shoe.setColorAt(i * 2 + 1, shoes);
      if (p.bagIndex >= 0) meshes.backpack.setColorAt(p.bagIndex, color.set(p.bag));
    });
    for (const mesh of this.meshes) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    this.people = people;
    this.meshByPart = meshes;
    this.count = total;
    this.update(0);
    return this.count;
  }

  update(elapsedSeconds) {
    const people = this.people;
    if (!people.length) return;
    const m = this.meshByPart;
    const root = new THREE.Matrix4();
    const waist = new THREE.Matrix4();
    const parent = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const rot = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const euler = new THREE.Euler();

    const place = (target, from, px, py, pz, rx = 0, ry = 0, rz = 0) => {
      euler.set(rx, ry, rz);
      rot.setFromEuler(euler);
      pos.set(px, py, pz);
      local.compose(pos, rot, scaleOne);
      target.multiplyMatrices(from, local);
    };

    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      let x;
      let z;
      let yaw;
      let walkPhase;
      let groundY = p.groundY;

      if (p.standing) {
        const s = p.standing;
        const sway = Math.sin(elapsedSeconds * 0.9 + s.sway);
        const sway2 = Math.sin(elapsedSeconds * 0.55 + s.sway * 1.7);
        x = s.x;
        z = s.z;
        yaw = s.yaw + sway * 0.09;
        walkPhase = 0;
        groundY += 0.002 * sway2;
      } else {
        const dist = p.offset + p.dir * p.speed * elapsedSeconds;
        const sample = samplePath(p.path, dist);
        x = sample.x;
        z = sample.z;
        yaw = Math.atan2(sample.tx, sample.tz);
        walkPhase = (dist / p.stride) * Math.PI * 2 + p.phase;
        groundY += Math.abs(Math.cos(walkPhase)) * 0.016 * p.scale;
      }
      const walking = !p.standing;
      const swing = Math.sin(walkPhase);
      const twist = walking ? -0.13 * swing : 0;
      const lean = walking ? p.lean : 0.02;

      // root
      pos.set(x, groundY, z);
      quat.setFromAxisAngle(Y_AXIS, yaw);
      scale.setScalar(p.scale);
      root.compose(pos, quat, scale);

      // waist pivot (torso twist + forward lean)
      place(waist, root, 0, 0.95, 0, lean * 0.55, twist, 0);

      // ---- torso / pelvis ----
      place(out, waist, 0, 0.24, 0);
      m.torso.setMatrixAt(i, out);
      place(out, root, 0, 0.93, 0, 0, -twist * 0.45, 0);
      m.pelvis.setMatrixAt(i, out);

      // ---- head chain (counter-rotates a little to keep gaze forward) ----
      const headBase = new THREE.Matrix4();
      place(headBase, waist, 0, 0.58, 0, -lean * 0.4, -twist * 0.55, 0);
      place(out, headBase, 0, 0.0, 0);
      m.neck.setMatrixAt(i, out);
      place(out, headBase, 0, 0.105, 0);
      m.head.setMatrixAt(i, out);
      place(out, headBase, 0, 0.118, -0.008);
      m.hair.setMatrixAt(i, out);
      if (p.hairIndex >= 0) {
        place(out, headBase, 0, 0.035, -0.092, 0.12, 0, 0);
        m.hairLong.setMatrixAt(p.hairIndex, out);
      }
      if (p.bagIndex >= 0) {
        place(out, waist, 0, 0.3, -0.2, -0.06, 0, 0);
        m.backpack.setMatrixAt(p.bagIndex, out);
      }

      // ---- arms (shoulder -> elbow -> hand) ----
      for (let side = 0; side < 2; side++) {
        const sgn = side === 0 ? -1 : 1;
        const armPhase = walkPhase + (side === 0 ? Math.PI : 0);
        const armFwd = walking ? p.limb * 0.95 * Math.sin(armPhase) : 0;
        const armSway = p.standing ? Math.sin(elapsedSeconds * 0.7 + p.standing.sway) * 0.02 : 0;
        place(parent, waist, sgn * 0.215, SHOULDER_Y, 0, -armFwd + armSway, 0, sgn * 0.085);

        place(out, parent, 0, 0, 0);
        m.upperArm.setMatrixAt(i * 2 + side, out);

        const elbow = 0.24 + (walking ? Math.max(0, armFwd / 0.42) * 0.55 : 0.12);
        place(parent, parent, 0, -UPPER_ARM_LEN, 0, -elbow, 0, 0);
        place(out, parent, 0, 0, 0);
        m.forearm.setMatrixAt(i * 2 + side, out);

        place(out, parent, 0, -FOREARM_LEN - 0.03, 0);
        m.hand.setMatrixAt(i * 2 + side, out);
      }

      // ---- legs (hip -> knee -> ankle/shoe) ----
      for (let side = 0; side < 2; side++) {
        const sgn = side === 0 ? -1 : 1;
        const legPhase = walkPhase + (side === 0 ? 0 : Math.PI);
        const hipFwd = walking ? p.limb * 1.15 * Math.sin(legPhase) : 0;
        // swing-phase knee flex: peaks while the leg passes under the body
        const knee = walking
          ? 0.08 + 0.78 * Math.max(0, Math.cos(legPhase)) + 0.16 * Math.max(0, -Math.sin(legPhase))
          : 0.04;
        place(parent, root, sgn * 0.095, HIP_Y, 0, -hipFwd, 0, sgn * -0.02);
        place(out, parent, 0, 0, 0);
        m.thigh.setMatrixAt(i * 2 + side, out);

        place(parent, parent, 0, -THIGH_LEN, 0, knee, 0, 0);
        place(out, parent, 0, 0, 0);
        m.shin.setMatrixAt(i * 2 + side, out);

        place(parent, parent, 0, -SHIN_LEN, 0, hipFwd * 0.92 - knee * 0.78, 0, 0);
        place(out, parent, 0, 0, 0);
        m.shoe.setMatrixAt(i * 2 + side, out);
      }
    }

    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  setVisible(visible) {
    this.group.visible = !!visible;
  }

  dispose() {
    this.cancelled = true;
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose?.();
    }
    this.meshes = [];
    this.people = [];
    this.group.clear();
  }
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const scaleOne = new THREE.Vector3(1, 1, 1);
