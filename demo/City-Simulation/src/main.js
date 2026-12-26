import * as THREE from 'three';
import { CityEngine } from './engine.js';
import { SCENES, SCENE_GROUPS, findScene } from './scenes.js';
import { PedestrianCrowd } from './pedestrians.js';
import { TreeGarden } from './vegetation.js';
import { VehicleTraffic } from './vehicles.js';

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
const canvas = $('#viewport');
const citySelect = $('#city-select');
const langToggle = $('#langToggle');
const viewBar = $('#viewBar');
const loading = $('#loading');
const loadingTitle = $('#loadingTitle');
const loadingStep = $('#loadingStep');
const loadingBar = $('#loadingBar');
const errorBox = $('#errorBox');
const toastEl = $('#toast');

const OPTION_LABELS = {
  'burj-al-arab': ['Burj Al Arab · Dubai', '迪拜帆船酒店 · 迪拜'],
  'opus': ['The Opus · Dubai', '迪拜 Opus 大厦 · 迪拜'],
  'pingan-financial-center': ['Ping An Finance Centre · Shenzhen', '深圳平安金融中心 · 深圳'],
  'dubai-frame': ['Dubai Frame · Dubai', '迪拜相框 · 迪拜'],
  'dubai-city': ['Dubai Downtown · City Model', '迪拜市中心 · 城市模型'],
  'kaust-campus': ['KAUST Campus · Thuwal', '阿卜杜拉国王科技大学 · 图瓦勒'],
  'louvre-gallery': ['Louvre Gallery · Paris', '卢浮宫画廊 · 巴黎'],
  'shenzhen-futian': ['Shenzhen Futian · Civic Axis', '深圳福田中轴 · 深圳'],
};

const UI = {
  en: {
    cityLabel: 'City',
    pedestrians: 'Pedestrians',
    plants: 'Plants',
    vehicles: 'Vehicles',
    night: 'Evening',
    day: 'Daylight',
    orbit: 'Auto orbit',
    reset: 'Reset view',
    hint: 'Drag to orbit · scroll to zoom · right-drag to pan',
    loadingTitle: 'Loading city…',
    loadingGeometry: 'Loading geometry',
    planting: 'Planting trees & placing pedestrians',
    preparing: 'Preparing atmosphere',
    walkers: 'walkers',
    trees: 'trees',
    cars: 'cars',
    tris: 'tris',
    landmarks: 'landmarks',
    massings: 'massings',
    failed: 'Unable to load this scene.',
  },
  zh: {
    cityLabel: '城市',
    pedestrians: '行人',
    plants: '植物',
    vehicles: '车辆',
    night: '夜景',
    day: '日景',
    orbit: '自动环绕',
    reset: '复位视角',
    hint: '拖动环绕 · 滚轮缩放 · 右键平移',
    loadingTitle: '正在加载城市…',
    loadingGeometry: '加载几何模型',
    planting: '种植树木并安排行人',
    preparing: '准备环境氛围',
    walkers: '行人',
    trees: '树木',
    cars: '车辆',
    tris: '三角面',
    landmarks: '地标',
    massings: '建筑体量',
    failed: '该场景加载失败。',
  },
};

const state = {
  lang: params.get('lang') === 'zh' ? 'zh' : 'en',
  sceneId: params.get('scene') && SCENES.some((s) => s.id === params.get('scene')) ? params.get('scene') : 'burj-al-arab',
  viewId: params.get('view') || null,
  night: params.get('night') === '1',
  pedsOn: params.get('peds') !== '0',
  treesOn: params.get('trees') !== '0',
  vehiclesOn: params.get('vehicles') !== '0',
  orbit: params.get('orbit') === '1',
  tileMode: false,
  ready: false,
  generation: 0,
  pedsCount: 0,
  treesCount: 0,
  vehicleCount: 0,
  triangleCount: 0,
  statsLine: '',
};

let engine;
let current = null; // { config, root, mixer, animations, trees, peds, dubaiStats }

try {
  engine = new CityEngine(canvas);
} catch (error) {
  console.error(error);
  errorBox.hidden = false;
  errorBox.textContent = `WebGL 2 could not start in this browser. ${error?.message || error}`;
  throw error;
}

window.__citySim = {
  engine,
  state,
  switchScene: (id, options) => switchScene(id, options),
  setView: (viewId) => setView(viewId),
  setNight,
  get ready() { return state.ready; },
};

function t(key) {
  return UI[state.lang][key];
}

function fmtK(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(Math.round(n));
}

function showLoading(titleKey, stepKey, progress) {
  loading.classList.remove('is-done');
  loadingTitle.textContent = t(titleKey);
  loadingStep.textContent = t(stepKey);
  loadingBar.style.width = `${Math.max(6, Math.min(100, progress))}%`;
}

function hideLoading() {
  loading.classList.add('is-done');
}

function showToast(message) {
  toastEl.hidden = false;
  toastEl.textContent = message;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toastEl.hidden = true; }, 3600);
}

function detectTileMode() {
  const next = params.has('tile') || (window.innerWidth <= 600 && window.innerHeight <= 420);
  if (next !== state.tileMode) {
    state.tileMode = next;
    document.body.classList.toggle('tile-mode', next);
  }
}

function updateSelectLabels() {
  for (const scene of SCENES) {
    const option = citySelect.querySelector(`option[value="${scene.id}"]`);
    if (option) option.textContent = OPTION_LABELS[scene.id][state.lang === 'en' ? 0 : 1];
  }
  $('#group-architecture').label = SCENE_GROUPS.architecture[state.lang];
  $('#group-city').label = SCENE_GROUPS.city[state.lang];
}

function updateButtonTexts() {
  document.documentElement.lang = state.lang === 'en' ? 'en' : 'zh-CN';
  langToggle.textContent = state.lang === 'en' ? '中文' : 'EN';
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    node.textContent = t(key);
  });
  const nightLabel = $('#btnNight span');
  if (nightLabel) nightLabel.textContent = state.night ? t('day') : t('night');
}

function renderSceneTexts() {
  const config = current?.config || findScene(state.sceneId);
  const group = SCENE_GROUPS[config.group][state.lang];
  $('#sceneTitle').textContent = state.lang === 'en' ? config.name : config.nameZh;
  $('#sceneCategory').textContent = state.lang === 'en' ? config.place : config.placeZh;
  $('#infoGroup').textContent = group;
  $('#sceneDescription').textContent = state.lang === 'en' ? config.description : config.descriptionZh;
  updateLoadingTexts(config);
  renderViewChips(config);
  updateStats();
  updateSelectLabels();
  updateButtonTexts();
  citySelect.value = config.id;
}

function updateLoadingTexts(config) {
  const title = state.lang === 'en' ? `Loading ${config.name}…` : `正在加载${config.nameZh}…`;
  loadingTitle.textContent = title;
}

function renderViewChips(config) {
  viewBar.replaceChildren();
  const activeId = state.viewId || config.views[0].id;
  for (const view of config.views) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `view-chip${view.id === activeId ? ' is-active' : ''}`;
    button.textContent = state.lang === 'en' ? view.label : view.labelZh;
    button.addEventListener('click', () => setView(view.id));
    viewBar.appendChild(button);
  }
}

function updateStats() {
  const config = current?.config || findScene(state.sceneId);
  const statModel = $('#statModel');
  const statLife = $('#statLife');
  if (!statModel || !statLife) return;
  const lang = state.lang;
  if (config.kind === 'dubai' && current?.dubaiStats) {
    statModel.textContent = lang === 'en'
      ? `${current.dubaiStats.landmarks} ${t('landmarks')} · ${(current.dubaiStats.buildings / 1000).toFixed(1)}K ${t('massings')}`
      : `${current.dubaiStats.landmarks} 座${t('landmarks')} · ${(current.dubaiStats.buildings / 1000).toFixed(1)}K ${t('massings')}`;
  } else if (state.triangleCount) {
    statModel.textContent = `${fmtK(state.triangleCount)} ${t('tris')}`;
  } else {
    statModel.textContent = lang === 'en' ? 'GLTF 2.0 · meshopt' : 'GLTF 2.0 · meshopt';
  }
  statLife.textContent = `${state.pedsCount} ${t('walkers')} · ${state.treesCount} ${t('trees')}` +
    (state.vehicleCount ? ` · ${state.vehicleCount} ${t('cars')}` : '');
}

function countTriangles(root) {
  let tris = 0;
  root.traverse((obj) => {
    if (!obj.isMesh && !obj.isInstancedMesh) return;
    const geometry = obj.geometry;
    if (!geometry) return;
    const per = (geometry.index ? geometry.index.count : geometry.attributes.position ? geometry.attributes.position.count : 0) / 3;
    tris += per * (obj.isInstancedMesh ? obj.count : 1);
  });
  return Math.round(tris);
}

function clearCurrent() {
  if (!current) return;
  if (current.mixer) {
    current.mixer.stopAllAction();
    current.mixer = null;
  }
  if (current.trees) {
    current.trees.dispose();
    current.trees = null;
  }
  if (current.peds) {
    current.peds.dispose();
    current.peds = null;
  }
  if (current.vehicles) {
    current.vehicles.dispose();
    current.vehicles = null;
  }
  current.builtInCars = [];
  if (current.root) {
    engine.disposeRoot(current.root);
    current.root = null;
  }
}

async function switchScene(id, { keepView = false } = {}) {
  const config = findScene(id);
  const generation = ++state.generation;
  state.ready = false;
  window.__cityReady = false;
  window.__cityError = null;
  state.sceneId = config.id;
  state.viewId = keepView && params.get('view') ? params.get('view') : null;
  errorBox.hidden = true;
  state.pedsCount = 0;
  state.treesCount = 0;
  state.vehicleCount = 0;
  state.triangleCount = 0;
  state.dubaiStats = null;
  clearCurrent();
  current = { config, root: null, mixer: null, trees: null, peds: null, vehicles: null, builtInCars: [], dubaiStats: null };

  renderSceneTexts();
  engine.applyGround(config);
  engine.applyEnvironment(config, state.night);
  const view = config.views.find((v) => v.id === (state.viewId || params.get('view'))) || config.views[0];
  const maxDist = Math.max(...config.views.map((v) => Math.hypot(v.pos[0] - v.target[0], v.pos[1] - v.target[1], v.pos[2] - v.target[2])));
  engine.setViewLimits(config, maxDist);
  engine.applyView(view, true);
  engine.controls.autoRotate = state.orbit;
  showLoading('loadingTitle', 'loadingGeometry', 8);

  let result;
  try {
    result = await engine.loadScene(config, (progress) => {
      if (generation !== state.generation) return;
      loadingBar.style.width = `${Math.round(8 + progress * 78)}%`;
    });
  } catch (error) {
    if (generation !== state.generation) return;
    console.error(error);
    loading.classList.add('is-done');
    errorBox.hidden = false;
    errorBox.textContent = `${t('failed')} ${config.name} — ${error?.message || error}`;
    window.__cityError = String(error?.message || error);
    return;
  }
  if (generation !== state.generation) {
    engine.disposeRoot(result.group);
    return;
  }

  current.root = result.group;
  current.dubaiStats = result.stats && result.stats.landmarks ? result.stats : null;
  current.animations = result.animations || [];
  engine.scene.add(result.group);
  if (current.animations.length) {
    current.mixer = new THREE.AnimationMixer(result.group);
    for (const clip of current.animations) current.mixer.clipAction(clip).play();
  }
  // re-apply once materials are tracked for the night emissive boost
  engine.applyEnvironment(config, state.night);
  engine.refreshShadows();
  state.triangleCount = countTriangles(result.group);

  // ---- life layer: pedestrians + procedural vegetation ----
  loadingTitle.textContent = state.lang === 'en' ? `Bringing ${config.name} to life…` : `正在为${config.nameZh}点缀行人与植被…`;
  loadingStep.textContent = t('planting');
  loadingBar.style.width = '88%';

  const peds = new PedestrianCrowd(engine.scene);
  try {
    peds.load({ ...config.pedestrians, metersPerUnit: config.metersPerUnit }, 7);
    peds.setVisible(state.pedsOn);
  } catch (error) {
    console.warn('[CitySim] pedestrian layer failed', error);
  }
  current.peds = peds;
  state.pedsCount = peds.count;

  // ---- vehicles: procedural traffic or built-in animated fleet ----
  const traffic = new VehicleTraffic(engine.scene);
  current.vehicles = traffic;
  if (config.vehicles) {
    try {
      traffic.load({
        ...config.vehicles,
        groundY: config.vehicles.groundY ?? 0.02,
        metersPerUnit: config.metersPerUnit,
        seed: config.id.length + 11,
      }, state.night);
      traffic.setVisible(state.vehiclesOn);
      state.vehicleCount = traffic.count;
    } catch (error) {
      console.warn('[CitySim] vehicle layer failed', error);
    }
  }
  if (config.builtInVehicles) {
    current.builtInCars = [];
    result.group.traverse((obj) => {
      if (obj.name && obj.name.startsWith('MOTION__CAR')) current.builtInCars.push(obj);
    });
    setBuiltInCarsVisible(current.builtInCars, state.vehiclesOn);
    state.vehicleCount = Math.max(state.vehicleCount, current.builtInCars.length || config.builtInVehicles);
  }

  let spots = config.trees?.spots || [];
  if (config.trees?.useContextSpots && result.context) {
    const raw = (result.context.treeSpots || []).slice(0, config.trees.count || 16);
    spots = raw.map(([x, z], i) => ({
      x, z, y: 0.1,
      s: 0.9 + ((i * 37) % 23) / 100,
      rot: (i * 1.7) % (Math.PI * 2),
    }));
  }
  const trees = new TreeGarden(engine.scene);
  current.trees = trees;
  try {
    await trees.load({
      species: config.trees?.species || ['Date Palm'],
      variants: config.trees?.variants ?? 2,
      lodFactor: config.trees?.lodFactor ?? 0.3,
      spots,
      y: config.trees?.y ?? 0,
      metersPerUnit: config.metersPerUnit,
    });
  } catch (error) {
    console.warn('[CitySim] vegetation layer failed', error);
  }
  if (generation !== state.generation) return;
  trees.setVisible(state.treesOn);
  state.treesCount = trees.count;
  engine.refreshShadows();

  updateStats();
  renderSceneTexts();
  loadingBar.style.width = '100%';

  // let the composed frame settle for a couple of frames before revealing
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (generation !== state.generation) return;
  hideLoading();
  state.ready = true;
  window.__cityReady = true;
  setView(view.id, { immediate: true, silent: true });
}

function setBuiltInCarsVisible(cars, visible) {
  for (const node of cars) node.visible = !!visible;
}

function toggleVehicles() {
  state.vehiclesOn = !state.vehiclesOn;
  current?.vehicles?.setVisible(state.vehiclesOn);
  setBuiltInCarsVisible(current?.builtInCars || [], state.vehiclesOn);
  engine.refreshShadows();
  $('#btnVehicles').classList.toggle('is-on', state.vehiclesOn);
  $('#btnVehicles').setAttribute('aria-pressed', String(state.vehiclesOn));
}

function setView(viewId, options = {}) {
  if (!current?.config) return;
  const view = current.config.views.find((v) => v.id === viewId);
  if (!view) return;
  state.viewId = view.id;
  engine.applyView(view, !!options.immediate);
  viewBar.querySelectorAll('.view-chip').forEach((chip, index) => {
    const chipView = current.config.views[index];
    chip.classList.toggle('is-active', chipView?.id === view.id);
  });
}

function setNight(night) {
  state.night = !!night;
  if (current?.config) {
    engine.applyEnvironment(current.config, state.night);
    current.vehicles?.setNight(state.night);
    engine.refreshShadows();
  }
  $('#btnNight').classList.toggle('is-on', state.night);
  $('#btnNight').setAttribute('aria-pressed', String(state.night));
  updateButtonTexts();
}

function setOrbit(enabled) {
  state.orbit = !!enabled;
  engine.controls.autoRotate = state.orbit;
  $('#btnOrbit').classList.toggle('is-on', state.orbit);
  $('#btnOrbit').setAttribute('aria-pressed', String(state.orbit));
}

function togglePeds() {
  state.pedsOn = !state.pedsOn;
  current?.peds?.setVisible(state.pedsOn);
  $('#btnPeds').classList.toggle('is-on', state.pedsOn);
  $('#btnPeds').setAttribute('aria-pressed', String(state.pedsOn));
}

function toggleTrees() {
  state.treesOn = !state.treesOn;
  current?.trees?.setVisible(state.treesOn);
  engine.refreshShadows();
  $('#btnTrees').classList.toggle('is-on', state.treesOn);
  $('#btnTrees').setAttribute('aria-pressed', String(state.treesOn));
}

function bindUI() {
  citySelect.addEventListener('change', () => switchScene(citySelect.value));
  langToggle.addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'zh' : 'en';
    renderSceneTexts();
  });
  $('#btnPeds').addEventListener('click', togglePeds);
  $('#btnTrees').addEventListener('click', toggleTrees);
  $('#btnVehicles').addEventListener('click', toggleVehicles);
  $('#btnNight').addEventListener('click', () => setNight(!state.night));
  $('#btnOrbit').addEventListener('click', () => setOrbit(!state.orbit));
  $('#btnReset').addEventListener('click', () => {
    if (!current?.config) return;
    setView(current.config.views[0].id);
  });
  engine.controls.addEventListener('start', () => {
    if (state.orbit) setOrbit(false);
  });
  window.addEventListener('resize', detectTileMode);
}

function bindKeys() {
  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
    if (event.key === 'n' || event.key === 'N') setNight(!state.night);
    if (event.key === 'p' || event.key === 'P') togglePeds();
    if (event.key === 't' || event.key === 'T') toggleTrees();
    if (event.key === 'v' || event.key === 'V') toggleVehicles();
    if (event.key === 'r' || event.key === 'R') { if (current?.config) setView(current.config.views[0].id); }
    if (event.key === ' ') {
      event.preventDefault();
      setOrbit(!state.orbit);
    }
  });
}

function startLoop() {
  let elapsed = 0;
  let last = performance.now();
  engine.onFrame = (_, dt) => {
    elapsed += dt;
    const c = current;
    if (c?.mixer) c.mixer.update(dt);
    if (c?.trees) c.trees.update(elapsed);
    if (c?.peds) c.peds.update(elapsed);
    if (c?.vehicles) c.vehicles.update(elapsed);
  };
  let firstFrames = 0;
  const tick = () => {
    requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    engine.update(dt);
    firstFrames++;
    if (firstFrames === 3) {
      requestAnimationFrame(() => {
        if (state.ready) document.body.classList.add('rendered');
      });
    }
  };
  tick();
}

function boot() {
  detectTileMode();
  bindUI();
  bindKeys();
  state.orbit = state.orbit || (state.tileMode && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  $('#btnPeds').classList.toggle('is-on', state.pedsOn);
  $('#btnPeds').setAttribute('aria-pressed', String(state.pedsOn));
  $('#btnTrees').classList.toggle('is-on', state.treesOn);
  $('#btnTrees').setAttribute('aria-pressed', String(state.treesOn));
  $('#btnVehicles').classList.toggle('is-on', state.vehiclesOn);
  $('#btnVehicles').setAttribute('aria-pressed', String(state.vehiclesOn));
  $('#btnOrbit').classList.toggle('is-on', state.orbit);
  $('#btnOrbit').setAttribute('aria-pressed', String(state.orbit));
  updateButtonTexts();
  startLoop();
  const initial = findScene(state.sceneId);
  if (params.get('view')) state.viewId = params.get('view');
  switchScene(initial.id).catch((error) => {
    console.error(error);
    errorBox.hidden = false;
    errorBox.textContent = String(error?.message || error);
  });
}

boot();
