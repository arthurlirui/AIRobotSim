# Hexapod Playground · 六足机器人实验台

Pose and walk an 18-servo six-legged robot entirely in the browser: drag inverse-kinematics targets to tilt and shift the body, then switch to tripod or ripple gaits and watch all 18 joint angles update live.

在浏览器中摆姿势、走路的 18 舵机六足机器人：拖动逆运动学目标让机身平移与倾转，切换三角/波纹步态，实时查看 18 个关节角。双语界面（English / 简体中文）。

![Hexapod Playground](docs/screenshots/desktop-ik-pose.png)

## Highlights

- **Inverse kinematics mode** — shift the body (x/y/z) and rotate it (rx/ry/rz) with hip/leg stance; the solver finds all 18 joint angles or reports why it cannot
- **Walking gaits** — tripod and ripple gaits, walking or rotating, with hip swing / lift swing / step count controls and adjustable playback speed
- **Live joint readout** — α (coxia) / β (femur) / γ (tibia) per leg, updated on every solve
- **3D lab rendering** — body hexagon, color-coded leg segments, ground-contact feet (orange) vs airborne (grey), support polygon outline
- **Bilingual UI** — English / 简体中文 toggle; `?lang=zh` also works
- **URL-driven** — `?mode=gait` opens in gait mode; `?shot=1` hides the UI for screenshots; `?embed=1` tunes the layout for site iframes

## Run

```bash
npm run dev     # zero-dependency static server → http://127.0.0.1:8000
```

Fully build-free and offline — any static file server works.

## Attribution

- **[mithi/hexapod](https://github.com/mithi/hexapod)** by mithi — Apache-2.0. The kinematics modules under `src/hexapod/` (Vector, geometry, Hexagon, Linkage, VirtualHexapod and the IK / walk-sequence solvers) are copied unmodified except for adding `.js` extensions to relative imports for native browser ESM, plus a rewritten `index.js` that drops the original React/Plotly shell. Original license kept at `src/hexapod/LICENSE.hexapod`.
- **Three.js** r186 — MIT, vendored at `vendor/three.module.js`.
- Rendering rig, panels and bilingual UI © AIRobotSim Contributors, MIT.

## Layout

```
index.html                  importmap + HUD shell
src/main.js                 Three.js rig, IK/gait wiring, playback
src/i18n.js                 EN/中文 string tables + language switch
src/hexapod/                mithi/hexapod kinematics solvers (Apache-2.0)
vendor/three.module.js      vendored Three.js runtime
scripts/serve.mjs           zero-dependency dev server
```
