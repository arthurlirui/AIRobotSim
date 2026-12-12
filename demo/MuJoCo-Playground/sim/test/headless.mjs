// Headless verification for the MuJoCo Playground scenes.
//
// Runs the actual MuJoCo WASM physics (same vendored binary the browser
// demo uses) in Node and asserts the behaviours the UI relies on:
//
//   pushbot  — stands still unassisted; a 60 N shove topples it without the
//              balance assist and is recovered with the assist on; it even
//              survives a 120 N shove (barely) with the assist on.
//   arm      — position servos track commanded angles; blocks rest on the
//              workbench at the expected height.
//   tower    — the stack settles; yanking a bottom slab displaces it.
//   timeline — the deterministic ?capture=1 video script: the assisted
//              shove recovers then the unassisted one topples the robot,
//              the arm sweep scatters the block tower, the Jenga yank
//              extracts the bottom slab and collapses the stack.
//
// Run with:  node sim/test/headless.mjs

import loadMujoco from "../../vendor/mujoco/mujoco.js";
import { SCENES } from "../scenes.js";
import { BalanceAssist } from "../assist.js";
import { capActions } from "../timeline.js";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
}

const mj = await loadMujoco();

// -- helpers -----------------------------------------------------------------

function make(sceneId) {
  const sc = SCENES.find((s) => s.id === sceneId);
  const model = mj.from_xml_string(sc.xml);
  const data = new mj.MjData(model);
  return { model, data, scene: sc };
}

const BODY = () => mj.mjtObj.mjOBJ_BODY.value;

// torso tilt in degrees (quaternion of the root body)
function tilt(data) {
  const qw = Math.abs(data.xquat[1 * 4]);
  return (2 * Math.acos(Math.min(1, qw)) * 180) / Math.PI;
}

function stepSeconds(model, data, seconds) {
  const steps = Math.round(seconds / model.opt.timestep);
  for (let i = 0; i < steps; i++) mj.mj_step(model, data);
}

// -- pushbot -----------------------------------------------------------------

function pushRun({ pushN, assist, seconds = 4 }) {
  const { model, data } = make("pushbot");
  const a = new BalanceAssist(mj, model, data);
  const dt = model.opt.timestep;
  const steps = Math.round(seconds / dt);
  let maxTilt = 0;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < data.ctrl.length; j++) data.ctrl[j] = 0;
    a.apply(dt, assist);
    if (i * dt < 0.25) data.xfrc_applied[1 * 6] = pushN; // +x force on torso
    mj.mj_step(model, data);
    maxTilt = Math.max(maxTilt, tilt(data));
  }
  const out = { z: data.xpos[1 * 3 + 2], tilt: tilt(data), maxTilt };
  data.delete();
  model.delete();
  return out;
}

{
  const r = pushRun({ pushN: 0, assist: false, seconds: 3 });
  check(
    "pushbot: stands unassisted for 3 s",
    r.tilt < 10 && r.z > 0.8,
    `tilt=${r.tilt.toFixed(1)}deg z=${r.z.toFixed(2)}`
  );

  const off = pushRun({ pushN: 60, assist: false });
  check(
    "pushbot: 60 N shove topples it without assist",
    off.tilt > 55 || off.z < 0.4,
    `tilt=${off.tilt.toFixed(0)}deg z=${off.z.toFixed(2)}`
  );

  const on = pushRun({ pushN: 60, assist: true });
  check(
    "pushbot: 60 N shove recovered with assist",
    on.tilt < 15 && on.z > 0.75,
    `tilt=${on.tilt.toFixed(0)}deg z=${on.z.toFixed(2)} maxTilt=${on.maxTilt.toFixed(0)}`
  );

  const brutal = pushRun({ pushN: 120, assist: true });
  check(
    "pushbot: 120 N shove barely survived with assist",
    brutal.tilt < 55 && brutal.z > 0.6,
    `tilt=${brutal.tilt.toFixed(0)}deg z=${brutal.z.toFixed(2)} maxTilt=${brutal.maxTilt.toFixed(0)}`
  );
}

// -- arm ---------------------------------------------------------------------

{
  const { model, data } = make("arm");
  // ctrl for a position actuator is in the joint's angle units: RADIANS
  const targetsDeg = [40, -30, 60, -45, 80, -100];
  const targets = targetsDeg.map((d) => (d * Math.PI) / 180);
  for (let i = 0; i < targets.length; i++) data.ctrl[i] = targets[i];
  stepSeconds(model, data, 2.5);
  // arm joints sit after four free-floating bodies (28 qpos coords);
  // resolve the address of j1 to stay robust against model edits
  const OBJ_JOINT = mj.mjtObj.mjOBJ_JOINT.value;
  const j1 = mj.mj_name2id(model, OBJ_JOINT, "j1");
  const qadr = model.jnt_qposadr[j1];
  let worst = 0;
  for (let i = 0; i < targets.length; i++) {
    const err = Math.abs(data.qpos[qadr + i] - targets[i]);
    worst = Math.max(worst, err);
  }
  check(
    "arm: six servos track commanded angles",
    worst < 5,
    `worst error=${worst.toFixed(1)}deg`
  );
  data.delete();
  model.delete();
}

{
  const { model, data } = make("arm");
  stepSeconds(model, data, 2);
  const zBlock = data.xpos[mj.mj_name2id(model, BODY(), "block_a") * 3 + 2];
  // tabletop top face is at z = 0.04, block half-height 0.06 -> rest at 0.10
  check(
    "arm: blocks rest on the workbench",
    Math.abs(zBlock - 0.1) < 0.02,
    `block_a z=${zBlock.toFixed(3)}`
  );
  data.delete();
  model.delete();
}

// -- tower -------------------------------------------------------------------

{
  const { model, data } = make("tower");
  stepSeconds(model, data, 3);
  let maxSpeed = 0;
  for (let i = 0; i < model.nv; i++) {
    maxSpeed = Math.max(maxSpeed, Math.abs(data.qvel[i]));
  }
  const zTop = data.xpos[mj.mj_name2id(model, BODY(), "slab_9") * 3 + 2];
  check(
    "tower: stack settles undisturbed",
    maxSpeed < 0.02 && zTop > 1.0,
    `maxSpeed=${maxSpeed.toFixed(3)}m/s slab_9 z=${zTop.toFixed(2)}`
  );
  data.delete();
  model.delete();
}

{
  const { model, data } = make("tower");
  stepSeconds(model, data, 1);
  const slab0 = mj.mj_name2id(model, BODY(), "slab_0");
  const x0 = data.xpos[slab0 * 3];
  const dt = model.opt.timestep;
  for (let i = 0; i < Math.round(0.2 / dt); i++) {
    data.xfrc_applied[slab0 * 6] = 45; // overcome ~24 N of friction from the stack above
    mj.mj_step(model, data);
  }
  stepSeconds(model, data, 1);
  const dx = data.xpos[slab0 * 3] - x0;
  check(
    "tower: yanking the bottom slab displaces it",
    Math.abs(dx) > 0.1,
    `slab_0 moved ${dx.toFixed(2)}m`
  );
  data.delete();
  model.delete();
}

// -- capture timeline (drives the demo video) --------------------------------

// Replay one timeline segment: scripted capActions + mj_step up to `untilTau`.
function runTimelineSegment(sceneId, untilTau) {
  const { model, data } = make(sceneId);
  const assist = new BalanceAssist(mj, model, data);
  const slab0 = sceneId === "tower" ? mj.mj_name2id(model, BODY(), "slab_0") : -1;
  const ctx = { sceneId, data, assist, slab0 };
  const dt = model.opt.timestep;
  let tau = 0;
  while (tau + dt <= untilTau) {
    capActions(ctx, tau, dt);
    mj.mj_step(model, data);
    tau += dt;
  }
  return { model, data };
}

{
  // τ=6 shove with assist: recovered by τ=10; τ=12 shove unassisted: flat
  const { model, data } = runTimelineSegment("pushbot", 17);
  const mid = { tilt: 0 };
  check(
    "timeline: assisted shove recovered, unassisted shove topples",
    tilt(data) > 55 && data.xpos[1 * 3 + 2] < 0.6,
    `@17s tilt=${tilt(data).toFixed(0)}deg z=${data.xpos[1 * 3 + 2].toFixed(2)}`
  );
  data.delete();
  model.delete();
}

{
  // the J2/J3 reach + J1 sweep must actually strike the block tower
  const { model, data } = runTimelineSegment("arm", 10);
  let worst = 0;
  for (const name of ["block_a", "block_b", "block_c"]) {
    const id = mj.mj_name2id(model, BODY(), name);
    const moved = Math.hypot(data.xpos[id * 3] - 0.5, data.xpos[id * 3 + 1], data.xpos[id * 3 + 2] - 0.22);
    worst = Math.max(worst, moved);
  }
  check(
    "timeline: arm sweep scatters the block tower",
    worst > 0.15,
    `max block displacement=${worst.toFixed(2)}m`
  );
  data.delete();
  model.delete();
}

{
  // the Jenga yank extracts slab_0 and the unsupported stack collapses
  const { model, data } = runTimelineSegment("tower", 7);
  const slab0 = mj.mj_name2id(model, BODY(), "slab_0");
  const slab9 = mj.mj_name2id(model, BODY(), "slab_9");
  const extracted = data.xpos[slab0 * 3] > 0.4;
  const collapsed = data.xpos[slab9 * 3 + 2] < 0.6;
  check(
    "timeline: Jenga yank extracts the slab and collapses the tower",
    extracted && collapsed,
    `slab_0 x=${data.xpos[slab0 * 3].toFixed(2)} slab_9 z=${data.xpos[slab9 * 3 + 2].toFixed(2)}`
  );
  data.delete();
  model.delete();
}

// -- summary -----------------------------------------------------------------

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
