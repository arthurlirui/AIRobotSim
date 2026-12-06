// Scene shell: renderer, camera, lights and ground — adapted from the
// Smart-Factory reference scene with a wider frame for the full plant.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  return renderer;
}

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b12);
  scene.fog = new THREE.FogExp2(0x070b12, 0.0075);
  return scene;
}

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
  camera.position.set(36, 26, 44);
  return camera;
}

export function createControls(camera, domElement) {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 10;
  controls.maxDistance = 130;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.target.set(0, 2, 0);
  return controls;
}

export function createLights(scene) {
  const hemi = new THREE.HemisphereLight(0xb1d4ff, 0x1a2030, 0.7);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(30, 44, 22);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 160;
  key.shadow.camera.left = -60;
  key.shadow.camera.right = 60;
  key.shadow.camera.top = 60;
  key.shadow.camera.bottom = -60;
  key.shadow.bias = -0.0002;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x7dd3fc, 0.5);
  rim.position.set(-26, 14, -24);
  scene.add(rim);

  const fill = new THREE.PointLight(0xa78bfa, 0.45, 100, 2);
  fill.position.set(0, 14, 0);
  scene.add(fill);

  return { hemi, key, rim, fill };
}

export function createGround(scene) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(95, 64),
    new THREE.MeshStandardMaterial({ color: 0x0d1524, metalness: 0.2, roughness: 0.92 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(110, 55, 0x1e3a5f, 0x132033);
  grid.position.y = 0.02;
  scene.add(grid);

  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(38, 64),
    new THREE.MeshStandardMaterial({ color: 0x102033, metalness: 0.35, roughness: 0.75 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.04;
  pad.receiveShadow = true;
  scene.add(pad);

  // Factory floor lanes: a faint loop marking for the AGV route.
  const lane = new THREE.Mesh(
    new THREE.RingGeometry(1, 1.06, 96),
    new THREE.MeshBasicMaterial({ color: 0x155e75, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  lane.rotation.x = -Math.PI / 2;
  lane.scale.set(36, 26, 1);
  lane.position.y = 0.06;
  scene.add(lane);

  return { ground, grid, pad };
}
