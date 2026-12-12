// Mouse grab interaction: raycast a geom, then drag it around with a
// clamped spring force written into mjData.xfrc_applied (force at the body
// CoM plus the matching torque), the same mechanism MuJoCo's native
// visualiser uses for its "reach into the simulation" perturbation.

import * as THREE from "three";
import { threeToMujoco } from "./renderer.js";

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane();
const _point = new THREE.Vector3();

export class GrabController {
  constructor(camera, dom, view, modelGetter, dataGetter) {
    this.camera = camera;
    this.dom = dom;
    this.view = view;
    this.model = modelGetter; // () => MjModel
    this.data = dataGetter; // () => MjData

    this.active = false;
    this.body = -1;
    this.localAnchor = new THREE.Vector3();
    this.target = new THREE.Vector3(); // MuJoCo-world coords
    this.stiffness = 90;
    this.maxForce = 130;
    this.onGrabStart = null;
    this.onGrabEnd = null;

    this.marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffcf3f, depthTest: false })
    );
    this.marker.visible = false;
    this.marker.renderOrder = 999;

    dom.addEventListener("pointerdown", (e) => this._down(e));
    dom.addEventListener("pointermove", (e) => this._move(e));
    dom.addEventListener("pointerup", () => this._up());
    dom.addEventListener("pointerleave", () => this._up());
  }

  _pick(e) {
    const rect = this.dom.getBoundingClientRect();
    _ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    _ray.setFromCamera(_ndc, this.camera);
    const hits = _ray.intersectObjects(this.view.meshes, false);
    const model = this.model();
    if (!model) return null;
    for (const hit of hits) {
      const body = hit.object.userData.bodyId;
      // only bodies with joints can react to a Cartesian force
      if (body > 0 && model.body_jntnum[body] > 0) return hit;
    }
    return null;
  }

  _down(e) {
    if (e.button !== 0 || this.active) return;
    const hit = this._pick(e);
    if (!hit) return;

    const model = this.model();
    const data = this.data();
    const body = hit.object.userData.bodyId;

    // grab point in MuJoCo world coords
    const p = threeToMujoco(hit.point);
    // express it in the body frame: local = Rᵀ (p - xpos)
    const m = data.xmat;
    const bx = body * 9;
    const r00 = m[bx + 0], r01 = m[bx + 1], r02 = m[bx + 2];
    const r10 = m[bx + 3], r11 = m[bx + 4], r12 = m[bx + 5];
    const r20 = m[bx + 6], r21 = m[bx + 7], r22 = m[bx + 8];
    const dx = p.x - data.xpos[body * 3];
    const dy = p.y - data.xpos[body * 3 + 1];
    const dz = p.z - data.xpos[body * 3 + 2];
    this.localAnchor.set(
      r00 * dx + r10 * dy + r20 * dz, // Rᵀ row 0 = column of R
      r01 * dx + r11 * dy + r21 * dz,
      r02 * dx + r12 * dy + r22 * dz
    );

    this.body = body;
    this.active = true;
    this.target.copy(p);
    this._grabDepth = hit.point.clone();

    // drag plane: through the grab point, facing the camera
    const n = new THREE.Vector3();
    this.camera.getWorldDirection(n);
    _plane.setFromNormalAndCoplanarPoint(n, hit.point);
    this.plane = _plane.clone();

    this.view.root.add(this.marker);
    this.marker.position.copy(hit.object.position)
      .add(this.localAnchor.clone().applyQuaternion(hit.object.quaternion));
    this.marker.visible = true;
    this.dom.style.cursor = "grabbing";
    if (this.onGrabStart) this.onGrabStart();
    e.preventDefault();
  }

  _move(e) {
    if (!this.active) return;
    const rect = this.dom.getBoundingClientRect();
    _ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    _ray.setFromCamera(_ndc, this.camera);
    if (_ray.ray.intersectPlane(this.plane, _point)) {
      const p = threeToMujoco(_point);
      this.target.copy(p);
    }
  }

  _up() {
    if (!this.active) return;
    this.active = false;
    this.body = -1;
    this.marker.visible = false;
    this.dom.style.cursor = "";
    if (this.onGrabEnd) this.onGrabEnd();
  }

  // Called once per physics step, before mj_step.
  apply() {
    const data = this.data();
    if (!this.active || this.body < 0) return;
    const b = this.body;
    const m = data.xmat;
    const bx = b * 9;
    // world anchor = xpos + R · localAnchor
    const la = this.localAnchor;
    const ax = data.xpos[b * 3] + m[bx + 0] * la.x + m[bx + 1] * la.y + m[bx + 2] * la.z;
    const ay = data.xpos[b * 3 + 1] + m[bx + 3] * la.x + m[bx + 4] * la.y + m[bx + 5] * la.z;
    const az = data.xpos[b * 3 + 2] + m[bx + 6] * la.x + m[bx + 7] * la.y + m[bx + 8] * la.z;

    // clamped spring toward the mouse target
    let fx = this.stiffness * (this.target.x - ax);
    let fy = this.stiffness * (this.target.y - ay);
    let fz = this.stiffness * (this.target.z - az);
    const mag = Math.hypot(fx, fy, fz);
    if (mag > this.maxForce) {
      const s = this.maxForce / mag;
      fx *= s; fy *= s; fz *= s;
    }
    // torque about the body CoM so the grab point follows the mouse
    const cx = data.xipos[b * 3], cy = data.xipos[b * 3 + 1], cz = data.xipos[b * 3 + 2];
    const tx = (ay - cy) * fz - (az - cz) * fy;
    const ty = (az - cz) * fx - (ax - cx) * fz;
    const tz = (ax - cx) * fy - (ay - cy) * fx;

    data.xfrc_applied[b * 6 + 0] = fx;
    data.xfrc_applied[b * 6 + 1] = fy;
    data.xfrc_applied[b * 6 + 2] = fz;
    data.xfrc_applied[b * 6 + 3] = tx;
    data.xfrc_applied[b * 6 + 4] = ty;
    data.xfrc_applied[b * 6 + 5] = tz;
  }

  // Clear forces when the grab ends or the scene resets.
  clear() {
    const data = this.data();
    if (!data || this.body < 0) return;
    for (let j = 0; j < 6; j++) data.xfrc_applied[this.body * 6 + j] = 0;
  }
}
