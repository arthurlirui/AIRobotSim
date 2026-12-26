// Procedural dual UR-style arms whose closed 2F-85 grippers follow the planner's
// pusher positions. Not the calibrated mesh cell: simplified links with analytic
// IK (pan + 2-link planar + vertical gripper), positioned from the same closed-hand
// footprint the planner uses.

import * as THREE from 'three';
import { LAYOUT } from '../data/letters.js';

const UP = new THREE.Vector3(0, 1, 0);

function mat(color, rough = 0.45, metal = 0.55) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

const LINK_MAT = mat(0x23272f, 0.42, 0.62);
const LINK_DARK = mat(0x14171c, 0.52, 0.5);
const CAP_BLUE = mat(0x4a9be8, 0.34, 0.42);
const BAND_WHITE = mat(0xd7dde4, 0.45, 0.35);
const PAD_GREY = mat(0x8c949e, 0.55, 0.55);
const GRIP_BLACK = mat(0x14161a, 0.5, 0.45);
const STEEL = mat(0x9aa3ad, 0.35, 0.85);

function tubeBetween(a, b, radius, material, group) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 18, 1);
  const mesh = new THREE.Mesh(geo, material);
  mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, Math.max(1e-4, a.distanceTo(b)), 1);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function placeTube(mesh, a, b) {
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  mesh.scale.set(1, Math.max(1e-4, a.distanceTo(b)), 1);
}

const L1 = 0.34;
const L2 = 0.34;
const SHOULDER_H = 0.39;   // shoulder pivot height above the table
const WRIST_UP = 0.115;    // wrist joint above the gripper tip (hand points straight down)
const BASE_TOP = 0.25;     // pedestal height to the base joint

export class ArmRig {
  constructor(scene, armName, accentHex) {
    this.name = armName;
    const info = LAYOUT.arms[armName];
    this.base = info.base;          // [x, y] surface frame
    this.home = info.home;          // [x, y, z]
    const bx = this.base[0], bz = -this.base[1];
    this.shoulder = new THREE.Vector3(bx, SHOULDER_H, bz);

    this.group = new THREE.Group();
    scene.add(this.group);

    // slim pedestal: base plate, dark aluminium column, neck up to the shoulder
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.016, 0.115), LINK_DARK);
    plate.position.set(bx, 0.008, bz);
    plate.castShadow = plate.receiveShadow = true;
    this.group.add(plate);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.052, BASE_TOP, 0.058), LINK_MAT);
    col.position.set(bx, BASE_TOP / 2 + 0.016, bz);
    col.castShadow = col.receiveShadow = true;
    this.group.add(col);
    tubeBetween(
      new THREE.Vector3(bx, BASE_TOP + 0.016, bz),
      new THREE.Vector3(bx, SHOULDER_H - 0.045, bz),
      0.038, LINK_MAT, this.group
    );

    // dynamic link tubes
    this.upper = tubeBetween(this.shoulder, this.shoulder, 0.030, LINK_MAT, this.group);
    this.fore = tubeBetween(this.shoulder, this.shoulder, 0.026, LINK_MAT, this.group);
    this.upperBand = tubeBetween(this.shoulder, this.shoulder, 0.0318, BAND_WHITE, this.group);
    this.wristLink = tubeBetween(this.shoulder, this.shoulder, 0.022, LINK_MAT, this.group);

    // joint caps (blue)
    const capMat = CAP_BLUE.clone();
    capMat.color.setHex(accentHex || 0x4a9be8);
    const capGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.066, 24, 1);
    this.shoulderCap = new THREE.Mesh(capGeo, capMat);
    this.shoulderCap.castShadow = true;
    this.group.add(this.shoulderCap);
    this.elbowCap = new THREE.Mesh(capGeo.clone(), capMat);
    this.elbowCap.scale.set(0.92, 0.9, 0.92);
    this.elbowCap.castShadow = true;
    this.group.add(this.elbowCap);
    const wristGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.056, 20, 1);
    this.wristCap = new THREE.Mesh(wristGeo, capMat);
    this.wristCap.castShadow = true;
    this.group.add(this.wristCap);

    // closed 2F-85 gripper, vertical: palm, collar, two grey finger pads (22 mm across)
    this.grip = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.062, 0.06), GRIP_BLACK);
    palm.position.set(0, 0.042, 0);
    palm.castShadow = true;
    this.grip.add(palm);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.026, 20), STEEL);
    collar.position.set(0, 0.082, 0);
    this.grip.add(collar);
    for (const s of [-1, 1]) {
      const finger = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.021), PAD_GREY);
      finger.position.set(s * 0.0195, -0.024, 0);
      finger.castShadow = true;
      this.grip.add(finger);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.018, 0.023), GRIP_BLACK);
      knuckle.position.set(s * 0.018, 0.013, 0);
      this.grip.add(knuckle);
    }
    this.group.add(this.grip);

    this.tip = new THREE.Vector3(this.home[0], 0.11, -this.home[1]);
    this.update(this.home[0], this.home[1], 0.11, 0);
  }

  // tipHeight: height of the closed-hand tip above the table (push ~0.024, hover ~0.115)
  update(simX, simY, tipHeight, dt = 0.05) {
    const target = new THREE.Vector3(simX, tipHeight, -simY);
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 28);
      this.tip.lerp(target, k);
    } else {
      this.tip.copy(target);
    }
    const tip = this.tip;
    const wrist = tip.clone().add(new THREE.Vector3(0, WRIST_UP, 0));
    const S = this.shoulder;
    let d = S.distanceTo(wrist);
    const dMin = Math.abs(L1 - L2) + 0.02;
    const dMax = L1 + L2 - 0.012;
    const dc = Math.min(Math.max(d, dMin), dMax);
    const W = wrist.clone();
    if (d > 1e-6 && Math.abs(dc - d) > 1e-9) {
      W.copy(S).addScaledVector(wrist.clone().sub(S).normalize(), dc);
      d = dc;
    }
    // 3D two-link IK: the elbow rides on the circle around S-W, placed by a pole
    // vector out to the arm's own side and up (UR-style elbow-out posture).
    const u = W.clone().sub(S).normalize();
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const rc = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const M = S.clone().addScaledVector(u, a);
    const outZ = this.name === 'left' ? -1 : 1; // outward = away from the row centre line
    const pole = new THREE.Vector3(0.1, 0.95, outZ).normalize();
    const perp = pole.clone().addScaledVector(u, -pole.dot(u));
    if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0).addScaledVector(u, -u.y);
    perp.normalize();
    const E = M.addScaledVector(perp, rc);

    placeTube(this.upper, S, E);
    this.upperBand.position.copy(S).lerp(E, 0.72);
    this.upperBand.quaternion.copy(this.upper.quaternion);
    this.upperBand.scale.set(1, 0.045, 1);
    placeTube(this.fore, E, W);

    const gripTop = tip.clone().add(new THREE.Vector3(0, 0.09, 0));
    placeTube(this.wristLink, W, gripTop);

    // joint caps ride on the normal of the arm's bend plane
    const bendNormal = E.clone().sub(S).cross(W.clone().sub(E));
    if (bendNormal.lengthSq() < 1e-8) bendNormal.set(0, 0, 1);
    bendNormal.normalize();
    this.shoulderCap.position.copy(S);
    this.shoulderCap.quaternion.setFromUnitVectors(UP, bendNormal);
    this.elbowCap.position.copy(E);
    this.elbowCap.quaternion.copy(this.shoulderCap.quaternion);
    const wristAxis = bendNormal.clone().cross(new THREE.Vector3(0, 1, 0));
    if (wristAxis.lengthSq() < 1e-6) wristAxis.set(1, 0, 0);
    wristAxis.normalize();
    this.wristCap.position.copy(W);
    this.wristCap.quaternion.setFromUnitVectors(UP, wristAxis);

    // gripper follows the tip (fingers point straight down)
    this.grip.position.copy(tip);
    const pan = Math.atan2(-(wrist.z - S.z), wrist.x - S.x);
    this.grip.rotation.y = pan;
  }
}
