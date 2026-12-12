// RF Coverage Lab — three.js scene shell: renderer, camera, lights, city
// meshes, ground heatmap texture and the gNB / robot visuals.

import * as THREE from "three";
import { OrbitControls } from "../vendor/addons/controls/OrbitControls.js";

export function createScene(container, { groundSize, buildings }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080f);
  scene.fog = new THREE.Fog(0x07080f, 420, 900);

  const camera = new THREE.PerspectiveCamera(52, 1, 0.5, 2000);
  camera.position.set(210, 190, 210);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 40;
  controls.maxDistance = 640;
  controls.target.set(0, 0, 0);

  // lights
  scene.add(new THREE.HemisphereLight(0x8fb7d8, 0x0b0e18, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.35);
  sun.position.set(180, 260, 120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -260;
  shadowCam.right = 260;
  shadowCam.top = 260;
  shadowCam.bottom = -260;
  shadowCam.far = 800;
  scene.add(sun);

  // ground: heatmap canvas as texture
  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = mapCanvas.height = 256;
  const mapCtx = mapCanvas.getContext("2d", { willReadFrequently: true });
  const groundTex = new THREE.CanvasTexture(mapCanvas);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshBasicMaterial({ map: groundTex })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // darker apron beyond the map
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize * 6, groundSize * 6),
    new THREE.MeshBasicMaterial({ color: 0x05060b })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  scene.add(apron);

  // buildings
  const buildingGroup = new THREE.Group();
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x2a3245,
    roughness: 0.85,
    metalness: 0.05,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x39415a,
    roughness: 0.9,
  });
  for (const b of buildings) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), [
      wallMat, wallMat, roofMat, wallMat, wallMat, wallMat,
    ]);
    mesh.position.set(b.x + b.w / 2, b.h / 2, b.z + b.d / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    buildingGroup.add(mesh);
    // faint window emissive strip near the top of each facade
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(b.w * 0.7, 0.6, b.d * 0.7),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.22 })
    );
    strip.position.set(b.x + b.w / 2, b.h * 0.82, b.z + b.d / 2);
    buildingGroup.add(strip);
  }
  scene.add(buildingGroup);

  // ---- gNB station visual (built per station by makeStation) ----
  const stationColors = [0x38bdf8, 0xa3e635, 0xe879f9];
  function makeStation(idx) {
    const g = new THREE.Group();
    const color = stationColors[idx % stationColors.length];
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.7, 1, 12),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 })
    );
    g.add(pole); // scaled to height each frame
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 1.8, 4.5),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.4,
      })
    );
    g.add(head);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(7, 8.6, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    g.add(halo);
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(16, 26, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.07,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = -14;
    beam.rotation.x = Math.PI;
    g.add(beam);
    // invisible grab handle — generous target for pointer picking
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 7, 60, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    handle.position.y = 30;
    handle.userData.stationIdx = idx;
    g.add(handle);
    g.userData = { pole, head, halo, beam, handle, color };
    scene.add(g);
    return g;
  }

  // ---- robot (the mobile user) ----
  function makeRobot() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.4, 4.6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
    );
    body.position.y = 1.0;
    body.castShadow = true;
    g.add(body);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 1.7, 8),
      new THREE.MeshStandardMaterial({ color: 0x64748b })
    );
    mast.position.y = 2.2;
    g.add(mast);
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.9 })
    );
    tip.position.y = 3.1;
    g.add(tip);
    scene.add(g);
    return g;
  }

  // ---- link beam robot → serving gNB ----
  const linkGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(), new THREE.Vector3(),
  ]);
  const linkLine = new THREE.Line(
    linkGeom,
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
  );
  linkLine.visible = false;
  scene.add(linkLine);

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  return {
    scene, camera, renderer, controls,
    mapCtx, groundTex, ground,
    makeStation, makeRobot, linkLine,
    resize,
    dispose() {
      window.removeEventListener("resize", resize);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
