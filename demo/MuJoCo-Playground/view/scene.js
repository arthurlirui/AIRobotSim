// Three.js scene shell: camera, lights, ground grid — everything that lives
// outside the MuJoCo-transformed geometry root.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11151f);
  scene.fog = new THREE.Fog(0x11151f, 14, 30);

  const camera = new THREE.PerspectiveCamera(
    50,
    container.clientWidth / container.clientHeight,
    0.05,
    100
  );

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.minDistance = 1.2;
  controls.maxDistance = 12;

  // key light with soft shadows
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(3.5, 5, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.camera.far = 20;
  key.shadow.bias = -0.0004;
  scene.add(key);

  // cool rim light from the opposite side
  const rim = new THREE.DirectionalLight(0x9fb8ff, 0.9);
  rim.position.set(-4, 3, -3.5);
  scene.add(rim);

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30343d, 0.55));

  const grid = new THREE.GridHelper(12, 24, 0x3a4358, 0x232a3a);
  grid.position.y = 0.001; // avoid z-fighting with the rendered floor plane
  scene.add(grid);

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  return { renderer, scene, camera, controls, grid };
}
