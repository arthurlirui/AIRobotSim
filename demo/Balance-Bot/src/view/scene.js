// Three.js scene: dark lab environment (ground, grid, lights, backdrop).

import * as THREE from "three";

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  scene.fog = new THREE.Fog(0x0b1220, 6, 18);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.set(3.1, 1.7, 3.4);
  camera.lookAt(0, 0.85, 0);

  // lights
  scene.add(new THREE.HemisphereLight(0x8fb7dd, 0x0a0f18, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 5.5, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -3;
  key.shadow.camera.right = key.shadow.camera.top = 3;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.0015;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x22d3ee, 0.9);
  rim.position.set(-4, 2.4, -3);
  scene.add(rim);

  // ground
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 0.1, 64),
    new THREE.MeshStandardMaterial({ color: 0x101a2c, roughness: 0.95 })
  );
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(14, 70, 0x155e75, 0x11202f);
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  grid.position.y = 0.001;
  scene.add(grid);

  // a subtle stage disc under the robot
  const stage = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 0.02, 48),
    new THREE.MeshStandardMaterial({
      color: 0x0e2233,
      roughness: 0.8,
      emissive: 0x06222e,
    })
  );
  stage.position.y = 0.011;
  stage.receiveShadow = true;
  scene.add(stage);

  function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  return { renderer, scene, camera };
}
