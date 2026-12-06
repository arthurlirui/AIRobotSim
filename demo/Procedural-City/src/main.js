// Procedural City — seed-driven town generator demo.
// City geometry and street networks come from the bundled `citygen` library
// (MIT, https://github.com/hxtnv/citygen); this module owns the Three.js
// scene, the camera presets, the settings panel and the bilingual UI.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildCityMeshes, DEFAULT_CITY, generateCity, TOWN_CHARACTER_KNOBS, TOWN_CHARACTERS } from 'citygen';
import { applyStrings, getLang, setLang, t } from './i18n.js';

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot'); // hide UI (screenshots / poster capture)
const embedMode = params.get('embed') === '1'; // presentation tuned for site iframes
if (shotMode) document.body.classList.add('shot-mode');
if (embedMode) document.body.classList.add('embed-mode');

// ---------------------------------------------------------------------------
// Renderer / scene / lights
// ---------------------------------------------------------------------------

const container = document.getElementById('scene-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shotMode });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const sky = new THREE.Color('#cfdbe6');
scene.background = sky;
scene.fog = new THREE.Fog(sky, 600, 1700);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;

scene.add(new THREE.HemisphereLight('#e8f0ff', '#6b7a55', 1.1));
const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
sun.position.set(-260, 420, 180);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

// ---------------------------------------------------------------------------
// Settings model — citygen's DEFAULT_CITY plus the per-character knobs,
// overridable from the URL (any setting key works, e.g. ?seed=7&character=village)
// ---------------------------------------------------------------------------

const settings = {
  ...DEFAULT_CITY,
  ...TOWN_CHARACTER_KNOBS[DEFAULT_CITY.character],
  crossStreet: true,
};
for (const [key, value] of params) {
  if (!(key in settings) || key === 'character') continue;
  const was = settings[key];
  settings[key] = typeof was === 'number' ? Number(value) : value !== 'false' && value !== '0';
}
if (params.has('character')) {
  settings.character = params.get('character');
  Object.assign(settings, TOWN_CHARACTER_KNOBS[settings.character]);
  if (!params.has('crossStreet')) settings.crossStreet = settings.character === 'city';
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

let city = null;
let cityGroup = null;

function disposeCity(root) {
  root.traverse((obj) => {
    const mesh = obj;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
  });
}

function regenerate() {
  const t0 = performance.now();
  city = generateCity({ ...settings, angle: (settings.angle * Math.PI) / 180 });
  const t1 = performance.now();
  if (cityGroup) {
    scene.remove(cityGroup);
    disposeCity(cityGroup);
  }
  cityGroup = buildCityMeshes(city);
  scene.add(cityGroup);
  const t2 = performance.now();

  // Keep the sun's shadow frustum over the whole town.
  const half = Math.max(settings.width, settings.depth) * 0.75;
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -half;
  shadowCam.right = half;
  shadowCam.top = half;
  shadowCam.bottom = -half;
  shadowCam.near = 10;
  shadowCam.far = 1400;
  shadowCam.updateProjectionMatrix();

  document.getElementById('stat-streets').textContent = city.layout.roads.length;
  document.getElementById('stat-junctions').textContent = city.layout.junctions.length;
  document.getElementById('stat-blocks').textContent = city.blocks.length;
  document.getElementById('stat-buildings').textContent = city.buildings.length;
  document.getElementById('stat-trees').textContent = city.trees.length;
  document.getElementById('stat-gen-ms').textContent = `${Math.round(t1 - t0)} ms`;
  document.getElementById('stat-mesh-ms').textContent = `${Math.round(t2 - t1)} ms`;
}

// ---------------------------------------------------------------------------
// Camera presets (frame the street network's bounding box)
// ---------------------------------------------------------------------------

function townExtent() {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const road of city?.layout.roads ?? []) {
    for (const p of road.samples) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
  }
  if (!Number.isFinite(x0)) return { cx: 0, cz: 0, size: Math.max(settings.width, settings.depth) };
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) + 30 };
}

function applyView(name) {
  const { cx, cz, size } = townExtent();
  controls.target.set(cx, 0, cz);
  if (name === 'top') {
    camera.position.set(
      cx,
      (size / 2 / Math.tan((camera.fov * Math.PI) / 360)) * Math.max(1, 1 / camera.aspect) * 1.02,
      cz + 0.001,
    );
  } else if (name === 'street') {
    camera.position.set(cx + size * 0.13, 34, cz + size * 0.2);
    controls.target.set(cx - size * 0.04, 4, cz - size * 0.05);
  } else if (name === 'hero') {
    camera.position.set(cx + size * 0.42, size * 0.26, cz + size * 0.5);
    controls.target.set(cx, 0, cz - size * 0.04);
  } else {
    camera.position.set(cx + size * 0.6, size * 0.5, cz + size * 0.7);
  }
  controls.update();
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const SLIDERS = [
  ['angle', '°'],
  ['width', ' m'],
  ['depth', ' m'],
  ['block', ' m'],
  ['irregular', ''],
  ['curvy', ''],
  ['density', ''],
  ['culdesacs', ''],
  ['downtown', ''],
  ['maxHeight', ' m'],
  ['parks', ''],
];

function refreshSliderOutputs() {
  for (const [key, unit] of SLIDERS) {
    const value = settings[key];
    const out = $(`out-${key}`);
    if (!out) continue;
    out.textContent = (key === 'irregular' || key === 'curvy' || key === 'density' || key === 'culdesacs' || key === 'downtown' || key === 'parks')
      ? value.toFixed(2)
      : `${Math.round(value)}${unit}`;
  }
}

function refreshControlsFromSettings() {
  for (const [key] of SLIDERS) $(`setting-${key}`).value = settings[key];
  $('setting-seed').value = settings.seed;
  $('setting-character').value = settings.character;
  $('setting-crossStreet').checked = !!settings.crossStreet;
  $('setting-trees').checked = !!settings.trees;
  $('setting-crossings').checked = !!settings.crossings;
  refreshSliderOutputs();
}

function bindSettingsPanel() {
  // Town character dropdown, bilingual labels.
  const characterSelect = $('setting-character');
  TOWN_CHARACTERS.forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.dataset.character = name;
    characterSelect.appendChild(option);
  });
  characterSelect.addEventListener('change', () => {
    settings.character = characterSelect.value;
    Object.assign(settings, TOWN_CHARACTER_KNOBS[settings.character]);
    settings.crossStreet = settings.character === 'city';
    refreshControlsFromSettings();
    regenerate();
    applyView('angle');
  });

  $('setting-seed').addEventListener('change', () => {
    settings.seed = Math.max(1, Math.min(9999, Number($('setting-seed').value) || 1));
    regenerate();
  });
  $('btn-dice').addEventListener('click', () => {
    settings.seed = Math.floor(Math.random() * 9999) + 1;
    $('setting-seed').value = settings.seed;
    regenerate();
  });

  for (const [key] of SLIDERS) {
    $(`setting-${key}`).addEventListener('input', (event) => {
      settings[key] = Number(event.target.value);
      refreshSliderOutputs();
    });
    // Commit (rebuild) when the drag ends, not on every pixel.
    $(`setting-${key}`).addEventListener('change', () => {
      regenerate();
    });
  }
  for (const key of ['crossStreet', 'trees', 'crossings']) {
    $(`setting-${key}`).addEventListener('change', (event) => {
      settings[key] = event.target.checked;
      regenerate();
    });
  }

  $('btn-regenerate').addEventListener('click', () => {
    settings.seed = Math.floor(Math.random() * 9999) + 1;
    refreshControlsFromSettings();
    regenerate();
  });

  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      applyView(btn.dataset.view);
    });
  });

  $('btn-panel').addEventListener('click', () => {
    document.body.classList.toggle('panel-hidden');
  });
  $('btn-lang').addEventListener('click', () => {
    setLang(getLang() === 'zh' ? 'en' : 'zh');
  });

  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      $('btn-regenerate').click();
    }
  });
}

function refreshCharacterLabels() {
  document.querySelectorAll('#setting-character option').forEach((option) => {
    option.textContent = t(`character.${option.dataset.character}`);
  });
}

// Dropdown option labels are built per language — rebuild them on language flips.
document.addEventListener('langchange', refreshCharacterLabels);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

bindSettingsPanel();
setLang(getLang()); // applies strings + <html lang>; langchange fills the dropdown labels
refreshControlsFromSettings();
regenerate();
applyView(params.get('view') || 'angle');

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
