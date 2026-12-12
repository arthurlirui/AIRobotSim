// Deterministic capture timeline for the demo video (and its headless test).
//
// Everything here is a pure function of scene-local time τ: scripted forces,
// base ctrl commands and the camera orbit. `?capture=1` mode freezes the
// realtime loop and lets the capture script drive the simulation frame by
// frame through window.__setTime(t), so re-recording is reproducible.
//
// The same capActions() is exercised by sim/test/headless.mjs — the video
// shows exactly the physics that is asserted.

export const CAP_SEGMENTS = [
  { scene: "pushbot", start: 0 },
  { scene: "arm", start: 17 },
  { scene: "tower", start: 27 },
];
export const CAP_TOTAL = 34;

export const smoothstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export const ramp = (tau, t0, t1) => smoothstep((tau - t0) / (t1 - t0));
export const D2R = Math.PI / 180;

// Scripted actions for one physics step at scene-local time `tau`.
// Writes ctrl / xfrc_applied; the caller performs the mj_step.
// `ctx` = { sceneId, data, assist, slab0 } — slab0 is the tower's bottom
// slab body id (name2id result), looked up once at scene load.
export function capActions(ctx, tau, dt) {
  const { sceneId, data, assist, slab0 } = ctx;

  if (sceneId === "pushbot") {
    for (let j = 0; j < data.ctrl.length; j++) data.ctrl[j] = 0;
    // xfrc_applied persists across steps — clear it every step so each
    // scripted shove is a true impulse window, not a continuous force
    data.xfrc_applied[1 * 6] = 0;
    // assist ON for the first shove (the reflex saves it), OFF from τ=11 —
    // like a user toggling the switch — so the brutal shove is a clean fall
    assist.apply(dt, tau < 11);
    // gentle shove at τ=6 — ankle+hip reflex catches it
    if (tau >= 6 && tau < 6.25) data.xfrc_applied[1 * 6] = 60;
    // brutal shove at τ=12 — unassisted, the robot goes down flat
    if (tau >= 12 && tau < 12.25) data.xfrc_applied[1 * 6] = 150;
    return;
  }

  if (sceneId === "arm") {
    // reach out to the block tower (gripper lands at ≈x .53, z .13 with
    // J2=70° / J3=80°), then yaw-sweep the base straight through it
    data.ctrl[0] = (-75 + 150 * ramp(tau, 4.5, 8.0)) * D2R; // J1 sweep
    data.ctrl[1] = 70 * ramp(tau, 0.5, 3.5) * D2R; // J2 shoulder forward
    data.ctrl[2] = 80 * ramp(tau, 1.5, 4.5) * D2R; // J3 elbow out
    for (let j = 3; j < data.ctrl.length; j++) data.ctrl[j] = 0;
    return;
  }

  if (sceneId === "tower") {
    // clear stale forces so the pull is a windowed impulse
    if (slab0 >= 0) data.xfrc_applied[slab0 * 6] = 0;
    // the Jenga yank: 30 N (just past the ~24 N friction lock from the
    // stack above), sustained until the slab has slid 0.45 m — the pull
    // reads as deliberate, then the unsupported stack slams down
    if (tau >= 2 && slab0 >= 0 && data.xpos[slab0 * 3] < 0.45) {
      data.xfrc_applied[slab0 * 6] = 30;
    }
  }
}
