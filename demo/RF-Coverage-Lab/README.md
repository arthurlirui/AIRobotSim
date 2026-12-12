# RF Coverage Lab

Wireless 6G simulation in the browser: the AIRobotSim `comm/` kernel's
statistical channel models and link budget, re-implemented 1:1 in JavaScript
and painted as a live city coverage heatmap. Watch 5G NR blanket a downtown
grid, then switch to THz 140 GHz and watch it go dark — the 6G coverage
problem in one picture.

## What it shows

- **Four technologies**, all ported from the kernel with the same constants:
  | Tech | Model | Kernel class |
  | --- | --- | --- |
  | 5G NR 3.5 GHz | 3GPP TR 38.901 close-in (CI), n=2 LoS, +20 dB NLoS | `comm/channel/statistical.py::NRChannel` |
  | mmWave 28 GHz | CI + oxygen absorption 0.1 dB/km, +30 dB NLoS | `MmWaveChannel` |
  | mmWave 60 GHz | CI + **15 dB/km O₂ peak**, +30 dB NLoS | `MmWaveChannel` |
  | THz 140 GHz | Friis + molecular absorption 0.049 dB/m (log-freq interpolated), +40 dB NLoS | `comm/channel/thz.py::THzChannel` |
- **Link budget** straight from `comm/phy/link_budget.py`:
  thermal noise N = kT·B + NF, SNR = Pt + Gt + Gr − PL − N,
  Shannon–Hartley capacity per link.
- **2.5-D LoS blockage**: each gNB→receiver ray is tested against every
  building footprint (Liang–Barsky entry + roofline check) — mmWave and THz
  streetscapes shatter into LoS islands, NR merely dims.
- **Live city**: a deterministic procedural 5×5 street grid, three draggable
  gNB towers (grab and re-site them), and a robot patrolling the streets with
  real-time telemetry — serving cell, RSRP, SNR, Shannon capacity, LoS state,
  plus handover / outage / recovery events in the log.
- **Two map modes**: RSRP heatmap (NLoS holes tinted red) and best-server
  coloring per gNB.

## Run

```sh
npm run dev     # http://127.0.0.1:8031  (node scripts/serve.mjs)
npm test        # headless numeric verification — 13/13, no browser needed
npm run verify  # headless browser verification + screenshots (puppeteer)
```

## Layout

```
index.html            importmap + HUD
src/main.js           app loop, gNB dragging, robot patrol, telemetry, e2e hooks
src/channel.js        comm/ model port: FSPL/CI/mmWave-O₂/THz + link budget + LoS test
src/city.js           deterministic street-grid city (seeded PRNG)
src/coverage.js       256² ground heatmap / best-server sampler
src/scene.js          three.js shell: city meshes, gNB & robot visuals, link beam
scripts/headless.mjs  13 numeric assertions over the real model code
scripts/verify_ui.cjs browser smoke: in-page e2e + double-frame WebGL check
vendor/               Three.js r186 (vendored, no CDN, no build)
```

## Notes

- The e2e in-page assertions (`?e2e=1`) verify the physics story: NR covers
  ~100 % of the map above 0 dB SNR while THz covers ~36 %, and the mean-SNR
  ladder is strictly monotone NR > mmWave28 > mmWave60 > THz.
- Layer-0 by design: statistical models, no ray tracing. The kernel's Sionna
  RT bridge (`comm/channel/sionna_rt.py`) is the next fidelity step and runs
  server-side.
- `scripts/verify_ui.cjs` asserts the server's identity before testing —
  a zombie server from another demo on the same port once made this test
  verify the wrong page.

## Licenses

- Demo code: MIT (see `LICENSE`)
- Three.js r186: MIT, © 2010-2026 three.js authors (vendored)
