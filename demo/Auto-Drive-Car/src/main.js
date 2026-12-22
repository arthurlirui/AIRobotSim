// Auto-Drive Car — drive a three-sensor car through walled tracks, then let a
// seven-rule fuzzy controller take the wheel.
//
// The motion model, sensor raycasting, track maps and fuzzy rules are ported
// from Jasonnor/Car-Simulator (MIT): https://github.com/Jasonnor/Car-Simulator
// (Car-Module/js/{car,scene,sensor}.js + Fuzzy-Control-System/js/fuzzy.js),
// rewritten for modern Three.js (r186, z-up world, BufferGeometry HUD lines)
// and wrapped in this bilingual demo shell. The original's GA/PSO RBF-network
// training (offline dataset training) is intentionally not part of this demo.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { applyStrings, getLang, setLang, t } from './i18n.js';

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot');
const embedMode = params.get('embed') === '1';
if (shotMode) document.body.classList.add('shot-mode');
if (embedMode) document.body.classList.add('embed-mode');

// ---------------------------------------------------------------------------
// Track data (copied from the original scene.js)
// Each wall is [x0, y0, x1, y1, xNormal, yNormal]; the finish line is
// [x0, y0, x1, y1, approachX, approachY].
// ---------------------------------------------------------------------------

const MAPS = {
  map1: {
    map: [
      [-6, -13, 6, -13, 0, 1],
      [-6, -13, -6, 22, -1, 0],
      [-6, 22, 18, 22, 0, 1],
      [18, 22, 18, 50, -1, 0],
      [18, 50, 30, 50, 0, -1],
      [6, -13, 6, 10, 1, 0],
      [6, 10, 30, 10, 0, -1],
      [30, 10, 30, 50, 1, 0],
    ],
    end: [18, 37, 30, 37, 0, 1],
  },
  map2: {
    map: [
      [-6, -13, 30, -13, 0, 1],
      [-6, -13, -6, 50, -1, 0],
      [-6, 50, 30, 50, 0, -1],
      [30, -13, 30, 50, 1, 0],
      [6, -13, 6, 37, 1, 0],
      [18, 0, 18, 50, 1, 0],
    ],
    end: [18, -13, 18, 0, 1, 0],
  },
  map3: {
    // Replacement for the original repo's map3, which its own UI labeled
    // "not yet finished" — the fuzzy controller could not clear it. This
    // island layout is validated (headless) to be completable.
    map: [
      [-6, -13, 30, -13, 0, 1],
      [-6, -13, -6, 50, -1, 0],
      [-6, 50, 30, 50, 0, -1],
      [30, -13, 30, 50, 1, 0],
      [10, 12, 22, 12, 0, 1],
      [10, 12, 10, 28, 1, 0],
      [22, 12, 22, 28, -1, 0],
      [10, 28, 22, 28, 0, -1],
    ],
    end: [10, 36, 22, 36, 0, -1],
  },
};

const WALL_HEIGHT = 10;
const WALL_WIDTH = 1;

// ---------------------------------------------------------------------------
// Car state + motion model (ported from car.js)
// ---------------------------------------------------------------------------

const car = {
  posX: 0,
  posY: 0,
  prevX: 0,
  prevY: 0,
  rotX: 0,
  rotY: 0,
  angleWheel: 0,
  angleCar: 90,
  distanceCenter: 0,
  distanceRight: 0,
  distanceLeft: 0,
};

let simSpeed = 100;
let running = false;
let autopilot = false;
let failure = false;
let finished = false;
let activeMap = MAPS.map1;
let firstPerson = false;

function stepMotion() {
  // 记录移动前位置：终点判定需要真正的"越线"而非半平面落点
  car.prevX = car.posX;
  car.prevY = car.posY;
  let phi = degreeToRadian(car.angleCar);
  const delta = degreeToRadian(car.angleWheel);
  const deltaX = (Math.cos(phi + delta) + Math.sin(delta) * Math.sin(phi)) * 0.1;
  const deltaY = (Math.sin(phi + delta) - Math.sin(delta) * Math.cos(phi)) * 0.1;
  car.posX += deltaX;
  car.posY += deltaY;
  car.rotY += 0.1 * deltaX;
  car.rotX -= 0.1 * deltaY;
  phi -= Math.asin((2.0 * Math.sin(delta)) / 6.0) * 0.1;
  car.angleCar = (180.0 * phi) / Math.PI;
  if (car.angleCar > 270) car.angleCar -= 360;
  else if (car.angleCar < -90) car.angleCar += 360;

  car.distanceCenter = getDistance(car.posX, car.posY, car.angleCar, 'center');
  car.distanceRight = getDistance(car.posX, car.posY, car.angleCar, 'right');
  car.distanceLeft = getDistance(car.posX, car.posY, car.angleCar, 'left');
}

// ---------------------------------------------------------------------------
// Sensor raycasting (ported from sensor.js)
// ---------------------------------------------------------------------------

function getDistance(xStart, yStart, angleCar, type) {
  if (type === 'right') angleCar -= 45;
  else if (type === 'left') angleCar += 45;
  const angle = (angleCar * Math.PI) / 180.0;
  let length = 100000;
  for (const coordinate of activeMap.map) {
    // X-line
    if (coordinate[4] !== 0) {
      const tempLength = (coordinate[0] - xStart) / Math.cos(angle);
      if (tempLength < 0 || tempLength > length) continue;
      const yEnd = yStart + tempLength * Math.sin(angle);
      if (yEnd >= coordinate[1] && yEnd <= coordinate[3]) length = tempLength;
    }
    // Y-line
    else if (coordinate[5] !== 0) {
      const tempLength = (coordinate[1] - yStart) / Math.sin(angle);
      if (tempLength < 0 || tempLength > length) continue;
      const xEnd = xStart + tempLength * Math.cos(angle);
      if (xEnd >= coordinate[0] && xEnd <= coordinate[2]) length = tempLength;
    }
  }
  return length === 100000 ? -1 : length - 3;
}

// ---------------------------------------------------------------------------
// Fuzzy controller (ported from fuzzy.js — seven rules + discrete COG)
// ---------------------------------------------------------------------------

function fuzzyRulesCenter(distance, type) {
  if (distance === -1) distance = 1000;
  if (type === 'Small') {
    if (distance < 3) return 1;
    if (distance < 10) return -distance / 7.0 + 10.0 / 7.0;
  } else if (type === 'Large') {
    if (distance >= 30) return 1;
  }
  return 0;
}

function fuzzyRulesSide(distance, type, side) {
  if (distance === -1) distance = 1000;
  const largeThreshold = side === 'right' ? 8 : 10;
  if (type === 'Small') {
    if (distance < 4) return 1;
    if (distance < 5) return -distance + 5;
  } else if (type === 'Medium') {
    if (distance < 4) return 0;
    if (distance < 10) return distance / 6 - 4 / 6.0;
    if (distance < 16) return -distance / 6 + 16 / 6.0;
  } else if (type === 'Large') {
    if (distance < largeThreshold) return 0;
    if (distance < 16) return distance / (16 - largeThreshold) - largeThreshold / (16 - largeThreshold);
    return 1;
  }
  return 0;
}

function fuzzyControl() {
  // Center Small, Right Medium, Right Large, Left Medium, Left Large,
  // Center Large & Right Small, Center Large & Left Small
  const functionValue = [60, 40, 80, -40, -80, 30, -30];
  const alpha = [
    fuzzyRulesCenter(car.distanceCenter, 'Small'),
    fuzzyRulesSide(car.distanceRight, 'Medium', 'right'),
    fuzzyRulesSide(car.distanceRight, 'Large', 'right'),
    fuzzyRulesSide(car.distanceLeft, 'Medium', 'left'),
    fuzzyRulesSide(car.distanceLeft, 'Large', 'left'),
    fuzzyRulesCenter(car.distanceCenter, 'Large') * fuzzyRulesSide(car.distanceRight, 'Small', 'right'),
    fuzzyRulesCenter(car.distanceCenter, 'Large') * fuzzyRulesSide(car.distanceLeft, 'Small', 'left'),
  ];
  car.angleWheel = discreteCenterOfMass(alpha, functionValue);
}

function discreteCenterOfMass(alpha, functionValue) {
  let molecular = 0;
  let denominator = 0;
  for (let i = 0; i < alpha.length; i += 1) {
    molecular += alpha[i] * functionValue[i];
    denominator += alpha[i];
  }
  if (denominator === 0) return 40;
  const output = molecular / denominator;
  return Math.max(Math.min(output, 40), -40);
}

// ---------------------------------------------------------------------------
// Three.js scene (z-up world, like the original)
// ---------------------------------------------------------------------------

const container = document.getElementById('scene-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shotMode });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b1220');
scene.fog = new THREE.Fog('#0b1220', 260, 460);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.up.set(0, 0, 1);
camera.position.set(0, -110, 95);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(8, 12, 0);

scene.add(new THREE.HemisphereLight('#bfe3ff', '#141d2e', 1.1));
const keyLight = new THREE.DirectionalLight('#fff3e0', 1.8);
keyLight.position.set(-60, -90, 140);
scene.add(keyLight);

const textureLoader = new THREE.TextureLoader();
const floorTexture = textureLoader.load('./assets/texture_floor.jpg');
floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
floorTexture.repeat.set(120, 120);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000),
  new THREE.MeshStandardMaterial({ map: floorTexture, color: '#9fb4d0', roughness: 0.9 }),
);
floor.position.z = -0.5;
scene.add(floor);

const wallMaterial = new THREE.MeshStandardMaterial({ map: textureLoader.load('./assets/texture_wall.jpg'), roughness: 0.8 });
const carMaterial = new THREE.MeshStandardMaterial({ map: textureLoader.load('./assets/texture_rock.jpg'), color: '#7dd3fc', roughness: 0.5, metalness: 0.2 });

const trackGroup = new THREE.Group();
scene.add(trackGroup);

function buildTrack() {
  while (trackGroup.children.length) {
    const child = trackGroup.children.pop();
    child.geometry?.dispose();
  }
  for (const coordinate of activeMap.map) {
    const xDistance = coordinate[2] - coordinate[0];
    const yDistance = coordinate[3] - coordinate[1];
    const distance = Math.hypot(xDistance, yDistance);
    const radians = Math.atan2(yDistance, xDistance);
    const geometry = new THREE.BoxGeometry(distance + Math.abs(coordinate[5] * WALL_WIDTH), WALL_WIDTH, WALL_HEIGHT);
    const wall = new THREE.Mesh(geometry, wallMaterial);
    wall.position.set(
      (coordinate[0] + coordinate[2]) / 2 + (coordinate[4] * WALL_WIDTH) / 2 - (coordinate[5] * WALL_WIDTH) / 2,
      (coordinate[1] + coordinate[3]) / 2 + (coordinate[5] * WALL_WIDTH) / 2,
      WALL_HEIGHT / 2,
    );
    wall.rotation.z = radians;
    trackGroup.add(wall);
  }
  const [end] = [activeMap.end];
  const endGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(end[0], end[1], 0.2),
    new THREE.Vector3(end[2], end[3], 0.2),
  ]);
  const endline = new THREE.Line(
    endGeometry,
    new THREE.LineDashedMaterial({ color: '#f97316', dashSize: 0.8, gapSize: 0.8 }),
  );
  endline.computeLineDistances();
  trackGroup.add(endline);
}

// Car body (sphere, faithful to the original) + a heading cone.
const carGroup = new THREE.Group();
const carBody = new THREE.Mesh(new THREE.SphereGeometry(3, 32, 24), carMaterial);
const headingCone = new THREE.Mesh(
  new THREE.ConeGeometry(1.2, 3.4, 12),
  new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#7c2d12' }),
);
headingCone.rotation.x = Math.PI / 2;
headingCone.position.set(3.4, 0, 0);
carGroup.add(carBody, headingCone);
scene.add(carGroup);

// Sensor rays (red lines like the original).
const sensorMaterial = new THREE.LineBasicMaterial({ color: '#f87171' });
function makeRay() {
  const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geometry, sensorMaterial);
  scene.add(line);
  return line;
}
const rayCenter = makeRay();
const rayRight = makeRay();
const rayLeft = makeRay();

// Trajectory polyline.
const MAX_TRAJECTORY_POINTS = 12000;
const trajectoryPositions = new Float32Array(MAX_TRAJECTORY_POINTS * 3);
const trajectoryGeometry = new THREE.BufferGeometry();
trajectoryGeometry.setAttribute('position', new THREE.BufferAttribute(trajectoryPositions, 3));
trajectoryGeometry.setDrawRange(0, 0);
const trajectory = new THREE.Line(trajectoryGeometry, new THREE.LineBasicMaterial({ color: '#22d3ee' }));
scene.add(trajectory);
let drawCount = 0;

function updateRay(line, angleDeg, distance) {
  const positions = line.geometry.attributes.position;
  positions.setXYZ(0, car.posX, car.posY, 3);
  const reach = distance === -1 ? 60 : distance + 3;
  positions.setXYZ(
    1,
    car.posX + reach * Math.cos(degreeToRadian(angleDeg)),
    car.posY + reach * Math.sin(degreeToRadian(angleDeg)),
    3,
  );
  positions.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Simulation loop
// ---------------------------------------------------------------------------

function degreeToRadian(degree) {
  return (degree * Math.PI) / 180.0;
}

function reset() {
  Object.assign(car, {
    posX: 0,
    posY: 0,
    prevX: 0,
    prevY: 0,
    rotX: 0,
    rotY: 0,
    angleWheel: autopilot ? 0 : 0,
    angleCar: 90,
    distanceCenter: 0,
    distanceRight: 0,
    distanceLeft: 0,
  });
  drawCount = 0;
  trajectoryGeometry.setDrawRange(0, 0);
  failure = false;
  finished = false;
  document.getElementById('banner-success').hidden = true;
  document.getElementById('banner-failure').hidden = true;
  document.getElementById('setting-steering').value = 0;
  document.getElementById('out-steering').textContent = '0°';
}

// 有向线段穿越判定：n=(end[4],end[5]) 是越过终点线的方向。
// 旧的四分支半平面判断在 map3（自绘地图，无墙体收束）会把起点区
// 也算进"已过线"范围 —— 车没到终点线就判完赛。真实穿越要求：
// 前一帧在出发侧（d<0）、当前帧在过线侧（d>=0），且交点落在线段上。
function crossedFinish(prevX, prevY, curX, curY, end) {
  const [x0, y0, x1, y1, nx, ny] = end;
  const dPrev = (prevX - x0) * nx + (prevY - y0) * ny;
  const dCur = (curX - x0) * nx + (curY - y0) * ny;
  if (!(dPrev < 0 && dCur >= 0)) return false;
  const t = dPrev / (dPrev - dCur);
  const cx = prevX + (curX - prevX) * t;
  const cy = prevY + (curY - prevY) * t;
  const sx = x1 - x0;
  const sy = y1 - y0;
  const along = (cx - x0) * sx + (cy - y0) * sy;
  return along >= -1e-9 && along <= sx * sx + sy * sy + 1e-9;
}

function checkStatus() {
  const end = activeMap.end;
  if (failure || car.distanceCenter < 0.05 || car.distanceRight < 0.05 || car.distanceLeft < 0.05) {
    failure = true;
    document.getElementById('banner-failure').hidden = false;
    document.getElementById('banner-success').hidden = true;
    setRunning(false);
  } else if (crossedFinish(car.prevX, car.prevY, car.posX, car.posY, end)) {
    finished = true;
    document.getElementById('banner-success').hidden = false;
    document.getElementById('banner-failure').hidden = true;
    setRunning(false);
  } else {
    document.getElementById('banner-success').hidden = true;
    document.getElementById('banner-failure').hidden = true;
  }
}

// The simulation runs on a wall-clock timer (like the original's setTimeout
// loop), decoupled from requestAnimationFrame so it keeps stepping even when
// the render loop is throttled (background tabs, embedded iframes).
let simAccumulator = 0;

function tick() {
  if (!running) {
    simAccumulator = 0;
    return;
  }
  simAccumulator += 1000 / 60;
  const step = 1000 / simSpeed;
  let guard = 0;
  while (simAccumulator >= step && guard < 30) {
    simAccumulator -= step;
    guard += 1;
    if (autopilot) fuzzyControl();
    stepMotion();
    checkStatus();
    // Record trajectory.
    if (drawCount < MAX_TRAJECTORY_POINTS) {
      trajectoryPositions[drawCount * 3] = car.posX;
      trajectoryPositions[drawCount * 3 + 1] = car.posY;
      trajectoryPositions[drawCount * 3 + 2] = 0.2;
      drawCount += 1;
      trajectoryGeometry.setDrawRange(0, drawCount);
      trajectoryGeometry.attributes.position.needsUpdate = true;
    }
    if (!running) break;
  }
}

setInterval(tick, 1000 / 60);

function updateHud() {
  document.getElementById('state-pos').textContent = `(${car.posX.toFixed(2)}, ${car.posY.toFixed(2)})`;
  document.getElementById('state-heading').textContent = `${car.angleCar.toFixed(1)}°`;
  document.getElementById('state-wheel').textContent = `${car.angleWheel.toFixed(1)}°`;
  document.getElementById('sensor-center').textContent = car.distanceCenter === -1 ? '∞' : car.distanceCenter.toFixed(2);
  document.getElementById('sensor-right').textContent = car.distanceRight === -1 ? '∞' : car.distanceRight.toFixed(2);
  document.getElementById('sensor-left').textContent = car.distanceLeft === -1 ? '∞' : car.distanceLeft.toFixed(2);
}

function renderCar() {
  carGroup.position.set(car.posX, car.posY, 3);
  if (firstPerson) {
    carGroup.rotation.z = degreeToRadian(car.angleCar - 90);
    const angle = degreeToRadian(car.angleCar);
    camera.position.set(car.posX - 8 * Math.cos(angle), car.posY - 8 * Math.sin(angle), 8);
    camera.lookAt(car.posX + 12 * Math.cos(angle), car.posY + 12 * Math.sin(angle), 5);
  } else {
    carGroup.rotation.set(0, 0, 0);
    carGroup.rotation.z = degreeToRadian(car.angleCar - 90);
    controls.update();
  }
  updateRay(rayCenter, car.angleCar, car.distanceCenter);
  updateRay(rayRight, car.angleCar - 45, car.distanceRight);
  updateRay(rayLeft, car.angleCar + 45, car.distanceLeft);
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

function setRunning(next) {
  running = next;
  document.getElementById('run-label').dataset.i18n = running ? 'ui.stop' : 'ui.start';
  document.getElementById('run-label').textContent = t(running ? 'ui.stop' : 'ui.start');
  document.getElementById('run-icon').innerHTML = running
    ? '<path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.6z" />'
    : '<path d="M5 3.5v13l11-6.5z" />';
}

function setMode(next) {
  autopilot = next === 'fuzzy';
  document.getElementById('tab-manual').classList.toggle('is-active', !autopilot);
  document.getElementById('tab-fuzzy').classList.toggle('is-active', autopilot);
  document.getElementById('tab-manual').setAttribute('aria-selected', String(!autopilot));
  document.getElementById('tab-fuzzy').setAttribute('aria-selected', String(autopilot));
  reset();
  if (autopilot) setRunning(true);
}

function bindUi() {
  document.getElementById('tab-manual').addEventListener('click', () => setMode('manual'));
  document.getElementById('tab-fuzzy').addEventListener('click', () => setMode('fuzzy'));
  document.getElementById('btn-run').addEventListener('click', () => setRunning(!running));
  document.getElementById('btn-reset').addEventListener('click', () => {
    reset();
    if (autopilot) setRunning(true);
  });
  document.getElementById('btn-lang').addEventListener('click', () => setLang(getLang() === 'zh' ? 'en' : 'zh'));
  document.addEventListener('langchange', () => setRunning(running)); // refresh dynamic labels

  document.getElementById('setting-map').addEventListener('change', (event) => {
    activeMap = MAPS[event.target.value];
    buildTrack();
    reset();
    if (autopilot) setRunning(true);
  });
  document.getElementById('setting-camera').addEventListener('change', (event) => {
    firstPerson = event.target.value === 'first';
    if (!firstPerson) {
      camera.position.set(0, -110, 95);
      controls.target.set(8, 12, 0);
    }
  });
  document.getElementById('setting-steering').addEventListener('input', (event) => {
    if (autopilot) return; // the controller owns the wheel
    car.angleWheel = Number(event.target.value);
    document.getElementById('out-steering').textContent = `${Math.round(car.angleWheel)}°`;
  });
  document.getElementById('setting-speed').addEventListener('input', (event) => {
    simSpeed = Number(event.target.value);
    document.getElementById('out-speed').textContent = simSpeed;
  });

  window.addEventListener('keydown', (event) => {
    switch (event.code) {
      case 'KeyA':
        if (!autopilot && car.angleWheel > -40) {
          car.angleWheel -= 1;
          syncSteering();
        }
        break;
      case 'KeyD':
        if (!autopilot && car.angleWheel < 40) {
          car.angleWheel += 1;
          syncSteering();
        }
        break;
      case 'Space':
      case 'KeyM':
        event.preventDefault();
        setRunning(!running);
        break;
      case 'KeyR':
        reset();
        if (autopilot) setRunning(true);
        break;
      case 'KeyF':
        setMode(autopilot ? 'manual' : 'fuzzy');
        break;
      default:
        break;
    }
  });
}

function syncSteering() {
  document.getElementById('setting-steering').value = car.angleWheel;
  document.getElementById('out-steering').textContent = `${Math.round(car.angleWheel)}°`;
}

// ---------------------------------------------------------------------------
// Boot + render loop
// ---------------------------------------------------------------------------

bindUi();
setLang(getLang());
buildTrack();
reset();

if (params.get('mode') === 'fuzzy') setMode('fuzzy');

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

// HUD + sensor-ray geometry follow the simulation timer (not rAF), so the
// demo stays live in background tabs and embedded iframes.
setInterval(() => {
  renderCar();
  updateHud();
}, 1000 / 30);

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
