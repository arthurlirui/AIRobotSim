// Color theme registry and application.
//
// A theme controls two layers:
//   1. The DOM palette — CSS custom properties defined per [data-theme] in
//      styles.css; switching sets <html data-theme="..."> and the whole page
//      re-colors instantly.
//   2. The 3D scene — background, fog, ground, grid and light tints, applied
//      through the runtime when available (the grid is rebuilt because its
//      vertex colors are baked at construction).
//
// The active theme persists in localStorage and can be forced with ?theme=<id>
// (used by the capture pipeline for themed screenshots).

import * as THREE from 'three';

export const THEMES = {
  industrial: {
    label: 'Midnight Cyan',
    scene: {
      background: '#0b1220', deep: '#08111e', ground: '#111b2b',
      gridCenter: '#287e91', grid: '#243247',
      hemiSky: '#d7edff', hemiGround: '#25344a', key: '#f1f7ff', fill: '#7bd9ef',
    },
  },
  amber: {
    label: 'Graphite Amber',
    scene: {
      background: '#141009', deep: '#0e0b06', ground: '#1d1812',
      gridCenter: '#a2743d', grid: '#2e2718',
      hemiSky: '#ffe9cf', hemiGround: '#2e2620', key: '#fff1dc', fill: '#d9a45f',
    },
  },
  mint: {
    label: 'Lab Mint',
    scene: {
      background: '#081410', deep: '#050e0b', ground: '#0f201a',
      gridCenter: '#2e8c6d', grid: '#1e3329',
      hemiSky: '#e0f5e9', hemiGround: '#1f332a', key: '#f0fff5', fill: '#74d9a8',
    },
  },
  synthwave: {
    label: 'Synthwave',
    scene: {
      background: '#130a20', deep: '#0d0617', ground: '#1b1030',
      gridCenter: '#c45fd9', grid: '#2c1a45',
      hemiSky: '#f0d8ff', hemiGround: '#2a1840', key: '#ffeaff', fill: '#d874f0',
    },
  },
  paper: {
    label: 'Paper Light',
    scene: {
      background: '#e9eef4', deep: '#dfe6ee', ground: '#d3dce5',
      gridCenter: '#7f9cb3', grid: '#c2cfdc',
      hemiSky: '#ffffff', hemiGround: '#aeb9c6', key: '#fffdf8', fill: '#cfe0ea',
    },
  },
};

export const DEFAULT_THEME = 'industrial';
const STORAGE_KEY = 'robot-arm-simulator.theme';

export function normalizeTheme(name) {
  return THEMES[name] ? name : DEFAULT_THEME;
}

export function getStoredTheme() {
  const fromUrl = new URLSearchParams(window.location.search).get('theme');
  if (fromUrl) return normalizeTheme(fromUrl);
  try {
    return normalizeTheme(localStorage.getItem(STORAGE_KEY));
  } catch (_) {
    return DEFAULT_THEME;
  }
}

function applyThemeToScene(runtime, palette) {
  if (!runtime?.scene) return;
  const { scene } = runtime;

  scene.background = new THREE.Color(palette.background);
  if (scene.fog) scene.fog.color.set(palette.background);

  const ground = scene.getObjectByName('Ground');
  if (ground) ground.material.color.set(palette.ground);

  // GridHelper bakes vertex colors at construction — rebuild it per theme.
  const grid = scene.getObjectByName('World Grid');
  if (grid) {
    const { position } = grid;
    grid.parent.remove(grid);
    grid.geometry.dispose();
    grid.material.dispose();
    const next = new THREE.GridHelper(80, 80, palette.gridCenter, palette.grid);
    next.name = 'World Grid';
    next.position.copy(position);
    next.material.transparent = true;
    next.material.opacity = 0.62;
    scene.add(next);
  }

  const lights = scene.children.filter((child) => child.isLight);
  const hemisphere = lights.find((light) => light.isHemisphereLight);
  if (hemisphere) {
    hemisphere.color.set(palette.hemiSky);
    hemisphere.groundColor.set(palette.hemiGround);
  }
  const directionals = lights.filter((light) => light.isDirectionalLight);
  if (directionals[0]) directionals[0].color.set(palette.key);
  if (directionals[1]) directionals[1].color.set(palette.fill);

  runtime.robotSensors?.cameraRenderer?.setClearColor?.(palette.deep);
  runtime.renderer?.render?.(scene, runtime.camera);
}

export function applyTheme(name, { runtime = null, persist = true } = {}) {
  const theme = normalizeTheme(name);
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try { localStorage.setItem(STORAGE_KEY, theme); } catch (_) { /* storage unavailable */ }
  }
  applyThemeToScene(runtime, THEMES[theme].scene);
  return theme;
}

// Populate and wire the topbar theme dropdown. Returns the applied theme id.
export function attachThemeSelect(runtime) {
  const select = document.getElementById('theme-select');
  if (!select) return getStoredTheme();

  select.innerHTML = '';
  for (const [id, theme] of Object.entries(THEMES)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = theme.label;
    select.append(option);
  }
  select.value = getStoredTheme();
  select.addEventListener('change', () => applyTheme(select.value, { runtime }));

  return applyTheme(select.value, { runtime, persist: false });
}
