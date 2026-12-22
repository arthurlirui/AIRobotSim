// Balance Bot — push-recovery humanoid demo entry.
// Rapier physics (1/120 s fixed steps) + Three.js rendering + bilingual HUD.

import * as THREE from "three";
import * as R from "./sim/rapier.js";
import { buildRobot } from "./sim/robot.js";
import { BalanceController } from "./sim/controller.js";
import { GROUPS } from "./sim/robot.js";
import { createScene } from "./view/scene.js";
import { RobotView, DebugView } from "./view/view.js";
import { detectLang, applyLang, setLang } from "./i18n.js";

const DT = 1 / 120;

const $ = (id) => document.getElementById(id);
const state = {
  balanceOn: true,
  balls: [],
};

let world, robot, ctrl, robotView, debugView;
let renderer, scene, camera;

// ---- sim lifecycle ---------------------------------------------------------

function buildSim() {
  world = new R.World({ x: 0, y: -9.81, z: 0 });
  // Rapier 默认 timestep=1/60，而下方累加器按 DT=1/120 消耗 ——
  // 不显式设置的话仿真以 2 倍实时速度跑，控制器 dt 与物理步长错位
  world.timestep = DT;
  world.numSolverIterations = 16;
  const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
  world.createCollider(
    R.ColliderDesc.cuboid(8, 0.1, 8).setTranslation(0, -0.1, 0).setFriction(1.2),
    ground
  );
  robot = buildRobot(world);
  ctrl = new BalanceController(robot, { enabled: state.balanceOn });
  robotView = new RobotView(scene, robot);
}

function resetSim() {
  // remove balls
  for (const b of state.balls) {
    world.removeRigidBody(b.body);
    scene.remove(b.mesh);
  }
  state.balls = [];
  // remove robot bodies (attached joints go with them)
  robotView.dispose(scene);
  for (const name of robot.segNames) {
    world.removeRigidBody(robot.bodies[name]);
  }
  buildSim();
  // buildSim 重建了 robotView，必须重新打标 bodyName，
  // 否则此后的 clickPush 全部回退到躯干
  for (const [name, mesh] of Object.entries(robotView.meshes)) {
    mesh.userData.bodyName = name;
  }
}

// ---- interactions ------------------------------------------------------------

function push(x, z, J = 60) {
  const torso = robot.bodies.torso;
  torso.applyImpulse({ x: x * J, y: 0, z: z * J }, true);
}

function shove() {
  const a = Math.random() * Math.PI * 2;
  push(Math.cos(a), Math.sin(a), 220 + Math.random() * 90);
}

function throwBall() {
  const from = new THREE.Vector3(2.2, 1.25, (Math.random() - 0.5) * 1.6);
  const to = new THREE.Vector3(0, 1.15, 0);
  const dir = to.clone().sub(from).normalize();
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(from.x, from.y, from.z).setCcdEnabled(true)
  );
  world.createCollider(
    R.ColliderDesc.ball(0.09).setMass(4).setRestitution(0.35).setCollisionGroups(GROUPS.prop),
    body
  );
  body.applyImpulse(
    { x: dir.x * 34, y: dir.y * 34 + 1.5, z: dir.z * 34 },
    true
  );
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4 })
  );
  mesh.castShadow = true;
  scene.add(mesh);
  state.balls.push({ body, mesh });
}

function syncBalls() {
  for (let i = state.balls.length - 1; i >= 0; i--) {
    const b = state.balls[i];
    const p = b.body.translation();
    b.mesh.position.set(p.x, p.y, p.z);
    if (p.y < -1 || Math.hypot(p.x, p.z) > 7) {
      world.removeRigidBody(b.body);
      scene.remove(b.mesh);
      state.balls.splice(i, 1);
    }
  }
}

function clickPush(event) {
  // raycast against robot meshes → impulse toward the camera's horizontal forward
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(
    (event.clientX / innerWidth) * 2 - 1,
    -(event.clientY / innerHeight) * 2 + 1
  );
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(robotView.group.children, false);
  if (!hits.length) return;
  const hit = hits[0];
  // push direction: from hit point toward robot center, horizontally
  const p = hit.point;
  const dir = new THREE.Vector3(-p.x, 0, -p.z).normalize();
  const J = 75;
  const body = hit.object.userData.bodyName;
  const target = robot.bodies[body] || robot.bodies.torso;
  target.applyImpulseAtPoint(
    { x: dir.x * J, y: 0, z: dir.z * J },
    { x: p.x, y: p.y, z: p.z },
    true
  );
}

// ---- HUD -----------------------------------------------------------------------

const MODE_KEYS = {
  stand: ["mode.stand", "ok"],
  step: ["mode.step", "warn"],
  fallen: ["mode.fallen", "bad"],
  off: ["mode.off", "warn"],
};

function updateHud() {
  const [modeKey, cls] = MODE_KEYS[ctrl.mode] || MODE_KEYS.stand;
  const modeEl = $("v-mode");
  modeEl.textContent = STR()[modeKey];
  modeEl.className = "v " + cls;
  $("v-tilt").textContent = (ctrl.tilt * 57.3).toFixed(0) + "°";
  $("v-vel").textContent = ctrl.comVelMag.toFixed(2) + " m/s";
  $("v-arm").textContent = (ctrl.armBlend * 100).toFixed(0) + "%";
  $("v-anch").textContent = (robot.footAnchored("L") ? "L" : "·") + (robot.footAnchored("R") ? "R" : "·");
}

function STR() {
  const lang = document.documentElement.lang === "zh" ? "zh" : "en";
  return (window.__STRINGS || {})[lang] || {};
}

// ---- main loop -------------------------------------------------------------------

let last = performance.now();
let acc = 0;

function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  acc += Math.min(dt, 0.1);

  while (acc >= DT) {
    ctrl.step(DT);
    world.step();
    acc -= DT;
  }
  if (ctrl.needsReset) resetSim();

  robotView.sync(robot);
  debugView.sync(ctrl);
  syncBalls();
  updateHud();
  renderer.render(scene, camera);
}

// ---- wiring ------------------------------------------------------------------------

function wireUi() {
  $("b-left").onclick = () => push(-1, 0);
  $("b-right").onclick = () => push(1, 0);
  $("b-fwd").onclick = () => push(0, 1);
  $("b-back").onclick = () => push(0, -1);
  $("b-shove").onclick = shove;
  $("b-ball").onclick = throwBall;
  $("b-reset").onclick = resetSim;
  $("b-balance").onclick = () => {
    state.balanceOn = !state.balanceOn;
    ctrl.enabled = state.balanceOn;
    $("b-balance").classList.toggle("off", !state.balanceOn);
  };
  $("b-debug").onclick = () => {
    debugView.visible = !debugView.visible;
    $("b-debug").classList.toggle("off", !debugView.visible);
  };
  $("b-lang").onclick = () => {
    setLang(document.documentElement.lang === "zh" ? "en" : "zh");
  };
  addEventListener("keydown", (e) => {
    switch (e.key) {
      case "ArrowLeft": push(-1, 0); break;
      case "ArrowRight": push(1, 0); break;
      case "ArrowUp": push(0, 1); break;
      case "ArrowDown": push(0, -1); break;
      case "b": case "B": throwBall(); break;
      case "r": case "R": resetSim(); break;
      case "d": case "D": $("b-debug").click(); break;
      case " ": e.preventDefault(); $("b-balance").click(); break;
    }
  });
  renderer.domElement.addEventListener("pointerdown", clickPush);
  document.addEventListener("langchange", () => applyLang(document.documentElement.lang));
}

async function main() {
  await R.init();
  const canvas = document.createElement("canvas");
  $("app").appendChild(canvas);
  const { renderer: r, scene: s, camera: c } = createScene(canvas);
  renderer = r;
  scene = s;
  camera = c;
  debugView = new DebugView(scene);
  buildSim();

  // tag meshes with body names for click-push
  for (const [name, mesh] of Object.entries(robotView.meshes)) mesh.userData.bodyName = name;

  window.__STRINGS = (await import("./i18n.js")).STRINGS;
  applyLang(detectLang());
  wireUi();
  requestAnimationFrame(loop);
}

main().catch((err) => {
  const el = document.getElementById("boot-error");
  if (el) {
    el.hidden = false;
    el.textContent = "Failed to start: " + (err?.message || err);
  }
  console.error(err);
});
