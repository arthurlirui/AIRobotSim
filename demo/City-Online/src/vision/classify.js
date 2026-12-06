// Per-pixel classification of an orthophoto into semantic masks:
// vegetation (ExG index), road (low saturation / mid-high value), shadow
// (dark, desaturated — feeds building-height estimation), water (dark blue)
// and the building-candidate remainder. All thresholds are user-tunable.

import { makeImageData } from './raster.js';

export const MASK = {
  GROUND: 0,
  VEGETATION: 1,
  ROAD: 2,
  BUILDING: 3,
  SHADOW: 4,
  WATER: 5,
};

export function classify(imageData, params) {
  const { data, width, height } = imageData;
  const {
    vegThreshold = 0.24, // ExG above this → vegetation
    roadSensitivity = 0.16, // saturation below this + bright enough → road
    shadowValue = 0.32, // value below this + low sat → shadow
  } = params;

  const labels = new Uint8Array(width * height);
  const exg = new Float32Array(width * height);

  for (let i = 0, p = 0; i < labels.length; i++, p += 4) {
    const r = data[p] / 255;
    const g = data[p + 1] / 255;
    const b = data[p + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const v = max;
    const s = max > 0.001 ? (max - min) / max : 0;
    const e = 2 * g - r - b;
    exg[i] = e;

    if (e > vegThreshold) {
      labels[i] = MASK.VEGETATION;
    } else if (v < shadowValue && s < 0.45) {
      labels[i] = MASK.SHADOW;
    } else if (b > r + 0.08 && b > g + 0.04 && v < 0.62) {
      labels[i] = MASK.WATER;
    } else if (s < roadSensitivity && v > 0.3 && v < 0.52) {
      // roads are dark-ish asphalt; brighter low-sat pixels are concrete roofs
      labels[i] = MASK.ROAD;
    } else {
      labels[i] = MASK.BUILDING; // candidate — filtered by morphology later
    }
  }

  return { labels, exg, width, height };
}

// Binary masks by class, for the morphology/vector stages.
export function masksFromClassification(cls) {
  const { labels, width, height } = cls;
  const mk = (test) => {
    const m = new Uint8Array(labels.length);
    for (let i = 0; i < labels.length; i++) m[i] = test(labels[i]) ? 1 : 0;
    return m;
  };
  return {
    vegetation: mk((l) => l === MASK.VEGETATION),
    road: mk((l) => l === MASK.ROAD),
    building: mk((l) => l === MASK.BUILDING),
    shadow: mk((l) => l === MASK.SHADOW),
    water: mk((l) => l === MASK.WATER),
  };
}

// Colorized classification preview.
export function classificationPreview(cls) {
  const { labels, width, height } = cls;
  const COLORS = {
    [MASK.GROUND]: [60, 62, 68],
    [MASK.VEGETATION]: [66, 140, 72],
    [MASK.ROAD]: [156, 162, 176],
    [MASK.BUILDING]: [224, 149, 72],
    [MASK.SHADOW]: [24, 26, 34],
    [MASK.WATER]: [64, 108, 176],
  };
  const out = makeImageData(width, height);
  const d = out.data;
  for (let i = 0, p = 0; i < labels.length; i++, p += 4) {
    const c = COLORS[labels[i]];
    d[p] = c[0];
    d[p + 1] = c[1];
    d[p + 2] = c[2];
    d[p + 3] = 255;
  }
  return out;
}
