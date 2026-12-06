// Color theme registry and application.
//
// A theme controls two layers:
//   1. The DOM palette — CSS custom properties defined per [data-theme] in
//      styles.css; switching sets <html data-theme="..."> and the whole page
//      re-colors instantly.
//   2. The 3D scene — sky, fog, sun and streetlight ambience, applied through
//      the runtime when available. Themes double as time-of-day presets:
//      daylight / dusk / night position the sun accordingly.
//
// The active theme persists in localStorage and can be forced with ?theme=<id>
// (used by the capture pipeline for themed screenshots).

export const THEMES = {
  daylight: {
    label: 'Daylight',
    scene: {
      skyTop: '#5d9bd8',
      skyHorizon: '#cfe4f2',
      fog: '#cfe4f2',
      fogDensity: 0.0003,
      hemiSky: '#bcd8ff',
      hemiGround: '#8a9077',
      hemiIntensity: 0.85,
      sunColor: '#fff3e0',
      sunIntensity: 2.6,
      sunElevation: 52,
      sunAzimuth: 315,
      ambient: '#b8c8d8',
      ambientIntensity: 0.25,
      night: false,
      ground: '#8ba86b',
    },
  },
  dusk: {
    label: 'Golden Dusk',
    scene: {
      skyTop: '#3d2f63',
      skyHorizon: '#f2955e',
      fog: '#c97f5a',
      fogDensity: 0.0004,
      hemiSky: '#e8b088',
      hemiGround: '#4a3a52',
      hemiIntensity: 0.6,
      sunColor: '#ffb066',
      sunIntensity: 1.8,
      sunElevation: 12,
      sunAzimuth: 285,
      ambient: '#8a6a8f',
      ambientIntensity: 0.3,
      night: false,
      ground: '#6d7a54',
    },
  },
  night: {
    label: 'Neon Night',
    scene: {
      skyTop: '#060a18',
      skyHorizon: '#12203a',
      fog: '#0b1526',
      fogDensity: 0.00045,
      hemiSky: '#22335a',
      hemiGround: '#0c1220',
      hemiIntensity: 0.35,
      sunColor: '#7d9cc9',
      sunIntensity: 0.35,
      sunElevation: 30,
      sunAzimuth: 250,
      ambient: '#2a3a5c',
      ambientIntensity: 0.22,
      night: true,
      ground: '#3a4a3c',
    },
  },
  blueprint: {
    label: 'Blueprint',
    scene: {
      skyTop: '#123a63',
      skyHorizon: '#2f6ba0',
      fog: '#275b8d',
      fogDensity: 0.00035,
      hemiSky: '#7fb4e0',
      hemiGround: '#1c3c5c',
      hemiIntensity: 0.8,
      sunColor: '#eaf6ff',
      sunIntensity: 1.9,
      sunElevation: 45,
      sunAzimuth: 300,
      ambient: '#5f8ab5',
      ambientIntensity: 0.35,
      night: false,
      ground: '#3f6d8f',
    },
  },
  synthwave: {
    label: 'Synthwave',
    scene: {
      skyTop: '#1a0b34',
      skyHorizon: '#ff5f9e',
      fog: '#4a1e5e',
      fogDensity: 0.0004,
      hemiSky: '#e08ae0',
      hemiGround: '#2a0f45',
      hemiIntensity: 0.6,
      sunColor: '#ffb0e8',
      sunIntensity: 1.6,
      sunElevation: 18,
      sunAzimuth: 270,
      ambient: '#7a3fa8',
      ambientIntensity: 0.4,
      night: true,
      ground: '#5a2a6e',
    },
  },
};

export const DEFAULT_THEME = 'daylight';
const STORAGE_KEY = 'city-online.theme';

let active = DEFAULT_THEME;
let applyScene = null; // registered by scene.js — themes steer sky/sun/fog

export function initThemes(onApplyScene) {
  applyScene = onApplyScene;

  const params = new URLSearchParams(location.search);
  let requested = params.get('theme');
  if (!requested || !THEMES[requested]) {
    try {
      requested = localStorage.getItem(STORAGE_KEY) || DEFAULT_THEME;
    } catch {
      requested = DEFAULT_THEME;
    }
  }
  setTheme(requested, { persist: params.get('theme') === null });
}

export function setTheme(id, { persist = true } = {}) {
  if (!THEMES[id]) id = DEFAULT_THEME;
  active = id;
  document.documentElement.setAttribute('data-theme', id);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* storage unavailable — session-only theme */
    }
  }
  if (applyScene) applyScene(id, THEMES[id].scene);
}

export function getTheme() {
  return active;
}

export function getThemeScene(id = active) {
  return THEMES[id].scene;
}
