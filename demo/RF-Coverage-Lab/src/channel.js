// RF Coverage Lab — channel & link-budget models, ported 1:1 from the
// simulation kernel (comm/channel/statistical.py, comm/channel/thz.py,
// comm/phy/link_budget.py). Pure functions, no DOM/three.js — the headless
// test imports this file directly in Node and asserts the same numbers the
// Python kernel produces.

export const SPEED_OF_LIGHT = 2.99792458e8; // m/s
export const K_BOLTZMANN = 1.380649e-23; // J/K

// ---------------------------------------------------------------------------
// Path-loss models (all return path LOSS in dB, positive)
// ---------------------------------------------------------------------------

/** Friis free-space path loss. PL(dB) = 20·log10(4πdf/c) — comm/ FreeSpaceChannel. */
export function fsplDb(distanceM, carrierHz) {
  if (distanceM <= 0) return 0;
  const wavelength = SPEED_OF_LIGHT / carrierHz;
  return 20 * Math.log10((4 * Math.PI * distanceM) / wavelength);
}

/**
 * 3GPP TR 38.901 close-in (CI) model, LoS anchor — comm/ NRChannel.
 * PL_CI(d) = 32.4 + 10·n·log10(d[m]) + 20·log10(f[GHz])
 */
export function ciPlDb(distanceM, carrierHz, exponent = 2.0) {
  if (distanceM <= 0) return 0;
  const fGHz = carrierHz / 1e9;
  return 32.4 + 10 * exponent * Math.log10(distanceM) + 20 * Math.log10(fGHz);
}

/** Oxygen absorption (dB/km) near mmWave windows — comm/ MmWaveChannel table. */
const MMWAVE_O2_DB_PER_KM = new Map([
  [28e9, 0.1],
  [60e9, 15.0], // the O2 absorption peak — the demo's favourite teachable moment
  [73e9, 0.3],
]);

export function mmWaveO2DbPerKm(carrierHz) {
  let bestHz = null;
  let bestAbs = 0;
  for (const [hz, abs] of MMWAVE_O2_DB_PER_KM) {
    if (bestHz === null || Math.abs(hz - carrierHz) < Math.abs(bestHz - carrierHz)) {
      bestHz = hz;
      bestAbs = abs;
    }
  }
  // Only apply the tabulated value within ±20 % of the band, like the kernel.
  return Math.abs(carrierHz - bestHz) < 0.2 * bestHz ? bestAbs : 0.1;
}

/** Molecular absorption coefficients (dB/m) at THz window centres — comm/ THzChannel (ITU-R P.676 / Akyildiz). */
const THZ_ABSORPTION_DB_PER_M = [
  [100e9, 0.02],
  [200e9, 0.08],
  [300e9, 0.3],
  [350e9, 5.0], // water line
  [410e9, 0.5],
  [670e9, 40.0], // strong water line
  [850e9, 1.2],
  [1.0e12, 10.0],
];

/** Linear interpolation in log-frequency space, identical to the kernel. */
export function thzAbsorptionDbPerM(carrierHz) {
  const t = THZ_ABSORPTION_DB_PER_M;
  if (carrierHz <= t[0][0]) return t[0][1];
  if (carrierHz >= t[t.length - 1][0]) return t[t.length - 1][1];
  for (let i = 0; i < t.length - 1; i++) {
    const [f0, a0] = t[i];
    const [f1, a1] = t[i + 1];
    if (f0 <= carrierHz && carrierHz <= f1) {
      const frac =
        (Math.log10(carrierHz) - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0));
      return a0 * (1 - frac) + a1 * frac;
    }
  }
  return 0.1;
}

// ---------------------------------------------------------------------------
// Technology presets — frequencies, exponents, NLOS behaviour and radios all
// mirror the kernel defaults (NRChannel / MmWaveChannel / THzChannel).
// ---------------------------------------------------------------------------

export const TECHNOLOGIES = {
  nr: {
    id: "nr",
    label: "5G NR 3.5 GHz",
    carrierHz: 3.5e9,
    losExponent: 2.0,
    nlosPenaltyDb: 20.0, // comm/ LogDistanceChannel default hook
    shadowingStdDb: 4.0,
    absorptionDbPerKm: 0,
    radio: {
      txPowerDbm: 43, // macro cell
      txGainDbi: 17, // sector antenna
      rxGainDbi: 0,
      noiseFigureDb: 7,
      bandwidthHz: 100e6,
      temperatureK: 290,
    },
  },
  mmwave28: {
    id: "mmwave28",
    label: "mmWave 28 GHz",
    carrierHz: 28e9,
    losExponent: 2.0,
    nlosPenaltyDb: 30.0, // comm/ MmWaveChannel default
    shadowingStdDb: 5.2,
    absorptionDbPerKm: mmWaveO2DbPerKm(28e9),
    radio: {
      txPowerDbm: 37,
      txGainDbi: 24, // beamforming array
      rxGainDbi: 15,
      noiseFigureDb: 10,
      bandwidthHz: 400e6,
      temperatureK: 290,
    },
  },
  mmwave60: {
    id: "mmwave60",
    label: "mmWave 60 GHz",
    carrierHz: 60e9,
    losExponent: 2.0,
    nlosPenaltyDb: 30.0,
    shadowingStdDb: 5.2,
    absorptionDbPerKm: mmWaveO2DbPerKm(60e9), // 15 dB/km O2 peak
    radio: {
      txPowerDbm: 35,
      txGainDbi: 24,
      rxGainDbi: 15,
      noiseFigureDb: 10,
      bandwidthHz: 400e6,
      temperatureK: 290,
    },
  },
  thz: {
    id: "thz",
    label: "THz 140 GHz",
    carrierHz: 140e9,
    losExponent: 2.0,
    nlosPenaltyDb: 40.0, // LoS-dominant: surfaces rough at THz wavelengths
    shadowingStdDb: 1.0, // comm/ THzChannel default
    absorptionDbPerM: thzAbsorptionDbPerM(140e9), // ≈0.029 dB/m
    radio: {
      txPowerDbm: 30,
      txGainDbi: 27, // pencil beams
      rxGainDbi: 20,
      noiseFigureDb: 12,
      bandwidthHz: 2e9,
      temperatureK: 290,
    },
  },
};

/**
 * Path loss for a link under a technology preset.
 * LoS: CI (or Friis+absorption for THz, per the kernel) ·
 * NLOS: + the technology's blockage penalty.
 */
export function pathLossDb(tech, distanceM, los) {
  let pl;
  if (tech.absorptionDbPerM) {
    // THz branch: FSPL + molecular absorption (Beer–Lambert), as in THzChannel.
    pl = fsplDb(distanceM, tech.carrierHz) + tech.absorptionDbPerM * distanceM;
  } else {
    pl = ciPlDb(distanceM, tech.carrierHz, tech.losExponent);
    if (tech.absorptionDbPerKm) pl += (tech.absorptionDbPerKm * distanceM) / 1000;
  }
  if (!los) pl += tech.nlosPenaltyDb;
  return pl;
}

// ---------------------------------------------------------------------------
// Link budget — comm/phy/link_budget.py, verbatim
// ---------------------------------------------------------------------------

/** Receiver thermal noise N = k·T·B (dBm, includes noise figure). */
export function thermalNoiseDbm(radio) {
  const noiseW = K_BOLTZMANN * radio.temperatureK * radio.bandwidthHz;
  return 10 * Math.log10(noiseW / 1e-3) + radio.noiseFigureDb;
}

/** SNR(dB) = Pt + Gt + Gr − PL − N. */
export function snrDb(pathGainDb, radio) {
  const rxPowerDbm =
    radio.txPowerDbm + radio.txGainDbi + radio.rxGainDbi + pathGainDb;
  return rxPowerDbm - thermalNoiseDbm(radio);
}

/** Shannon–Hartley capacity in bits/s. */
export function shannonCapacityBps(snrDbValue, bandwidthHz) {
  if (!Number.isFinite(snrDbValue)) return 0;
  const snrLin = 10 ** (snrDbValue / 10);
  if (snrLin <= 0) return 0;
  return bandwidthHz * Math.log2(1 + snrLin);
}

/**
 * Full link evaluation between one base station and one receiver.
 * Returns { distanceM, los, plDb, rsrpDbm, snrDb, capacityBps }.
 */
export function evaluateLink(tech, txPowerDbm, bs, rx, buildings) {
  const dx = rx.x - bs.x;
  const dz = rx.z - bs.z;
  const distanceM = Math.hypot(dx, dz);
  const los = !blocked(bs, rx, buildings);
  const pl = pathLossDb(tech, distanceM, los);
  const radio = { ...tech.radio, txPowerDbm };
  const rsrpDbm = radio.txPowerDbm + radio.txGainDbi + radio.rxGainDbi - pl;
  const snr = snrDb(-pl, radio);
  return {
    distanceM,
    los,
    plDb: pl,
    rsrpDbm,
    snrDb: snr,
    capacityBps: shannonCapacityBps(snr, radio.bandwidthHz),
  };
}

// ---------------------------------------------------------------------------
// 2.5-D LoS test — a link is blocked when the descending ray from the gNB
// antenna to the receiver passes below a building roofline inside that
// building's footprint. Height decreases monotonically along the ray, so
// checking at footprint ENTRY is sufficient (the ray is highest there).
// ---------------------------------------------------------------------------

/** Liang–Barsky 2-D segment vs axis-aligned rect: entry t in [0,1] or null. */
export function segmentRectEntry(x0, z0, x1, z1, r) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  let tMin = 0;
  let tMax = 1;
  for (const [p, q] of [
    [-dx, x0 - r.x],
    [dx, r.x + r.w - x0],
    [-dz, z0 - r.z],
    [dz, r.z + r.d - z0],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > tMax) return null;
        if (t > tMin) tMin = t;
      } else {
        if (t < tMin) return null;
        if (t < tMax) tMax = t;
      }
    }
  }
  return tMin;
}

/** Occlusion verdict for a tx→rx pair against the building list. */
export function blocked(tx, rx, buildings) {
  for (let i = 0; i < buildings.length; i++) {
    const bl = buildings[i];
    const t = segmentRectEntry(tx.x, tx.z, rx.x, rx.z, bl);
    if (t !== null) {
      const rayH = tx.h + (rx.h - tx.h) * t;
      if (bl.h >= rayH) return true;
    }
  }
  return false;
}
