// Balance-assist reflex for the Push Bot scene.
//
// The joint servos alone hold a stiff pose but cannot recover from a shove:
// a ~60 N push topples the robot. This controller adds two proportional
// corrections based on where the whole-body centre of mass sits relative to
// the midpoint of the feet (the classic ankle + hip strategies):
//
//   ankle = +kA * leanX   — plantarflex both ankles to shift the CoM back
//   hip   = -kH * leanX   — swing the legs forward so the torso counters back
//
// Gains were tuned headless (sim/test/headless.mjs): with the assist ON the
// robot recovers from 120 N shoves, with it OFF a 60 N shove knocks it over.
// No derivative term on purpose — the finite-difference CoM velocity lags at
// 250 Hz and acts as negative damping, which destabilises the loop.

export class BalanceAssist {
  constructor(mj, model, data, options = {}) {
    this.mj = mj;
    this.model = model;
    this.data = data;
    // enum members are typed wrappers; pass their numeric `.value` through
    const OBJ_BODY = mj.mjtObj.mjOBJ_BODY.value;
    const OBJ_ACTUATOR = mj.mjtObj.mjOBJ_ACTUATOR.value;
    this.torso = mj.mj_name2id(model, OBJ_BODY, "torso");
    this.footL = mj.mj_name2id(model, OBJ_BODY, "foot_l");
    this.footR = mj.mj_name2id(model, OBJ_BODY, "foot_r");
    // actuator order in the MJCF: hip_y l/r, hip_x l/r, knee l/r, ankle l/r
    this.act = {
      hipY: mj.mj_name2id(model, OBJ_ACTUATOR, "a_hip_y_l"),
      ankle: mj.mj_name2id(model, OBJ_ACTUATOR, "a_ankle_l"),
    };
    this.ankleP = options.ankleP ?? 60; // deg of ankle command per metre of lean
    this.hipP = options.hipP ?? 25;
    this.maxAnkle = options.maxAnkle ?? 20;
    this.maxHip = options.maxHip ?? 14;
  }

  reset() {}

  // Called once per physics step, before mj_step. `dt` is the model timestep
  // (kept for API symmetry; the pure-P controller does not use it).
  apply(dt, enabled) {
    if (!enabled) return;
    const { data } = this;
    const comX = data.subtree_com[this.torso * 3];
    const feetX = (data.xpos[this.footL * 3] + data.xpos[this.footR * 3]) / 2;
    const leanX = comX - feetX;

    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const ankle = clamp(this.ankleP * leanX, this.maxAnkle);
    const hip = clamp(-this.hipP * leanX, this.maxHip);
    // actuator layout: [hip_y_l, hip_y_r, hip_x_l, hip_x_r, knee_l, knee_r, ankle_l, ankle_r]
    data.ctrl[this.act.hipY + 0] += hip; // a_hip_y_l
    data.ctrl[this.act.hipY + 1] += hip; // a_hip_y_r
    data.ctrl[this.act.ankle + 0] += ankle; // a_ankle_l
    data.ctrl[this.act.ankle + 1] += ankle; // a_ankle_r
  }
}
