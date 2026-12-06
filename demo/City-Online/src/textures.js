// Procedural canvas textures — every material in the city is generated at
// runtime, so the demo ships zero binary assets and stays fully offline.
//
// Facades come in pairs: a lit daytime map and an emissive night map (windows
// glow once the theme reports `night: true`). Road textures tile along the
// ribbon length; the caller scales V by arc length.

import * as THREE from 'three';
import { rng, rngRange } from './random.js';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function canvasTexture(canvas, { repeat = [1, 1], srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- facades

// One "cell" = one floor of windows. Tiled by wall UVs (1 unit = 3 m ≈ 1 floor,
// 1 unit horizontal ≈ 3 m ≈ 2 window bays).
export function facadeTexture({ base = '#c9c2b4', frame = '#4a4d55', glass = '#7e99b5', seed = 7 } = {}) {
  const day = makeCanvas(128, 64);
  const night = makeCanvas(128, 64);

  const d = day.getContext('2d');
  const n = night.getContext('2d');

  d.fillStyle = base;
  d.fillRect(0, 0, 128, 64);
  n.fillStyle = '#0c0f16';
  n.fillRect(0, 0, 128, 64);

  // subtle wall grain
  for (let i = 0; i < 260; i++) {
    d.fillStyle = `rgba(0,0,0,${rng() * 0.05})`;
    d.fillRect(rng() * 128, rng() * 64, 2, 2);
  }

  const bays = [
    [10, 12, 22, 26],
    [40, 12, 22, 26],
    [70, 12, 22, 26],
    [100, 12, 22, 26],
  ];
  for (const [x, y, w, h] of bays) {
    d.fillStyle = frame;
    d.fillRect(x - 2, y - 2, w + 4, h + 4);
    d.fillStyle = glass;
    d.fillRect(x, y, w, h);
    // glass sheen
    d.fillStyle = 'rgba(255,255,255,0.16)';
    d.fillRect(x, y, w, h * 0.35);

    const lit = rng() > 0.38; // some windows stay dark at night
    n.fillStyle = frame;
    n.fillRect(x - 2, y - 2, w + 4, h + 4);
    n.fillStyle = lit ? (rng() > 0.5 ? '#ffd98a' : '#ffedbe') : '#141821';
    n.fillRect(x, y, w, h);
  }
  // floor separator
  d.fillStyle = 'rgba(0,0,0,0.18)';
  d.fillRect(0, 48, 128, 5);

  return { map: canvasTexture(day), emissiveMap: canvasTexture(night) };
}

export const FACADES = {};

export function initFacades() {
  const defs = {
    residential: { base: '#d8cdb8', glass: '#8aa3b8', seed: 11 },
    commercial: { base: '#aeb6bd', glass: '#6f93b5', seed: 23 },
    industrial: { base: '#b6ada0', glass: '#93a08f', seed: 31 },
    tower: { base: '#9fb2c4', glass: '#5f8ec0', seed: 43 },
    house: { base: '#cdbfa8', glass: '#7e99b5', seed: 57 },
  };
  for (const [k, v] of Object.entries(defs)) FACADES[k] = facadeTexture(v);
  return FACADES;
}

// ---------------------------------------------------------------- roads

// 128 px across the road width; tiles along length.
export function roadTexture({ lanes = 2, asphalt = '#3b3f45', edge = '#e8e4da', highway = false } = {}) {
  const canvas = makeCanvas(128, 256);
  const g = canvas.getContext('2d');

  g.fillStyle = asphalt;
  g.fillRect(0, 0, 128, 256);

  // asphalt grain
  for (let i = 0; i < 900; i++) {
    const v = rng();
    g.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.08})` : `rgba(0,0,0,${v * 0.14})`;
    g.fillRect(rng() * 128, rng() * 256, 2, 2);
  }

  // edge lines
  if (lanes > 0) {
    g.fillStyle = edge;
    g.globalAlpha = 0.85;
    g.fillRect(5, 0, 3, 256);
    g.fillRect(120, 0, 3, 256);
    g.globalAlpha = 1;
  }

  // center line(s)
  const dashH = 22;
  const gap = 18;
  if (lanes > 0 && highway) {
    // twin solid separators in the middle
    g.fillStyle = edge;
    g.fillRect(61, 0, 2, 256);
    g.fillRect(65, 0, 2, 256);
  } else if (lanes >= 2) {
    // dashed center
    g.fillStyle = edge;
    for (let y = 0; y < 256; y += dashH + gap) g.fillRect(62, y, 3, dashH);
  }
  // avenue: one extra dashed lane split per direction
  if (lanes >= 4) {
    g.fillStyle = 'rgba(232,228,218,0.7)';
    for (let y = 10; y < 256; y += dashH + gap) {
      g.fillRect(32, y, 3, dashH);
      g.fillRect(93, y, 3, dashH);
    }
  }

  // crosswalk band at the tiling seam helps intersections read as such
  if (lanes > 0) {
    g.fillStyle = 'rgba(232,228,218,0.65)';
    for (let x = 12; x < 116; x += 16) g.fillRect(x, 244, 9, 12);
  }

  return canvasTexture(canvas);
}

export const ROAD_TEXTURES = {};

export function initRoadTextures() {
  ROAD_TEXTURES.street = roadTexture({ lanes: 2 });
  ROAD_TEXTURES.avenue = roadTexture({ lanes: 4 });
  ROAD_TEXTURES.highway = roadTexture({ lanes: 4, highway: true, asphalt: '#33373d' });
  ROAD_TEXTURES.plain = roadTexture({ lanes: 0, asphalt: '#3b3f45' });
  return ROAD_TEXTURES;
}

// ---------------------------------------------------------------- ground

export function grassTexture({ base = '#7d9c5e', noise = 0.1 } = {}) {
  const canvas = makeCanvas(256, 256);
  const g = canvas.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const v = rng();
    g.fillStyle =
      v > 0.6
        ? `rgba(255,255,210,${(v - 0.6) * noise})`
        : `rgba(20,60,10,${v * noise * 1.4})`;
    g.fillRect(rng() * 256, rng() * 256, 3, 3);
  }
  return canvasTexture(canvas, { repeat: [90, 90] });
}

export function sidewalkTexture() {
  const canvas = makeCanvas(128, 128);
  const g = canvas.getContext('2d');
  g.fillStyle = '#a8a49b';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.stroke();
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(0,0,0,${rng() * 0.06})`;
    g.fillRect(rng() * 128, rng() * 128, 2, 2);
  }
  return canvasTexture(canvas, { repeat: [4, 4] });
}

export function waterTexture() {
  const canvas = makeCanvas(256, 256);
  const g = canvas.getContext('2d');
  g.fillStyle = '#33608c';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = `rgba(255,255,255,${rngRange(0.04, 0.12)})`;
    g.lineWidth = rngRange(1, 2.4);
    const y = rng() * 256;
    g.beginPath();
    g.moveTo(rng() * 256, y);
    g.bezierCurveTo(rng() * 256, y + rngRange(-8, 8), rng() * 256, y + rngRange(-8, 8), rng() * 256, y);
    g.stroke();
  }
  return canvasTexture(canvas, { repeat: [8, 8] });
}
