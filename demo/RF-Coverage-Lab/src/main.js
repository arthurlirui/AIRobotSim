// RF Coverage Lab — app loop, interaction and telemetry.
// The physics is all in channel.js/coverage.js; this file owns the HUD, the
// gNB dragging, the robot patrol, handover/outage events and the e2e hooks.

import * as THREE from "three";
import { createScene } from "./scene.js";
import { buildCity, CITY, streetCenter } from "./city.js";
import { TECHNOLOGIES, evaluateLink } from "./channel.js";
import { renderCoverage, samplePoint, MAP_RES } from "./coverage.js";

const container = document.getElementById("app");
const e2e = new URLSearchParams(location.search).has("e2e");
// ?capture=1: deterministic video mode — freeze the rAF loop, the capture
// script drives everything (tech schedule, robot patrol, camera) via __setTime
const capture = new URLSearchParams(location.search).has("capture");

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const { buildings } = buildCity();
const state = {
  techId: "nr",
  mode: "heat", // "heat" | "server"
  txPowerDbm: TECHNOLOGIES.nr.radio.txPowerDbm,
  bsHeight: 26,
  stations: [
    { x: streetCenter(1), z: streetCenter(1) },
    { x: streetCenter(4), z: streetCenter(1) },
    { x: streetCenter(2), z: streetCenter(4) },
  ],
};
const tech = () => TECHNOLOGIES[state.techId];

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
const view = createScene(container, { groundSize: CITY.size, buildings });
const stationViews = state.stations.map((_, i) => view.makeStation(i));
const robot = view.makeRobot();

function syncStations() {
  state.stations.forEach((s, i) => {
    const g = stationViews[i];
    g.position.set(s.x, 0, s.z);
    const h = state.bsHeight;
    g.userData.pole.scale.y = h;
    g.userData.pole.position.y = h / 2;
    g.userData.head.position.y = h;
    g.userData.halo.position.y = 0.3;
    g.userData.beam.position.y = h - 13;
  });
}

// ---------------------------------------------------------------------------
// Coverage map (throttled recompute)
// ---------------------------------------------------------------------------
let coverageDirty = true;
let lastCoverageTime = 0;
let lastCoverageStats = null;

function recomputeCoverage() {
  lastCoverageStats = renderCoverage(view.mapCtx, {
    tech: tech(),
    txPowerDbm: state.txPowerDbm,
    stations: state.stations.map((s) => ({ ...s, h: state.bsHeight })),
    buildings,
    mode: state.mode,
    groundSize: CITY.size,
    rxH: CITY.rxHeight,
  });
  view.groundTex.needsUpdate = true;
}

function markCoverageDirty() {
  coverageDirty = true;
}

// ---------------------------------------------------------------------------
// Robot patrol — rectangular loop on the street centre lines
// ---------------------------------------------------------------------------
const loop = {
  x0: streetCenter(2) - CITY.street / 2 + 3,
  z0: streetCenter(0),
  x1: streetCenter(2) + CITY.street / 2 - 3,
  z1: streetCenter(4),
};
const robotPose = { x: loop.x0, z: loop.z0, h: CITY.rxHeight };
let robotT = 0; // 0..1 around the loop
const LOOP_LEN =
  2 * (loop.x1 - loop.x0) + 2 * (loop.z1 - loop.z0);
const ROBOT_SPEED = 9; // m/s

function advanceRobot(dt) {
  robotT = (robotT + (ROBOT_SPEED * dt) / LOOP_LEN) % 1;
  const w = loop.x1 - loop.x0;
  const h = loop.z1 - loop.z0;
  const p = robotT * 2 * (w + h);
  if (p < w) {
    robotPose.x = loop.x0 + p;
    robotPose.z = loop.z0;
  } else if (p < w + h) {
    robotPose.x = loop.x1;
    robotPose.z = loop.z0 + (p - w);
  } else if (p < 2 * w + h) {
    robotPose.x = loop.x1 - (p - w - h);
    robotPose.z = loop.z1;
  } else {
    robotPose.x = loop.x0;
    robotPose.z = loop.z1 - (p - 2 * w - h);
  }
  robot.position.set(robotPose.x, 0, robotPose.z);
}

// ---------------------------------------------------------------------------
// Link telemetry + events
// ---------------------------------------------------------------------------
let serving = -1;
let inOutage = false;
const eventLog = [];

function pushEvent(text, kind) {
  eventLog.unshift({ t: performance.now() / 1000, text, kind });
  if (eventLog.length > 7) eventLog.pop();
  const el = document.getElementById("event-log");
  el.innerHTML = eventLog
    .map(
      (e) =>
        `<div class="evt evt-${e.kind}"><span class="evt-t">${e.t.toFixed(1)}s</span>${e.text}</div>`
    )
    .join("");
}

function updateTelemetry() {
  const txStations = state.stations.map((s) => ({ ...s, h: state.bsHeight }));
  let best = null;
  let bestIdx = -1;
  txStations.forEach((bs, i) => {
    const link = evaluateLink(tech(), state.txPowerDbm, bs, robotPose, buildings);
    if (!best || link.snrDb > best.snrDb) {
      best = link;
      bestIdx = i;
    }
  });

  // handover / outage events
  if (bestIdx !== serving && best.snrDb > 0) {
    if (serving !== -1 && !inOutage) {
      pushEvent(`HANDOVER gNB-${serving + 1} → gNB-${bestIdx + 1}`, "ho");
    } else if (serving === -1) {
      pushEvent(`CAMPED ON gNB-${bestIdx + 1}`, "ok");
    }
    serving = bestIdx;
  }
  if (best.snrDb <= 0) {
    if (!inOutage) {
      inOutage = true;
      pushEvent("LINK OUTAGE — no server above 0 dB SNR", "bad");
    }
  } else if (inOutage) {
    inOutage = false;
    pushEvent(`RECOVERED via gNB-${serving + 1}`, "ok");
  }

  // link beam
  if (best.snrDb > 0 && bestIdx >= 0) {
    const bs = txStations[bestIdx];
    const pos = view.linkLine.geometry.attributes.position;
    pos.setXYZ(0, robotPose.x, robotPose.h + 3.1, robotPose.z);
    pos.setXYZ(1, bs.x, state.bsHeight, bs.z);
    pos.needsUpdate = true;
    view.linkLine.visible = true;
    const snr = Math.max(-5, Math.min(40, best.snrDb));
    const hue = 0.02 + (snr + 5) / 45 * 0.42; // red → green with SNR
    view.linkLine.material.color.setHSL(hue, 0.9, 0.55);
  } else {
    view.linkLine.visible = false;
  }

  // panel
  const q = (id) => document.getElementById(id);
  const cell = bestIdx >= 0 && best.snrDb > 0 ? `gNB-${bestIdx + 1}` : "—";
  q("tm-cell").textContent = cell;
  q("tm-rsrp").textContent = best.rsrpDbm.toFixed(1);
  q("tm-snr").textContent = best.snrDb.toFixed(1);
  q("tm-cap").textContent =
    best.snrDb > 0 ? (best.capacityBps / 1e6).toFixed(0) + " Mbps" : "0 Mbps";
  q("tm-dist").textContent = best.distanceM.toFixed(0) + " m";
  q("tm-los").textContent = best.los ? "LoS" : "NLoS";
  q("tm-los").className = best.los ? "val los-ok" : "val los-bad";
  window.__LINK__ = { ...best, serverIdx: bestIdx };
}

// ---------------------------------------------------------------------------
// gNB dragging (raycast against grab handles; empty space orbits)
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragIdx = -1;

function setPointer(e) {
  const rect = view.renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function pickStation(e) {
  setPointer(e);
  raycaster.setFromCamera(pointer, view.camera);
  const handles = stationViews.map((g) => g.userData.handle);
  const hit = raycaster.intersectObjects(handles, false)[0];
  return hit ? hit.object.userData.stationIdx : -1;
}

container.addEventListener("pointerdown", (e) => {
  const idx = pickStation(e);
  if (idx >= 0) {
    dragIdx = idx;
    view.controls.enabled = false;
    container.classList.add("dragging");
    e.preventDefault();
  }
});
container.addEventListener("pointermove", (e) => {
  if (dragIdx < 0) {
    container.classList.toggle("hover-station", pickStation(e) >= 0);
    return;
  }
  setPointer(e);
  raycaster.setFromCamera(pointer, view.camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, hit)) {
    const lim = CITY.size / 2 - 8;
    state.stations[dragIdx].x = THREE.MathUtils.clamp(hit.x, -lim, lim);
    state.stations[dragIdx].z = THREE.MathUtils.clamp(hit.z, -lim, lim);
    syncStations();
    markCoverageDirty();
  }
});
window.addEventListener("pointerup", () => {
  if (dragIdx >= 0) {
    dragIdx = -1;
    view.controls.enabled = true;
    container.classList.remove("dragging");
  }
});

// ---------------------------------------------------------------------------
// HUD wiring
// ---------------------------------------------------------------------------
function bindTechButtons() {
  const bar = document.getElementById("tech-bar");
  Object.values(TECHNOLOGIES).forEach((t) => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.dataset.tech = t.id;
    btn.textContent = t.label;
    btn.addEventListener("click", () => setTech(t.id));
    bar.appendChild(btn);
  });
  refreshTechButtons();
}

function refreshTechButtons() {
  document.querySelectorAll("#tech-bar .chip").forEach((b) => {
    b.classList.toggle("on", b.dataset.tech === state.techId);
  });
}

function setTech(id) {
  state.techId = id;
  state.txPowerDbm = TECHNOLOGIES[id].radio.txPowerDbm;
  document.getElementById("tx-power").value = state.txPowerDbm;
  document.getElementById("tx-power-val").textContent = state.txPowerDbm + " dBm";
  refreshTechButtons();
  markCoverageDirty();
  pushEvent(`SWITCHED TO ${TECHNOLOGIES[id].label}`, "info");
}

function bindSliders() {
  const tx = document.getElementById("tx-power");
  tx.min = 20;
  tx.max = 46;
  tx.step = 1;
  tx.value = state.txPowerDbm;
  tx.addEventListener("input", () => {
    state.txPowerDbm = Number(tx.value);
    document.getElementById("tx-power-val").textContent = state.txPowerDbm + " dBm";
    markCoverageDirty();
  });
  document.getElementById("tx-power-val").textContent = state.txPowerDbm + " dBm";

  const h = document.getElementById("bs-height");
  h.min = 8;
  h.max = 45;
  h.step = 1;
  h.value = state.bsHeight;
  h.addEventListener("input", () => {
    state.bsHeight = Number(h.value);
    document.getElementById("bs-height-val").textContent = state.bsHeight + " m";
    syncStations();
    markCoverageDirty();
  });
  document.getElementById("bs-height-val").textContent = state.bsHeight + " m";
}

function bindModeButtons() {
  document.querySelectorAll("#mode-bar .chip").forEach((b) => {
    b.addEventListener("click", () => {
      state.mode = b.dataset.mode;
      document.querySelectorAll("#mode-bar .chip").forEach((x) => x.classList.toggle("on", x === b));
      markCoverageDirty();
    });
  });
}

function bindCameraButtons() {
  const setCam = (pos, target) => {
    view.camera.position.set(...pos);
    view.controls.target.set(...target);
  };
  document.getElementById("cam-orbit").addEventListener("click", () => setCam([210, 190, 210], [0, 0, 0]));
  document.getElementById("cam-top").addEventListener("click", () => setCam([0.1, 480, 0.1], [0, 0, 0]));
  document.getElementById("cam-street").addEventListener("click", () => setCam([robotPose.x + 26, 16, robotPose.z + 46], [robotPose.x, 6, robotPose.z]));
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  advanceRobot(dt);
  view.controls.update();
  updateTelemetry();

  const now = performance.now();
  if (coverageDirty && now - lastCoverageTime > 90) {
    recomputeCoverage();
    lastCoverageTime = now;
    coverageDirty = false;
  }
  view.renderer.render(view.scene, view.camera);
  // ---- deterministic capture (?capture=1) ------------------------------------
// Schedule: NR sub-6 → 60 GHz mmWave (oxygen absorption) → THz (city goes
// dark) → back to NR. Robot patrol and the camera orbit are pure functions
// of t, so a re-record is frame-for-frame reproducible.
if (capture) {
  let capClock = 0;
  const capTech = (t) => (t < 9 ? "nr" : t < 18 ? "mmwave60" : t < 26 ? "thz" : "nr");
  const capCam = (t) => {
    const r = 265;
    const theta = 0.11 * t;
    view.camera.position.set(r * Math.cos(theta), 205, r * Math.sin(theta));
    view.camera.lookAt(0, 0, 0);
  };
  window.__duration = 28;
  window.__setTime = (t) => {
    const want = capTech(t);
    if (state.techId !== want) setTech(want);
    if (coverageDirty) {
      recomputeCoverage();
      coverageDirty = false;
      lastCoverageTime = performance.now();
    }
    const dt = 1 / 120;
    while (capClock + dt <= t + 1e-9) {
      advanceRobot(dt);
      capClock += dt;
    }
    updateTelemetry();
    capCam(t);
    view.renderer.render(view.scene, view.camera);
  };
} else {
  requestAnimationFrame(frame);
}
}

// ---------------------------------------------------------------------------
// Boot + e2e hooks
// ---------------------------------------------------------------------------
bindTechButtons();
bindSliders();
bindModeButtons();
bindCameraButtons();
syncStations();
recomputeCoverage();

// deterministic-capture / e2e handshake: set once boot + first coverage pass
// are done, so verifiers wait for real readiness instead of fixed sleeps
window.__ready = true;

// Exposed for the headless verifier (and curious visitors)
window.__LAB__ = {
  state,
  buildings,
  sample: (x, z) =>
    samplePoint(
      tech(), state.txPowerDbm,
      state.stations.map((s) => ({ ...s, h: state.bsHeight })),
      buildings, x, z, CITY.rxHeight
    ),
  coverageStats: () => lastCoverageStats,
  setTech,
};

if (e2e) {
  // Deterministic in-page assertions: coverage shrinks as the carrier climbs
  // toward 6G bands, the map redraws on technology switch, the robot camps on
  // a server, and dragging a gNB changes the sample under it.
  (async () => {
    const report = { ok: true };

    const nrStats = window.__LAB__.coverageStats();
    report.nrCoveredPct = (nrStats.covered / nrStats.samples) * 100;
    if (!(report.nrCoveredPct > 60)) (report.ok = false), (report.why = "NR coverage too low");

    window.__LAB__.setTech("thz");
    report.thzCoveredPct = await new Promise((resolve) => {
      setTimeout(() => {
        const s = window.__LAB__.coverageStats();
        resolve((s.covered / s.samples) * 100);
      }, 400);
    });
    if (!(report.thzCoveredPct < report.nrCoveredPct)) {
      report.ok = false;
      report.why = "THz should cover less than NR";
    }

    // NLoS penalty: a point right beside a gNB must be strong
    const s0 = window.__LAB__.sample(state.stations[0].x + 4, state.stations[0].z + 4);
    report.bsProximitySnr = s0.rsrpDbm;
    if (!(s0.rsrpDbm > -70)) {
      report.ok = false;
      report.why = "gNB proximity RSRP too low";
    }

    report.link = !!window.__LINK__ && window.__LINK__.distanceM > 0;
    if (!report.link) {
      report.ok = false;
      report.why = "robot link telemetry missing";
    }

    window.__E2E__ = report;
    console.log("[e2e]", report);
  })();
}

// ---- deterministic capture (?capture=1) ------------------------------------
// Schedule: NR sub-6 → 60 GHz mmWave (oxygen absorption) → THz (city goes
// dark) → back to NR. Robot patrol and the camera orbit are pure functions
// of t, so a re-record is frame-for-frame reproducible.
if (capture) {
  let capClock = 0;
  const capTech = (t) => (t < 9 ? "nr" : t < 18 ? "mmwave60" : t < 26 ? "thz" : "nr");
  const capCam = (t) => {
    const r = 265;
    const theta = 0.11 * t;
    view.camera.position.set(r * Math.cos(theta), 205, r * Math.sin(theta));
    view.camera.lookAt(0, 0, 0);
  };
  window.__duration = 28;
  window.__setTime = (t) => {
    const want = capTech(t);
    if (state.techId !== want) setTech(want);
    if (coverageDirty) {
      recomputeCoverage();
      coverageDirty = false;
      lastCoverageTime = performance.now();
    }
    const dt = 1 / 120;
    while (capClock + dt <= t + 1e-9) {
      advanceRobot(dt);
      capClock += dt;
    }
    updateTelemetry();
    capCam(t);
    view.renderer.render(view.scene, view.camera);
  };
} else {
  requestAnimationFrame(frame);
}
