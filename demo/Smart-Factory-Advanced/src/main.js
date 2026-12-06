// Composition root: wires the factory scene, both robotic cells, the AGV
// fleet, the dashboard and the render stats. In capture mode (?capture=1)
// the loop is driven externally through window.__setTime(t) with a fixed
// step, so frame capture stays deterministic.
import * as THREE from 'three';
import { createCamera, createControls, createGround, createLights, createRenderer, createScene } from './scene.js';
import { createCellFurniture, createStaticPlant } from './factory.js';
import { createConveyor, createMachine } from './production.js';
import { createArmCell } from './armcell.js';
import { createAGVFleet } from './agv.js';
import { createTankField } from './tankfield.js';
import { createParticleFlow, createPulseRings, createSeededRandom, createStatusMarkers } from './particles.js';
import { createDashboard } from './dashboard.js';

const searchParams = new URLSearchParams(window.location.search);
const captureMode = searchParams.get('capture') === '1';
const captureSeed = Number(searchParams.get('seed')) || 20260601;

const $ = (id) => document.getElementById(id);

function showBootError(message) {
  const el = $('boot-error');
  if (!el) return;
  el.hidden = false;
  el.textContent = message;
}

function setEngineStatus(state, label) {
  const indicator = $('engine-indicator');
  const text = $('engine-state');
  if (text) text.textContent = label;
  if (indicator) {
    indicator.classList.remove('is-starting', 'is-ready', 'has-error');
    indicator.classList.add(state === 'ready' ? 'is-ready' : state === 'error' ? 'has-error' : 'is-starting');
  }
}

// ---------------------------------------------------------------------------
// Scene bootstrap
// ---------------------------------------------------------------------------

let renderer;
try {
  renderer = createRenderer($('app'));
} catch (err) {
  setEngineStatus('error', 'WebGL init failed');
  showBootError(`WebGL initialization failed: ${err && err.message ? err.message : err}`);
  throw err;
}

const scene = createScene();
const camera = createCamera();
const controls = createControls(camera, renderer.domElement);
const viewport = $('app');

createLights(scene);
createGround(scene);

const plant = createStaticPlant(scene);

// Production cells: conveyors on the east side feeding two six-axis arms.
const CELL_A_X = 12;
const CELL_B_X = 19;
const PICK_Z = 3.2;
const CONVEYOR_START_Z = -6;

const conveyorA = createConveyor(scene, { x: CELL_A_X, zStart: CONVEYOR_START_Z, zEnd: PICK_Z, name: 'Conveyor A' });
const conveyorB = createConveyor(scene, { x: CELL_B_X, zStart: CONVEYOR_START_Z, zEnd: PICK_Z, name: 'Conveyor B' });
const machineA = createMachine(scene, { x: CELL_A_X, z: -7.2, name: 'Machine A' });
const machineB = createMachine(scene, { x: CELL_B_X, z: -7.2, name: 'Machine B' });

const beltTopY = 0.89 + 0.17;
const cellA = createArmCell(scene, {
  name: 'CELL A',
  base: new THREE.Vector3(CELL_A_X, 0, 6.0),
  pickPoint: new THREE.Vector3(CELL_A_X, beltTopY, PICK_Z),
  standPoint: new THREE.Vector3(CELL_A_X, 0.78, 9.2),
  startDelay: 0,
  feedZ: CONVEYOR_START_Z + 0.4,
});
const cellB = createArmCell(scene, {
  name: 'CELL B',
  base: new THREE.Vector3(CELL_B_X, 0, 6.0),
  pickPoint: new THREE.Vector3(CELL_B_X, beltTopY, PICK_Z),
  standPoint: new THREE.Vector3(CELL_B_X, 0.78, 9.2),
  startDelay: 4.3,
  feedZ: CONVEYOR_START_Z + 0.4,
});

for (const cell of [cellA, cellB]) {
  createCellFurniture(scene, {
    base: cell.base,
    standPos: cell.standPoint,
    conveyor: null,
    name: `${cell.name} Furniture`,
  });
  // The joint axis helpers are teaching aids from the arm simulator; hide
  // them in the factory overview for a cleaner industrial look.
  cell.robot.object3D.traverse((obj) => {
    if (obj.name.includes('Coordinate Axes')) obj.visible = false;
  });
}

const cells = [cellA, cellB];

// AGV logistics loop around the plant, servicing both stands and the dock.
const fleet = createAGVFleet(scene, {
  waypoints: [
    [12, 11.2], [19, 11.2], [24.5, 9.5], [25.5, -2], [24.5, -13], [19, -16.5],
    [8, -17.5], [-6, -17.5], [-16, -16], [-21, -12], [-21.5, -4], [-21.5, 3],
    [-20, 8], [-14, 11], [-6, 11.2], [4, 11.2],
  ],
  docks: [
    { type: 'cell', cell: cellA, position: [12, 11.2] },
    { type: 'cell', cell: cellB, position: [19, 11.2] },
    { type: 'warehouse', position: [-21.5, 3] },
  ],
  count: 4,
});

// Ambience + render-optimization tank field.
const random = captureMode ? createSeededRandom(captureSeed) : Math.random;
const flow = createParticleFlow(scene, 1000, random);
const markers = createStatusMarkers(scene);
const markerSpots = [[-10, 3.4, 14.5], [2, 4.2, -20.5], [27, 3.0, -14]];
markers.markers.forEach((marker, i) => {
  const [x, y, z] = markerSpots[i];
  marker.position.set(x, y, z);
  marker.userData.baseY = y;
});
const rings = createPulseRings(scene);

let tankField = createTankField(1200, 'instanced');
scene.add(tankField.group);

// ---------------------------------------------------------------------------
// Dashboard, alarms and UI wiring
// ---------------------------------------------------------------------------

const dashboard = createDashboard(document);

const sim = {
  time: 0,
  shipped: 0,
  faultTime: 0,
  alarmSeq: 0,
  activeAlarms: new Map(),
};

function addAlarm(text) {
  sim.alarmSeq += 1;
  const alarm = { id: sim.alarmSeq, time: sim.time, text };
  sim.activeAlarms.set(alarm.id, alarm);
  dashboard.addAlarm(alarm);
}

function clearAlarms() {
  for (const id of [...sim.activeAlarms.keys()]) {
    sim.activeAlarms.delete(id);
    dashboard.clearAlarm(id);
  }
}

const anyFaulted = () => cells.some((cell) => cell.faulted);

$('btn-fault').addEventListener('click', () => {
  if (cellB.faulted) return;
  cellB.fault();
  addAlarm('CELL B · axis overdrive detected on machine M-221 — line stopped');
});

$('btn-repair').addEventListener('click', () => {
  let repaired = false;
  for (const cell of cells) {
    if (cell.faulted) {
      cell.repair();
      repaired = true;
    }
  }
  if (repaired) clearAlarms();
});

let particlesOn = true;
$('btn-particles').addEventListener('click', (event) => {
  particlesOn = !particlesOn;
  flow.setEnabled(particlesOn);
  event.currentTarget.classList.toggle('active', particlesOn);
});

// Tank field: InstancedMesh vs individual meshes comparison.
const renderState = { mode: 'instanced', count: 1200 };

function rebuildTankField() {
  scene.remove(tankField.group);
  tankField = createTankField(renderState.count, renderState.mode);
  scene.add(tankField.group);
  $('btn-instanced').classList.toggle('active', renderState.mode === 'instanced');
  $('btn-meshes').classList.toggle('active', renderState.mode === 'meshes');
}

$('btn-instanced').addEventListener('click', () => {
  if (renderState.mode === 'instanced') return;
  renderState.mode = 'instanced';
  rebuildTankField();
});
$('btn-meshes').addEventListener('click', () => {
  if (renderState.mode === 'meshes') return;
  renderState.mode = 'meshes';
  rebuildTankField();
});
$('tank-count').addEventListener('input', (event) => {
  renderState.count = Number(event.target.value);
  $('tank-count-label').textContent = String(renderState.count);
  rebuildTankField();
});

// ---------------------------------------------------------------------------
// Simulation step
// ---------------------------------------------------------------------------

function step(dt) {
  sim.time += dt;
  if (anyFaulted()) sim.faultTime += dt;

  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    cell.update(dt, {});
    const conveyor = i === 0 ? conveyorA : conveyorB;
    conveyor.update(dt, cell.conveyorActive);
    const machine = i === 0 ? machineA : machineB;
    machine.setStatus(cell.faulted ? 'fault' : cell.conveyorActive ? 'running' : 'idle');
  }

  fleet.update(dt, {
    onShipped: () => {
      sim.shipped += 1;
    },
  });

  flow.update(sim.time, 0.55);
  markers.update(sim.time);
  rings.update(sim.time);

  const pulse = 0.65 + Math.sin(sim.time * 3.2) * 0.35;
  plant.beacon.material.emissiveIntensity = 0.8 + pulse;
  plant.tip.material.emissiveIntensity = 0.7 + pulse * 0.8;
}

// ---------------------------------------------------------------------------
// HUD refresh (throttled) + main loop
// ---------------------------------------------------------------------------

let hudElapsed = 0;
function refreshHUD() {
  dashboard.update({
    cells,
    produced: cellA.cycles + cellB.cycles,
    shipped: sim.shipped,
    simTime: sim.time,
    faultTime: sim.faultTime,
    faulted: anyFaulted(),
    agvs: fleet.fleet,
  });
}

let frames = 0;
let fpsElapsed = 0;
function refreshStats() {
  const info = renderer.info;
  $('stat-fps').textContent = String(Math.round(frames / Math.max(fpsElapsed, 1e-6)));
  $('stat-calls').textContent = String(info.render.calls);
  $('stat-tris').textContent = info.render.triangles.toLocaleString('en-US');
  frames = 0;
  fpsElapsed = 0;
}

function renderFrame() {
  controls.update();
  renderer.render(scene, camera);
}

function handleResize() {
  const width = viewport.clientWidth || window.innerWidth;
  const height = viewport.clientHeight || window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener('resize', handleResize);
handleResize();

const clock = new THREE.Clock();

if (captureMode) {
  // Deterministic capture: external driver steps the sim at a fixed rate.
  const STEP = 1 / 30;
  window.__setTime = (t) => {
    const target = Math.max(0, Number(t));
    while (sim.time < target) {
      step(STEP);
    }
    hudElapsed += STEP;
    if (hudElapsed >= 0.25) {
      refreshHUD();
      hudElapsed = 0;
    }
    renderFrame();
  };
  window.__ready = true;
  // Render one initial frame so a plain `?capture=1` open already shows the plant.
  step(0.001);
  renderFrame();
  refreshHUD();
  setEngineStatus('ready', 'Digital twin running');
} else {
  const animate = () => {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    frames += 1;
    fpsElapsed += dt;

    step(dt);

    hudElapsed += dt;
    if (hudElapsed >= 0.25) {
      refreshHUD();
      hudElapsed = 0;
    }
    if (fpsElapsed >= 0.5) {
      refreshStats();
    }

    renderFrame();
  };
  animate();
  setEngineStatus('ready', 'Digital twin running');
}
