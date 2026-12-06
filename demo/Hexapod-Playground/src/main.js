// Hexapod Playground — pose and walk an 18-servo six-legged robot in the browser.
// Kinematics (forward/inverse + gait sequences) come from mithi/hexapod
// (Apache-2.0, bundled under src/hexapod/); this module owns the Three.js
// rendering rig, the control panels and the bilingual UI.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ANGLE_NAMES_LIST,
  POSITION_NAMES_LIST,
  VirtualHexapod,
  getWalkSequence,
  solveInverseKinematics,
} from './hexapod/index.js';
import { applyStrings, getLang, setLang, t } from './i18n.js';

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot');
const embedMode = params.get('embed') === '1';
if (shotMode) document.body.classList.add('shot-mode');
if (embedMode) document.body.classList.add('embed-mode');

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

const container = document.getElementById('scene-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shotMode });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b1220');
scene.fog = new THREE.Fog('#0b1220', 900, 2200);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 5000);
camera.position.set(280, 260, 320);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 40, 0);
controls.maxPolarAngle = Math.PI * 0.49;

scene.add(new THREE.HemisphereLight('#9fc3ff', '#1c2536', 1.0));
const key = new THREE.DirectionalLight('#ffffff', 2.2);
key.position.set(220, 380, 160);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -400;
key.shadow.camera.right = 400;
key.shadow.camera.top = 400;
key.shadow.camera.bottom = -400;
key.shadow.camera.far = 1200;
scene.add(key);
const rim = new THREE.DirectionalLight('#22d3ee', 0.5);
rim.position.set(-260, 140, -220);
scene.add(rim);

const grid = new THREE.GridHelper(1200, 30, 0x2b3f5c, 0x16233a);
grid.position.y = 0.2;
scene.add(grid);

// ---------------------------------------------------------------------------
// Hexapod rendering rig
// ---------------------------------------------------------------------------

// The solver's frame is z-up (x/y ground plane); three.js is y-up.
// Map solver (x, y, z) → three (x, z, -y) to keep a right-handed frame.
const toThree = (p) => new THREE.Vector3(p.x, p.z, -p.y);
const UP = new THREE.Vector3(0, 1, 0);

const materials = {
  body: new THREE.MeshStandardMaterial({ color: '#22d3ee', metalness: 0.35, roughness: 0.45, side: THREE.DoubleSide }),
  bodyEdge: new THREE.LineBasicMaterial({ color: '#9ae8f5' }),
  coxia: new THREE.MeshStandardMaterial({ color: '#5eead4', metalness: 0.3, roughness: 0.5 }),
  femur: new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.3, roughness: 0.5 }),
  tibia: new THREE.MeshStandardMaterial({ color: '#818cf8', metalness: 0.3, roughness: 0.5 }),
  joint: new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.5, roughness: 0.35 }),
  footGround: new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#7c2d12', roughness: 0.5 }),
  footAir: new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.6 }),
  support: new THREE.LineBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.85 }),
  shadowPlane: new THREE.ShadowMaterial({ opacity: 0.35 }),
};

const rig = new THREE.Group();
scene.add(rig);

// Body: fan-triangulated hexagon + outline, rebuilt when the pose updates.
const bodyGeometry = new THREE.BufferGeometry();
const bodyMesh = new THREE.Mesh(bodyGeometry, materials.body);
bodyMesh.castShadow = true;
const bodyOutlineGeometry = new THREE.BufferGeometry();
const bodyOutline = new THREE.LineLoop(bodyOutlineGeometry, materials.bodyEdge);
rig.add(bodyMesh, bodyOutline);

// Legs: 6 × (coxia, femur, tibia) cylinders + 4 joint spheres per leg.
const SEGMENT_MATERIALS = [materials.coxia, materials.femur, materials.tibia];
const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
const unitSphere = new THREE.SphereGeometry(1, 12, 10);
const legsRig = POSITION_NAMES_LIST.map((position) => {
  const segments = SEGMENT_MATERIALS.map((material) => {
    const mesh = new THREE.Mesh(unitCylinder, material);
    mesh.castShadow = true;
    rig.add(mesh);
    return mesh;
  });
  const joints = [0, 1, 2, 3].map((index) => {
    const mesh = new THREE.Mesh(unitSphere, materials.joint);
    const radius = index === 3 ? 6 : 7;
    mesh.scale.setScalar(radius);
    mesh.castShadow = true;
    rig.add(mesh);
    return mesh;
  });
  return { position, segments, joints };
});

// Support polygon (feet on the ground) + ground-contact markers.
const supportGeometry = new THREE.BufferGeometry();
const supportLine = new THREE.LineLoop(supportGeometry, materials.support);
rig.add(supportLine);

const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), materials.shadowPlane);
shadowCatcher.rotation.x = -Math.PI / 2;
shadowCatcher.position.y = 0.1;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

const _dir = new THREE.Vector3();
function orientSegment(mesh, a, b, radius) {
  _dir.subVectors(b, a);
  const length = Math.max(_dir.length(), 0.001);
  mesh.position.copy(a).addScaledVector(_dir, 0.5);
  mesh.scale.set(radius, length, radius);
  mesh.quaternion.setFromUnitVectors(UP, _dir.normalize());
}

function updateBodyMesh(points) {
  // Fan triangulation around vertex 0 (the body hexagon is convex).
  const vertices = [];
  for (let i = 1; i < points.length - 1; i += 1) {
    vertices.push(points[0].x, points[0].y, points[0].z);
    vertices.push(points[i].x, points[i].y, points[i].z);
    vertices.push(points[i + 1].x, points[i + 1].y, points[i + 1].z);
  }
  bodyGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  bodyGeometry.computeVertexNormals();
  bodyOutlineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
}

function updateRig(hexapod) {
  const bodyPoints = hexapod.body.closedPointsList.map(toThree);
  updateBodyMesh(bodyPoints);

  const onGround = new Set(hexapod.legPositionsOnGround ?? []);
  for (const legRig of legsRig) {
    const leg = hexapod.legs.find((l) => l.position === legRig.position);
    const points = leg.allPointsList.map(toThree);
    legRig.segments.forEach((mesh, i) => orientSegment(mesh, points[i], points[i + 1], i === 2 ? 4 : 6));
    legRig.joints.forEach((mesh, i) => {
      mesh.position.copy(points[i]);
      if (i === 3) mesh.material = onGround.has(legRig.position) ? materials.footGround : materials.footAir;
    });
  }

  const support = (hexapod.groundContactPoints ?? []).map(toThree);
  supportLine.visible = support.length >= 3;
  supportGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(support.flatMap((p) => [p.x, p.y, p.z]), 3),
  );
}

// ---------------------------------------------------------------------------
// State, solving and playback
// ---------------------------------------------------------------------------

const DEFAULT_DIMENSIONS = { front: 100, side: 100, middle: 100, coxia: 100, femur: 100, tibia: 100 };
const dimensions = { ...DEFAULT_DIMENSIONS };

const ikParams = { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, hipStance: 0, legStance: 0 };
const gaitParams = { tx: 0, tz: 0, rx: 0, ry: 0, legStance: 0, hipStance: 20, hipSwing: 25, liftSwing: 40, stepCount: 5 };

let mode = 'ik'; // 'ik' | 'gait'
let gaitSequence = null;
let frameIndex = 0;
let playing = false;
let playTimer = null;
let playbackFps = 8;

const statusEl = document.getElementById('status-message');

function setStatus(key, vars) {
  statusEl.textContent = t(key, vars);
  statusEl.classList.toggle('is-error', key === 'status.ikFail' || key === 'status.gaitFail');
}

function currentHexapod() {
  if (mode === 'ik') {
    const result = solveInverseKinematics(dimensions, { ...ikParams });
    if (!result.obtainedSolution) {
      setStatus('status.ikFail');
      statusEl.textContent += result.message ? ` ${result.message}` : '';
      return null;
    }
    setStatus('status.ikOk');
    return result.hexapod;
  }
  // Gait mode: rebuild the sequence when parameters change, then play frames.
  if (!gaitSequence) rebuildGaitSequence();
  if (!gaitSequence) {
    setStatus('status.gaitFail');
    return null;
  }
  const legPositions = Object.keys(gaitSequence);
  const frameCount = gaitSequence[legPositions[0]].alpha.length;
  const index = frameIndex % frameCount;
  const pose = {};
  for (const leg of legPositions) {
    const seq = gaitSequence[leg];
    pose[leg] = { alpha: seq.alpha[index], beta: seq.beta[index], gamma: seq.gamma[index] };
  }
  setStatus(playing ? 'status.gaitPlaying' : 'status.gaitReady', { i: index + 1, n: frameCount });
  return new VirtualHexapod(dimensions, pose);
}

function refresh() {
  const hexapod = currentHexapod();
  if (hexapod) {
    updateRig(hexapod);
    updateAngleTable(hexapod);
  }
}

function rebuildGaitSequence() {
  gaitSequence = getWalkSequence(dimensions, { ...gaitParams }, gaitTypeValue(), gaitModeValue());
  frameIndex = 0;
}

const gaitTypeValue = () => document.getElementById('gait-type').value;
const gaitModeValue = () => document.getElementById('gait-mode').value;

function setPlaying(next) {
  playing = next;
  document.getElementById('play-label').dataset.i18n = next ? 'ui.pause' : 'ui.play';
  document.getElementById('play-label').textContent = t(next ? 'ui.pause' : 'ui.play');
  document.getElementById('play-icon').innerHTML = next
    ? '<path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.6z" />'
    : '<path d="M5 3.5v13l11-6.5z" />';
  clearInterval(playTimer);
  if (playing) {
    playTimer = setInterval(() => {
      frameIndex += 1;
      refresh();
    }, Math.max(30, 1000 / playbackFps));
  }
}

// ---------------------------------------------------------------------------
// Joint angle table
// ---------------------------------------------------------------------------

function buildAngleTable() {
  const head = document.getElementById('angle-head-row');
  head.innerHTML = `<th></th>` + POSITION_NAMES_LIST.map((leg) => `<th data-leg="${leg}"></th>`).join('');
  for (const angle of ANGLE_NAMES_LIST) {
    const row = document.getElementById(`angle-${angle}-row`);
    row.innerHTML = `<th data-angle="${angle}"></th>` + POSITION_NAMES_LIST.map((leg) => `<td id="cell-${leg}-${angle}">–</td>`).join('');
  }
  refreshAngleLabels();
}

function refreshAngleLabels() {
  document.querySelectorAll('#angle-head-row th[data-leg]').forEach((th) => {
    th.textContent = t(`leg.${th.dataset.leg}`);
  });
  for (const angle of ANGLE_NAMES_LIST) {
    document.querySelector(`#angle-${angle}-row th`).textContent = t(`angle.${angle}`);
  }
}

function updateAngleTable(hexapod) {
  for (const leg of hexapod.legs) {
    for (const angle of ANGLE_NAMES_LIST) {
      const cell = document.getElementById(`cell-${leg.position}-${angle}`);
      if (cell) cell.textContent = leg.pose[angle].toFixed(1);
    }
  }
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

const IK_KEYS = ['tx', 'ty', 'tz', 'rx', 'ry', 'rz', 'hipStance', 'legStance'];
const GAIT_KEYS = ['hipSwing', 'liftSwing', 'stepCount'];
const DIM_KEYS = ['front', 'side', 'coxia', 'femur', 'tibia'];

function bindSliders() {
  for (const key of IK_KEYS) {
    const input = document.getElementById(`ik-${key}`);
    const out = document.getElementById(`out-ik-${key}`);
    input.addEventListener('input', () => {
      ikParams[key] = Number(input.value);
      out.textContent = key.length === 2 && key[0] === 't' ? Number(input.value).toFixed(2) : Math.round(input.value);
      if (mode === 'ik') refresh();
    });
  }
  for (const key of GAIT_KEYS) {
    const input = document.getElementById(`gait-${key}`);
    const out = document.getElementById(`out-gait-${key}`);
    input.addEventListener('input', () => {
      gaitParams[key] = Number(input.value);
      out.textContent = Math.round(input.value);
      rebuildGaitSequence();
      if (mode === 'gait') refresh();
    });
  }
  for (const key of DIM_KEYS) {
    const input = document.getElementById(`dim-${key}`);
    const out = document.getElementById(`out-dim-${key}`);
    input.addEventListener('input', () => {
      dimensions[key] = Number(input.value);
      out.textContent = Math.round(input.value);
      gaitSequence = null;
      refresh();
    });
  }
  document.getElementById('gait-type').addEventListener('change', () => {
    rebuildGaitSequence();
    if (mode === 'gait') refresh();
  });
  document.getElementById('gait-mode').addEventListener('change', () => {
    rebuildGaitSequence();
    if (mode === 'gait') refresh();
  });
  document.getElementById('gait-speed').addEventListener('input', (event) => {
    playbackFps = Number(event.target.value);
    document.getElementById('out-gait-speed').textContent = `${playbackFps} fps`;
    if (playing) setPlaying(true); // restart timer with the new interval
  });
}

function bindModeTabs() {
  const ikTab = document.getElementById('tab-ik');
  const gaitTab = document.getElementById('tab-gait');
  const playBtn = document.getElementById('btn-play');
  ikTab.addEventListener('click', () => setMode('ik'));
  gaitTab.addEventListener('click', () => setMode('gait'));
  playBtn.addEventListener('click', () => {
    if (mode === 'gait') setPlaying(!playing);
  });
}

function setMode(next) {
  mode = next;
  document.getElementById('tab-ik').classList.toggle('is-active', next === 'ik');
  document.getElementById('tab-gait').classList.toggle('is-active', next === 'gait');
  document.getElementById('tab-ik').setAttribute('aria-selected', String(next === 'ik'));
  document.getElementById('tab-gait').setAttribute('aria-selected', String(next === 'gait'));
  document.getElementById('group-ik').hidden = next !== 'ik';
  document.getElementById('group-gait').hidden = next !== 'gait';
  document.getElementById('btn-play').disabled = next !== 'gait';
  if (next === 'gait') rebuildGaitSequence();
  else setPlaying(false);
  refresh();
}

function bindMisc() {
  document.getElementById('btn-reset').addEventListener('click', () => {
    Object.assign(ikParams, { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 0, hipStance: 0, legStance: 0 });
    Object.assign(gaitParams, { tx: 0, tz: 0, rx: 0, ry: 0, legStance: 0, hipStance: 20, hipSwing: 25, liftSwing: 40, stepCount: 5 });
    Object.assign(dimensions, DEFAULT_DIMENSIONS);
    for (const key of IK_KEYS) {
      document.getElementById(`ik-${key}`).value = 0;
      document.getElementById(`out-ik-${key}`).textContent = key.length === 2 ? '0.00' : '0';
    }
    for (const key of GAIT_KEYS) {
      const defaults = { hipSwing: 25, liftSwing: 40, stepCount: 5 };
      document.getElementById(`gait-${key}`).value = defaults[key];
      document.getElementById(`out-gait-${key}`).textContent = defaults[key];
    }
    for (const key of DIM_KEYS) {
      document.getElementById(`dim-${key}`).value = 100;
      document.getElementById(`out-dim-${key}`).textContent = '100';
    }
    document.getElementById('gait-type').value = 'tripod';
    document.getElementById('gait-mode').value = 'walking';
    gaitSequence = null;
    setPlaying(false);
    refresh();
  });
  document.getElementById('btn-lang').addEventListener('click', () => setLang(getLang() === 'zh' ? 'en' : 'zh'));
  document.getElementById('btn-panel').addEventListener('click', () => document.body.classList.toggle('panel-hidden'));
  document.addEventListener('langchange', () => {
    refreshAngleLabels();
    refresh();
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

buildAngleTable();
bindSliders();
bindModeTabs();
bindMisc();
setLang(getLang());
setMode(params.get('mode') === 'gait' ? 'gait' : 'ik');

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
