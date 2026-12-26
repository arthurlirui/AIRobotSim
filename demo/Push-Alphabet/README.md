# Push Alphabet · 字母推排

Type a word of up to seven letters, and two UR5e arms push 3D-printed letter blocks across a mat until they spell it, in the browser.

输入 1–7 个字母，两只 UR5e 机械臂闭合夹爪当推头，把 3D 打印字母块推成一排拼出单词。浏览器适配自 [ehehee/push-alphabet](https://github.com/ehehee/push-alphabet) 的 Push-X 字母 MPC（上游需 Linux + RTX GPU + RoboSimStudio），这里用 Rapier 2D 孪生重写了物理与推块规划，双语界面（English / 简体中文）。

![Push Alphabet](../../site/public/posters/push-alphabet.jpg)

**Try it:** `npm run dev` → http://127.0.0.1:8000/

## What it shows

| Layer | Mechanism |
|---|---|
| Letters | All 26 DejaVu Sans 80 mm glyphs from upstream `letters_h80_t25`: `footprint.wkb` polygons (centred on COM), mass / area / inertia from `meta.json`, 347 convex triangles for Rapier |
| Row layout | Upstream `word_goals_rel`: glyphs side by side along the row, 32 mm gaps, one baseline, centred; max 7 letters, A–Z, row ≤ 660 mm; first half navy, rest gold |
| Start layout | Upstream up/down rule: each block 100–135 mm in front of or behind its goal, ±12 mm along-row jitter, ±0.5 rad yaw jitter, kept off the goal row, ≥45 mm apart, on the reach map |
| Planner | Browser adaptation of `push-letters-mpc`: per-glyph contact library (faces × offsets × inward normal × lever), quasi-static prescreen, shooting MPC rollouts in a Rapier 2D twin, shared push primitive (`pushSetpoint`), rotation-first phase (`alpha` discount), placed-letter re-check |
| Two arms | Goals split by nearer arm base, both arms push concurrently and share one physics world; a finished arm parks lifted at home |
| Physics | Rapier 2D (`@dimforge/rapier2d-compat` 0.21.0), triangle-convex dynamic blocks, kinematic disc pushers that disable when lifted, table friction as body damping |
| Render | Three.js r186: extruded bevelled blocks, green goal silhouettes, dark blue-grid mat, procedural UR-style arms with analytic 3D two-link IK following the pushers |
| Verdict | Upstream rule: each letter centre within ±10 mm of its goal and at rest (speed ≤ 0.02 m/s) |

## Controls

- **Word box** — type 1–7 letters A–Z, press **PUSH** or **Enter**; invalid words are refused with the upstream reason (non A–Z, >7 letters, row >660 mm)
- **TRY chips** — AUTOLAB / CAT / ROBOTIC / HELLO / JAZZ
- **SEED** — start-layout seed (browser-local deterministic RNG; upstream live episodes use numpy)
- **SPEED** — 1× / 2× / 4× / 8× simulated time
- **SIDE / TOP / CORNER** — camera presets; drag to orbit, scroll to zoom
- **中文 / EN** — language toggle (also `?lang=zh` / `?lang=en`)
- **RESET** — rebuild the same word and seed

URL params: `?word=AUTOLAB&seed=7&speed=2&camera=side&lang=en&embed=1&shot=1&autoplay=0`

## Run

```bash
npm run dev      # zero-dependency static server → http://127.0.0.1:8000/ (PORT overrides)
```

Serving the folder with any static file server works too: it is build-free ES modules with an import map and vendored Three.js + Rapier.

## Verify

```bash
npm test         # node src/test/headless.mjs — the shipped physics + planner, ~10 s
```

Covered headlessly: AUTOLAB goals match upstream `layout.json` to 1e-6 (row 0.64386 m, yaw +π/2), word validation, start-sampler invariants, **all 26 single letters (seed 0)** and five words (**AUTOLAB s7, CAT s1, ROBOTIC s0, HELLO s0, JAZZ s0**), deterministic replay on the same seed.

Browser check (headless Chrome, 1280×720): page boots with no console errors, `window.__pushAlphabet.advanceUntilDone()` reports AUTOLAB seed 7 spelled 7/7 in 8.6 s sim time; input filtering, error messages, presets, language and camera switches verified.

Success-rate sweep on this port (seeds listed; success = all letters within ±10 mm and at rest):

| Case | Seeds | Success | Avg sim time | Avg pushes |
|---|---|---|---|---|
| Single letters A–Z | 0 | **26/26** | 3.6 s each | — |
| AUTOLAB | 0–9 | **10/10** | 11.3 s | 43.8 |
| CAT | 0–2 | 2/3 (T: 14.6 mm) | 8.2 s | 29.0 |
| HI | 0–7 | 6/8 (I drifted toward H) | 3.6 s | 12.8 |
| JAZZ | 0–2 | 3/3 | 6.1 s | 27.3 |
| HELLO | 0–2 | 3/3 | 12.4 s | 48.7 |
| ROBOTIC | 0–2 | 3/3 | 10.9 s | 46.7 |
| STUDENT | 0–2 | 3/3 | 10.9 s | 45.3 |
| PLANNER | 0–2 | 3/3 | 12.0 s | 51.3 |

That is **33/36 word runs** (91.7%). Failure modes are honest: a narrow letter can drift into its 32 mm neighbour and leave no 22 mm standoff for the closed hand, then the planner gives up after 36 plans and the HUD shows which letter is missing.

## Browser adaptation vs upstream

The upstream repo is Linux + NVIDIA + RoboSimStudio (MuJoCo/pymunk/shapely, a 3200-line MPC over a MuJoCo twin, 6-DOF UR5e IK, 2F-85 physics). This demo keeps what makes the task interesting and replaces what cannot run in a browser:

**Kept**
- Glyph polygons, masses, unit inertia, fold/self-overlap tolerances (`folds`, `band`), 80 mm height, 25 mm thickness
- Row packing, word checks, start sampler (offset/jitter/clearance), arm split by nearer base, two-arm concurrency
- Contact library formula (face offsets, through-COM foot, inward normal, lever/tsign)
- Quasi-static prescreen, shooting-MPC rollouts scored by pose error + other-block penalties (placed letters priced much higher), shared push primitive, stop-at-best-tick execution, rotation-first `alpha` phase
- Success rule: centre within ±10 mm and at rest

**Simplified**
- Physics: Rapier 2D top-down instead of RoboSimStudio GPU MuJoCo; table friction is modelled as Rapier linear/angular body damping (30 s⁻¹ / 18 s⁻¹) rather than Coulomb floor contact; gravity and tipping are absent
- Pusher: a kinematic disc of radius 11 mm (the closed 2F-85's 22 mm across-axis width) instead of the 32.8 × 24 mm anisotropic box; frictionless contacts in-plane
- Arms: no joint-space IK, dynamics or link collisions — the hand follows planner setpoints exactly (as upstream `twin_world.py` does); the 3D arm is a procedural UR-style render driven by analytic two-link IK
- Planner: 10 rollouts × 18 ticks × 6 substeps per plan vs 20 × 26; no A* transit (the hand lifts between pushes instead of sliding around blocks); no coverage-metric endgame, no wall-pin recovery, no other-arm keepout disc inside the twin, no finished-arm help
- Seeds: browser mulberry32 RNG; the same seed is repeatable here but is not the upstream live episode layout

## Layout

```
index.html                  importmap + HUD shell
src/main.js                 UI wiring, fixed-step loop, window.__pushAlphabet test hook
src/i18n.js                 EN/中文 strings (data-i18n + langchange)
src/styles.css              dark lab HUD
src/data/letters.js         GENERATED: 26 glyph rings/triangles/masses/folds, reach masks, cell constants
src/sim/mathx.js            2D math + mulberry32 RNG
src/sim/geom.js             polygon distance / winding / contact library
src/sim/layout.js           reach masks, word checks, goals, start sampler, arm split
src/sim/sim.js              Rapier 2D world (blocks, pushers, twin resets)
src/sim/planner.js          WordRunner: dual-arm shooting MPC over Rapier twins
src/view/scene.js           Three.js scene, mat, blocks, goals, camera presets
src/view/arms.js            procedural UR-style arms + analytic IK
src/test/headless.mjs       node verification (layout/validation/letters/words/determinism)
scripts/build_data.py       regenerate src/data/letters.js from external/push-alphabet
scripts/serve.mjs           zero-dependency dev server
vendor/three.module.js      Three.js r186 (MIT)
vendor/addons/controls/     OrbitControls
vendor/rapier/rapier.esm.js Rapier 2D 0.21.0, bundled ESM (Apache-2.0)
LICENSE                     MIT (this demo)
LICENSE.push-alphabet       Apache-2.0 (upstream repo)
```

Regenerate the data after changing the upstream submodule: `py scripts/build_data.py` (needs Python + shapely + numpy).

## Attribution

- **[push-alphabet](https://github.com/ehehee/push-alphabet)** by ehehee — Apache License 2.0 (`LICENSE.push-alphabet`). Cloned as the submodule `external/push-alphabet`. Letter footprints/masses, row layout, start sampler, reach maps, contact-library/MPC design and success rule come from it; the letter MPC itself is Push-X's (vendored there).
- Letter glyph outlines: DejaVu Sans (Bitstream Vera licence), via upstream `tools/build_ur5_letters.py`.
- **Rapier** 2D 0.21.0 (`@dimforge/rapier2d-compat`) — Apache License 2.0 (`vendor/rapier/LICENSE`). Re-bundle with:
  `npm i --no-save @dimforge/rapier2d-compat && npx esbuild node_modules/@dimforge/rapier2d-compat/dist/rapier.mjs --bundle --format=esm --outfile=vendor/rapier/rapier.esm.js`
- **Three.js** r186 — MIT License (`vendor/three.module.js`).
- Scene, planner adaptation, 3D arms and bilingual UI © AIRobotSim Contributors, MIT.
