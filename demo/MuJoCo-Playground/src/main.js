// MuJoCo Playground demo entry.
// Google DeepMind's MuJoCo physics compiled to WebAssembly (vendored,
// single-threaded) + Three.js rendering + mouse-grab interaction.
//
// Three scenes showcase what a research-grade contact solver feels like in
// the browser: a servo-held humanoid you can shove (with a toggleable
// balance reflex), a six-axis arm with live joint sliders, and a block
// tower to demolish.

import * as THREE from "three";
import loadMujoco from "mujoco";
import { SCENES } from "../sim/scenes.js";
import { BalanceAssist } from "../sim/assist.js";
import { CAP_SEGMENTS, CAP_TOTAL, capActions } from "../sim/timeline.js";
import { MujocoView, mujocoToThree } from "../view/renderer.js";
import { GrabController } from "../view/grab.js";
import { createScene } from "../view/scene.js";

const $ = (id) => document.getElementById(id);

// ?capture=1: deterministic video mode — the realtime loop is frozen and the
// capture script drives everything through window.__setTime(t)
const CAPTURE = new URLSearchParams(location.search).has("capture");

const state = {
  sceneId: "pushbot",
  paused: false,
  assistOn: true,
  mj: null,
  model: null,
  data: null,
  assist: null,
  sliders: [], // {actuator, range:[minDeg,maxDeg], input, label}
  capTime: 0, // capture mode: scene-local physics clock
  capSlab0: -1, // capture mode: tower bottom slab body id
};

let view, grab, shell;
let simAccum = 0;
const frame = { last: performance.now(), fpsAt: performance.now(), count: 0 };

// ---- scene lifecycle -------------------------------------------------------

function disposeSim() {
  if (grab) grab.clear();
  if (state.data) state.data.delete();
  if (state.model) state.model.delete();
  state.data = null;
  state.model = null;
  state.assist = null;
}

function loadScene(id) {
  const sc = SCENES.find((s) => s.id === id);
  if (!sc) return;
  state.sceneId = id;

  disposeSim();
  state.model = state.mj.from_xml_string(sc.xml);
  state.data = new state.mj.MjData(state.model);
  state.assist = new BalanceAssist(state.mj, state.model, state.data);
  view.setModel(state.model);

  // camera placement from the scene metadata (MuJoCo coords → Three.js)
  const pos = mujocoToThree(sc.camera.pos);
  const target = mujocoToThree(sc.camera.target);
  shell.camera.position.copy(pos);
  shell.controls.target.copy(target);
  shell.controls.update();

  buildControls(sc);
  $("hint").textContent = sc.hint;
  document.querySelectorAll("#scene-tabs button").forEach((b) => {
    b.classList.toggle("active", b.dataset.scene === id);
  });
  simAccum = 0;
  state.capTime = 0;
  state.capSlab0 =
    id === "tower"
      ? state.mj.mj_name2id(state.model, state.mj.mjtObj.mjOBJ_BODY.value, "slab_0")
      : -1;
}

// Per-scene side panel: assist toggle for the push bot, sliders for the arm.
function buildControls(sc) {
  const panel = $("scene-controls");
  panel.innerHTML = "";
  state.sliders = [];
  $("wrap-assist").hidden = sc.controls.type !== "assist";
  $("wrap-sliders").hidden = sc.controls.type !== "joints";
  if (sc.controls.type !== "joints") return;

  const OBJ_JOINT = state.mj.mjtObj.mjOBJ_JOINT.value;
  const OBJ_ACTUATOR = state.mj.mjtObj.mjOBJ_ACTUATOR.value;
  const names = ["j1", "j2", "j3", "j4", "j5", "j6"];
  const labels = ["J1 · base yaw", "J2 · shoulder", "J3 · elbow", "J4 · wrist pitch", "J5 · wrist yaw", "J6 · wrist roll"];
  for (let i = 0; i < names.length; i++) {
    const jid = state.mj.mj_name2id(state.model, OBJ_JOINT, names[i]);
    const aid = state.mj.mj_name2id(state.model, OBJ_ACTUATOR, `a${i + 1}`);
    const r0 = state.model.jnt_range[jid * 2];
    const r1 = state.model.jnt_range[jid * 2 + 1];
    const minDeg = (r0 * 180) / Math.PI;
    const maxDeg = (r1 * 180) / Math.PI;
    const value = (state.model.qpos0[state.model.jnt_qposadr[jid]] * 180) / Math.PI;

    const row = document.createElement("div");
    row.className = "slider-row";
    const label = document.createElement("span");
    label.className = "slider-label";
    label.textContent = labels[i];
    const input = document.createElement("input");
    input.type = "range";
    input.min = minDeg;
    input.max = maxDeg;
    input.step = 0.5;
    input.value = value;
    const readout = document.createElement("span");
    readout.className = "slider-value";
    readout.textContent = `${value.toFixed(0)}°`;
    input.addEventListener("input", () => {
      readout.textContent = `${Number(input.value).toFixed(0)}°`;
    });
    row.append(label, input, readout);
    panel.appendChild(row);
    state.sliders.push({ actuator: aid, input });
  }
}

function resetScene() {
  if (!state.model) return;
  state.mj.mj_resetData(state.model, state.data);
  state.assist.reset();
  if (grab) grab.clear();
  // re-apply the current slider targets on reset
  for (const s of state.sliders) {
    state.data.ctrl[s.actuator] = (Number(s.input.value) * Math.PI) / 180;
  }
  simAccum = 0;
}

// ---- simulation loop -------------------------------------------------------

function stepPhysics(dtFrame) {
  const { model, data } = state;
  if (!model) return;
  const dt = model.opt.timestep;
  simAccum = Math.min(simAccum + dtFrame, 0.1); // clamp catch-up after stalls
  while (simAccum >= dt) {
    // base commands
    if (state.sceneId === "arm") {
      for (const s of state.sliders) {
        data.ctrl[s.actuator] = (Number(s.input.value) * Math.PI) / 180;
      }
    } else {
      for (let j = 0; j < data.ctrl.length; j++) data.ctrl[j] = 0;
    }
    state.assist.apply(dt, state.sceneId === "pushbot" && state.assistOn);
    grab.apply();
    state.mj.mj_step(model, data);
    simAccum -= dt;
  }
}

// The loop is driven by setInterval rather than requestAnimationFrame on
// purpose: the demo is often viewed inside an iframe (site homepage) or a
// backgrounded webview where rAF is suspended outright, while timers merely
// drop to ~1 Hz — the simulation keeps advancing either way.
function animate(now) {
  const dt = Math.min((now - frame.last) / 1000, 0.25);
  frame.last = now;
  frame.count += 1;
  if (now - frame.fpsAt > 500) {
    const fps = Math.round((frame.count * 1000) / (now - frame.fpsAt));
    frame.count = 0;
    frame.fpsAt = now;
    const el = $("v-fps");
    if (el) el.textContent = `${fps} fps`;
  }

  if (!state.paused) stepPhysics(dt);
  view.sync(state.data);
  if (grab && grab.marker.visible) {
    const b = grab.body;
    const m = state.data.xmat;
    const bx = b * 9;
    const la = grab.localAnchor;
    grab.marker.position.set(
      state.data.xpos[b * 3] + m[bx + 0] * la.x + m[bx + 1] * la.y + m[bx + 2] * la.z,
      state.data.xpos[b * 3 + 1] + m[bx + 3] * la.x + m[bx + 4] * la.y + m[bx + 5] * la.z,
      state.data.xpos[b * 3 + 2] + m[bx + 6] * la.x + m[bx + 7] * la.y + m[bx + 8] * la.z
    );
  }
  shell.controls.update();
  shell.renderer.render(shell.scene, shell.camera);

  if (state.data) {
    $("v-time").textContent = `${state.data.time.toFixed(1)} s`;
    $("v-contacts").textContent = `${state.data.ncon}`;
  }
}

// ---- deterministic capture (?capture=1) ------------------------------------
// Scene selection, scripted forces and the camera orbit are pure functions
// of t, so a re-record is frame-for-frame reproducible. The physics itself
// is the same capActions() the headless test asserts.

function capCamera(tau) {
  const sc = SCENES.find((s) => s.id === state.sceneId);
  const target = mujocoToThree(sc.camera.target);
  const offset = mujocoToThree(sc.camera.pos).sub(target);
  // slow orbit: rotate the base view around the target (three.js Y-up)
  const theta = 0.22 * tau;
  const x = offset.x * Math.cos(theta) + offset.z * Math.sin(theta);
  const z = -offset.x * Math.sin(theta) + offset.z * Math.cos(theta);
  shell.camera.position.set(target.x + x, target.y + offset.y, target.z + z);
  shell.camera.lookAt(target);
}

function installCaptureHooks() {
  window.__setTime = (t) => {
    let seg = CAP_SEGMENTS[0];
    for (const s of CAP_SEGMENTS) if (t >= s.start) seg = s;
    if (state.sceneId !== seg.scene) loadScene(seg.scene);
    const tau = t - seg.start;

    const dt = state.model.opt.timestep;
    const ctx = {
      sceneId: state.sceneId,
      data: state.data,
      assist: state.assist,
      slab0: state.capSlab0,
    };
    while (state.capTime + dt <= tau + 1e-9) {
      capActions(ctx, state.capTime, dt);
      state.mj.mj_step(state.model, state.data);
      state.capTime += dt;
    }
    capCamera(tau);
    view.sync(state.data);
    shell.renderer.render(shell.scene, shell.camera);
    $("v-time").textContent = `${t.toFixed(1)} s`;
    $("v-contacts").textContent = `${state.data.ncon}`;
  };
  window.__duration = CAP_TOTAL;
}

// ---- boot ------------------------------------------------------------------

async function boot() {
  const container = $("app");
  shell = createScene(container);
  view = new MujocoView(shell.scene);
  grab = new GrabController(
    shell.camera,
    shell.renderer.domElement,
    view,
    () => state.model,
    () => state.data
  );
  const setOrbit = (on) => {
    shell.controls.enabled = on;
  };
  grab.onGrabStart = () => setOrbit(false);
  grab.onGrabEnd = () => setOrbit(true);

  $("loading").hidden = false;
  state.mj = await loadMujoco();
  loadScene("pushbot");
  $("loading").hidden = true;
  window.__ready = true; // deterministic-capture / e2e handshake
  if (CAPTURE) {
    // video mode: no realtime loop / UI wiring, the capture script drives
    installCaptureHooks();
    return;
  }
  // minimal introspection for e2e tests / debugging (no UI coupling)
  window.__sim = {
    model: () => state.model,
    data: () => state.data,
    torsoTiltDeg: () => {
      const qw = Math.abs(state.data.xquat[1 * 4]);
      return (2 * Math.acos(Math.min(1, qw)) * 180) / Math.PI;
    },
  };

  // UI wiring
  document.querySelectorAll("#scene-tabs button").forEach((b) => {
    b.addEventListener("click", () => loadScene(b.dataset.scene));
  });
  $("b-reset").addEventListener("click", resetScene);
  $("b-pause").addEventListener("click", () => {
    state.paused = !state.paused;
    $("b-pause").textContent = state.paused ? "Resume" : "Pause";
  });
  $("b-assist").addEventListener("click", () => {
    state.assistOn = !state.assistOn;
    $("b-assist").textContent = state.assistOn ? "ON" : "OFF";
    $("b-assist").classList.toggle("off", !state.assistOn);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "r" || e.key === "R") resetScene();
    if (e.key === " ") {
      e.preventDefault();
      $("b-pause").click();
    }
  });

  frame.last = performance.now();
  frame.fpsAt = frame.last;
  setInterval(() => animate(performance.now()), 16);
}

boot().catch((err) => {
  const el = $("boot-error");
  el.hidden = false;
  el.textContent = `Failed to start: ${err?.message || err}`;
});
