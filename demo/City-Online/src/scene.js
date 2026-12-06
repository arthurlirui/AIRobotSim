// 3D scene runtime — renderer, camera, orbit controls, sun/sky/fog.
//
// Themes steer the look through applyThemeScene() (registered by main.js via
// initThemes from theme.js). The sun slider drives the directional light so
// shadows follow the requested elevation.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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
  scene.background = new THREE.Color('#cfe4f2');
  scene.fog = new THREE.FogExp2('#cfe4f2', 0.0003);

  const camera = new THREE.PerspectiveCamera(
    55,
    container.clientWidth / container.clientHeight,
    0.5,
    6000
  );
  camera.position.set(300, 240, 320);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 15;
  controls.maxDistance = 2200;
  controls.target.set(0, 0, 0);

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight('#bcd8ff', '#8a9077', 0.85);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight('#b8c8d8', 0.25);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight('#fff3e0', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 1600;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);

  // Night mode flag mirrored from the active theme (facades light up).
  let night = false;

  // Sun azimuth (deg from north, clockwise) — fixed by theme; elevation is
  // user-driven through the slider.
  let sunAzimuth = 315;

  function positionSun(elevationDeg) {
    const elev = THREE.MathUtils.degToRad(Math.min(88, Math.max(2, elevationDeg)));
    const azim = THREE.MathUtils.degToRad(sunAzimuth);
    const r = 900;
    // y up; azimuth 0 = north (-z), clockwise.
    sun.position.set(
      Math.sin(azim) * Math.cos(elev) * r,
      Math.sin(elev) * r,
      -Math.cos(azim) * Math.cos(elev) * r
    );
  }
  positionSun(52);

  function fitShadowCamera(extentM) {
    const half = Math.max(extentM[0], extentM[1]) * 0.75;
    const cam = sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.updateProjectionMatrix();
  }

  function applyThemeScene(themeId, conf) {
    night = !!conf.night;
    const bg = new THREE.Color(conf.fog);
    scene.background = bg;
    scene.fog.color.copy(bg);
    scene.fog.density = conf.fogDensity;

    hemi.color.set(conf.hemiSky);
    hemi.groundColor.set(conf.hemiGround);
    hemi.intensity = conf.hemiIntensity;
    ambient.color.set(conf.ambient);
    ambient.intensity = conf.ambientIntensity;

    sun.color.set(conf.sunColor);
    sun.intensity = conf.sunIntensity;
    sunAzimuth = conf.sunAzimuth;
    positionSun(conf.sunElevation);
    if (onThemeApplied) onThemeApplied(themeId, conf);
  }

  let onThemeApplied = null;
  function onTheme(fn) {
    onThemeApplied = fn;
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    controls,
    sun,
    positionSun,
    fitShadowCamera,
    applyThemeScene,
    onTheme,
    isNight: () => night,
    resize,
  };
}
