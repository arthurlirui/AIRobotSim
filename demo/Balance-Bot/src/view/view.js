// Robot visual meshes synced from Rapier bodies + balance debug markers.

import * as THREE from "three";

const BODY_COLOR = 0x1c2a3f;
const ACCENT_COLOR = 0x22d3ee;
const LIMB_COLOR = 0x243347;
const FOOT_COLOR = 0x2c1c1c;

/** Per-body visual spec: [kind, params, color, emissiveIntensity] */
const VISUAL = {
  pelvis: ["box", [0.24, 0.12, 0.15], BODY_COLOR],
  torso: ["box", [0.29, 0.41, 0.17], BODY_COLOR],
  head: ["ball", 0.1, ACCENT_COLOR, 0.35],
  upperArmL: ["capsule", [0.045, 0.08], LIMB_COLOR],
  upperArmR: ["capsule", [0.045, 0.08], LIMB_COLOR],
  forearmL: ["capsule", [0.04, 0.07], LIMB_COLOR],
  forearmR: ["capsule", [0.04, 0.07], LIMB_COLOR],
};

function buildPart(kind, params, color, emissive = 0) {
  let geo;
  if (kind === "box") geo = new THREE.BoxGeometry(...params);
  else if (kind === "ball") geo = new THREE.SphereGeometry(params, 20, 14);
  else geo = new THREE.CapsuleGeometry(params[0], params[1] * 2, 6, 12);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.35,
    emissive: color === ACCENT_COLOR ? ACCENT_COLOR : 0x000000,
    emissiveIntensity: emissive,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export class RobotView {
  constructor(scene, robot) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.meshes = {};
    for (const name of robot.segNames) {
      let spec = VISUAL[name];
      if (!spec) {
        if (name.startsWith("upperLeg")) spec = ["capsule", [0.06, 0.12], LIMB_COLOR];
        else if (name.startsWith("lowerLeg")) spec = ["capsule", [0.05, 0.12], LIMB_COLOR];
        else if (name.startsWith("foot"))
          spec = ["box", [0.115, 0.065, 0.27], FOOT_COLOR];
        else spec = ["box", [0.06, 0.06, 0.06], LIMB_COLOR];
      }
      const mesh = buildPart(spec[0], spec[1], spec[2], spec[3]);
      this.meshes[name] = mesh;
      this.group.add(mesh);
    }
  }

  sync(robot) {
    for (const name of robot.segNames) {
      const b = robot.bodies[name];
      const m = this.meshes[name];
      const p = b.translation();
      m.position.set(p.x, p.y, p.z);
      const q = b.rotation();
      m.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }

  dispose(scene) {
    scene.remove(this.group);
    for (const m of Object.values(this.meshes)) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

/** Balance debug markers: COM, DCM, support polygon, step target. */
export class DebugView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    const mkSphere = (color, r) =>
      new THREE.Mesh(
        new THREE.SphereGeometry(r, 12, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
      );
    this.com = mkSphere(0xfbbf24, 0.035);
    this.dcm = mkSphere(0xf472b6, 0.03);
    this.group.add(this.com, this.dcm);

    // support polygon line
    const polyGeo = new THREE.BufferGeometry();
    polyGeo.setAttribute(
      "position",
      // 最多 2 个矩形 × 4 条边 × 2 端点 × 3 分量 + 3 分量收尾 = 51；
      // 旧值 30 在双脚着地（常见站姿）时越界写入被静默丢弃，多边形画错
      new THREE.BufferAttribute(new Float32Array(2 * 4 * 2 * 3 + 3), 3)
    );
    this.poly = new THREE.LineSegments(
      polyGeo,
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.8 })
    );
    this.group.add(this.poly);

    this.stepTarget = mkSphere(0xa78bfa, 0.03);
    this.group.add(this.stepTarget);
  }

  sync(ctrl) {
    const d = ctrl.debug;
    if (d.com) this.com.position.set(d.com.x, d.com.y, d.com.z);
    if (d.dcm) this.dcm.position.set(d.dcm.x, d.dcm.y, d.dcm.z);
    this.stepTarget.visible = ctrl.mode === "step" && !!d.stepTarget;
    if (this.stepTarget.visible)
      this.stepTarget.position.set(d.stepTarget.x, d.stepTarget.y + 0.02, d.stepTarget.z);

    // support polygon (up to 2 rects), drawn at ground level
    const arr = this.poly.geometry.attributes.position.array;
    let i = 0;
    for (const rect of d.support) {
      for (let k = 0; k < 4; k++) {
        const a = rect[k];
        const b = rect[(k + 1) % 4];
        arr[i++] = a.x; arr[i++] = 0.015; arr[i++] = a.z;
        arr[i++] = b.x; arr[i++] = 0.015; arr[i++] = b.z;
      }
    }
    arr[i++] = 0; arr[i++] = 0.015; arr[i++] = 0; // tail zero
    this.poly.geometry.setDrawRange(0, i / 3);
    this.poly.geometry.attributes.position.needsUpdate = true;
  }

  set visible(v) {
    this.group.visible = v;
  }
  get visible() {
    return this.group.visible;
  }
}
