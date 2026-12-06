import * as THREE from "three";
import {
  createCamera,
  createControls,
  createGround,
  createLights,
  createRenderer,
  createScene,
} from "./scene.js";
import { createPulseRings, createStaticPlant, createTankField } from "./factory.js";
import { createParticleFlow, createStatusMarkers } from "./particles.js";

function showBootError(message) {
  const el = document.getElementById("boot-error");
  if (!el) return;
  el.hidden = false;
  el.textContent = message;
}

const ui = {
  app: document.getElementById("app"),
  fps: document.getElementById("fps"),
  calls: document.getElementById("calls"),
  tris: document.getElementById("tris"),
  count: document.getElementById("count"),
  countLabel: document.getElementById("count-label"),
  speed: document.getElementById("speed"),
  btnInstanced: document.getElementById("btn-instanced"),
  btnMeshes: document.getElementById("btn-meshes"),
  btnParticles: document.getElementById("btn-particles"),
};

const state = {
  mode: "instanced",
  count: Number(ui.count.value),
  speed: Number(ui.speed.value) / 100,
  particlesOn: true,
};

let renderer;
try {
  renderer = createRenderer(ui.app);
} catch (err) {
  showBootError("WebGL init failed: " + (err && err.message ? err.message : err));
  throw err;
}
const scene = createScene();
const camera = createCamera();
const controls = createControls(camera, renderer.domElement);

createLights(scene);
createGround(scene);
const { beacon, tip } = createStaticPlant(scene);
const rings = createPulseRings(scene);
const markers = createStatusMarkers(scene);
const flow = createParticleFlow(scene, 1000);

let field = createTankField(state.count, state.mode);
scene.add(field.group);

// FPS measurement
const clock = new THREE.Clock();
let frames = 0;
let fpsElapsed = 0;

function rebuildField() {
  // Geometries and materials are shared module-level singletons, so removing
  // the group is enough — nothing per-instance needs explicit disposal.
  scene.remove(field.group);
  field = createTankField(state.count, state.mode);
  scene.add(field.group);
}

let rebuildTimer = 0;
function scheduleRebuild() {
  if (rebuildTimer) return;
  // The slider fires many events per drag; coalesce rebuilds to one per frame.
  rebuildTimer = window.setTimeout(() => {
    rebuildTimer = 0;
    rebuildField();
  }, 120);
}

function syncModeButtons() {
  ui.btnInstanced.classList.toggle("active", state.mode === "instanced");
  ui.btnMeshes.classList.toggle("active", state.mode === "meshes");
}

function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  rebuildField();
  syncModeButtons();
}

ui.btnInstanced.addEventListener("click", () => setMode("instanced"));
ui.btnMeshes.addEventListener("click", () => setMode("meshes"));

ui.count.addEventListener("input", () => {
  state.count = Number(ui.count.value);
  ui.countLabel.textContent = String(state.count);
  scheduleRebuild();
});

ui.speed.addEventListener("input", () => {
  state.speed = Number(ui.speed.value) / 100;
});

ui.btnParticles.addEventListener("click", () => {
  state.particlesOn = !state.particlesOn;
  flow.setEnabled(state.particlesOn);
  ui.btnParticles.classList.toggle("active", state.particlesOn);
  ui.btnParticles.textContent = state.particlesOn ? "On" : "Off";
});

function updateStats() {
  const info = renderer.info;
  ui.fps.textContent = String(Math.round(frames / Math.max(fpsElapsed, 1e-6)));
  ui.calls.textContent = String(info.render.calls);
  ui.tris.textContent = info.render.triangles.toLocaleString("en-US");
}

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  const elapsed = clock.elapsedTime;

  frames += 1;
  fpsElapsed += delta;

  controls.update();

  // pulse rings
  rings.forEach((ring) => {
    const p = (elapsed * 0.35 + ring.userData.offset) % 1;
    const s = 8 + p * 14;
    ring.scale.set(s, s, 1);
    ring.material.opacity = 0.4 * (1 - p);
  });

  // beacon blink
  const pulse = 0.65 + Math.sin(elapsed * 3.2) * 0.35;
  beacon.material.emissiveIntensity = 0.8 + pulse;
  tip.material.emissiveIntensity = 0.7 + pulse * 0.8;

  if (state.particlesOn) {
    flow.update(elapsed, 0.4 + state.speed * 1.6);
  }
  markers.update(elapsed);

  renderer.render(scene, camera);

  // Read renderer.info after render so draw calls reflect the frame just
  // submitted; FPS is averaged over the ~0.5s sampling window.
  if (fpsElapsed >= 0.5) {
    updateStats();
    frames = 0;
    fpsElapsed = 0;
  }
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

syncModeButtons();
animate();
