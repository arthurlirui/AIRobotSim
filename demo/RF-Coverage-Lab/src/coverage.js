// RF Coverage Lab — ground-coverage sampler.
// Paints an RSRP heatmap (or a per-gNB best-server map) into a 2-D canvas
// that doubles as the ground texture. Pure data in → pixels out; Node can
// import this to assert numbers without a browser.

import {
  pathLossDb,
  blocked,
  segmentRectEntry,
  thermalNoiseDbm,
} from "./channel.js";

export const MAP_RES = 256;
/** RSRP colour scale endpoints (dBm). */
export const RSRP_MIN = -135;
export const RSRP_MAX = -60;

/** Single-pixel best-server evaluation: strongest RSRP wins, NLOS penalised. */
export function samplePoint(tech, txPowerDbm, stations, buildings, x, z, rxH) {
  let best = -Infinity;
  let bestIdx = -1;
  let bestLos = true;
  for (let s = 0; s < stations.length; s++) {
    const bs = stations[s];
    const dist = Math.hypot(x - bs.x, z - bs.z);
    const los = !blocked(bs, { x, z, h: rxH }, buildings);
    const pl = pathLossDb(tech, dist, los);
    const radio = { ...tech.radio, txPowerDbm };
    const rsrp = radio.txPowerDbm + radio.txGainDbi + radio.rxGainDbi - pl;
    if (rsrp > best) {
      best = rsrp;
      bestIdx = s;
      bestLos = los;
    }
  }
  return { rsrpDbm: best, serverIdx: bestIdx, los: bestLos };
}

/**
 * Render the coverage map into `ctx` (MAP_RES × MAP_RES).
 * mode "heat": RSRP gradient; mode "server": hue per gNB, dimmed by margin.
 * Returns { covered, samples, meanSnrDb } for tests — `covered` counts pixels
 * with a usable link (SNR > 0 dB), `meanSnrDb` is the map-average best-server
 * SNR (clamped at −30 dB per pixel), which separates technologies even when
 * the binary coverage saturates.
 */
export function renderCoverage(ctx, { tech, txPowerDbm, stations, buildings, mode, groundSize, rxH }) {
  const img = ctx.createImageData(MAP_RES, MAP_RES);
  const data = img.data;
  const noiseDbm = thermalNoiseDbm(tech.radio);
  let covered = 0;
  let snrSum = 0;

  for (let py = 0; py < MAP_RES; py++) {
    const z = -groundSize / 2 + ((py + 0.5) / MAP_RES) * groundSize;
    for (let px = 0; px < MAP_RES; px++) {
      const x = -groundSize / 2 + ((px + 0.5) / MAP_RES) * groundSize;
      const r = samplePoint(tech, txPowerDbm, stations, buildings, x, z, rxH);

      const o = (py * MAP_RES + px) * 4;
      let R;
      let G;
      let B;
      if (r.serverIdx < 0) {
        R = G = B = 6;
      } else if (mode === "server") {
        // hue per station, brightness by RSRP margin
        const hues = [[56, 189, 248], [163, 230, 53], [232, 121, 249]]; // cyan / lime / magenta
        const [hr, hg, hb] = hues[r.serverIdx % hues.length];
        const t = Math.max(0, Math.min(1, (r.rsrpDbm - RSRP_MIN) / (RSRP_MAX - RSRP_MIN)));
        const dim = r.los ? 0.25 + 0.75 * t : 0.12 + 0.3 * t;
        R = hr * dim;
        G = hg * dim;
        B = hb * dim;
      } else {
        // heat: deep navy → blue → cyan → green → yellow
        const t = Math.max(0, Math.min(1, (r.rsrpDbm - RSRP_MIN) / (RSRP_MAX - RSRP_MIN)));
        if (t < 0.25) {
          const u = t / 0.25;
          R = 8 + u * 4;
          G = 8 + u * 40;
          B = 30 + u * 160;
        } else if (t < 0.5) {
          const u = (t - 0.25) / 0.25;
          R = 12 + u * 30;
          G = 48 + u * 160;
          B = 190 - u * 60;
        } else if (t < 0.75) {
          const u = (t - 0.5) / 0.25;
          R = 42 + u * 60;
          G = 208 - u * 10;
          B = 130 - u * 125;
        } else {
          const u = (t - 0.75) / 0.25;
          R = 102 + u * 150;
          G = 198 - u * 40;
          B = 5 + u * 20;
        }
        // outline NLOS holes with a red tint so blockage reads instantly
        if (!r.los) {
          R = R * 0.6 + 90;
          G *= 0.35;
          B *= 0.4;
        }
      }
      data[o] = R;
      data[o + 1] = G;
      data[o + 2] = B;
      data[o + 3] = 255;
      // link metrics per pixel: SNR = RSRP − noise (both gain/NF inclusive)
      const snr = r.serverIdx < 0 ? -30 : Math.max(-30, r.rsrpDbm - noiseDbm);
      snrSum += snr;
      if (snr > 0) covered++;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    covered,
    samples: MAP_RES * MAP_RES,
    meanSnrDb: snrSum / (MAP_RES * MAP_RES),
  };
}

/** World (x,z) → map pixel for telemetry overlays. */
export function worldToPixel(x, z, groundSize) {
  return {
    px: Math.round(((x + groundSize / 2) / groundSize) * MAP_RES),
    py: Math.round(((z + groundSize / 2) / groundSize) * MAP_RES),
  };
}
