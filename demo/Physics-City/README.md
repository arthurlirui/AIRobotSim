# Physics City · 刚体物理城市

Drive a physics car through a block city where thirty ragdoll pedestrians walk the pavements — every wheel, joint and limb is a rigid body simulated in the browser by the eulerjs engine.

驾驶一辆物理小车穿过街区城市，三十个布娃娃行人在人行道上行走——每个车轮、关节与肢体都是浏览器里 eulerjs 引擎实时求解的刚体。双语界面（English / 简体中文）。

![Physics City](docs/screenshots/desktop-driving.png)

## Highlights

- **Raycast vehicle** — accelerate / brake / handbrake / steer; the car has real suspension, mass distribution and grip
- **30 ragdoll pedestrians** — each an articulated ragdoll of eleven rigid bodies with cone-twist and hinge joints, walking procedural routes
- **Two solvers** — switch between eulerjs' `soft-step` and `xpbd` backends from the top bar (`?solver=xpbd` too)
- **Chase camera** — press <kbd>V</kbd> to toggle chase / orbit views; the sun's shadow box follows the car so shadows stay sharp
- **Bilingual UI** — English / 简体中文 toggle; `?lang=zh` also works
- **URL-driven** — `?shot=1` hides the UI for screenshots; `?embed=1` tunes the layout for site iframes

## Controls

<kbd>W</kbd> accelerate · <kbd>S</kbd> brake / reverse · <kbd>A</kbd>/<kbd>D</kbd> steer · <kbd>Space</kbd> handbrake · <kbd>R</kbd> back on the wheels · <kbd>V</kbd> camera

## Run

```bash
npm run dev     # zero-dependency static server → http://127.0.0.1:8000
```

Fully build-free and offline — any static file server works.

## Attribution

- **[eulerjs](https://github.com/QusaiAlbonni/eulerjs)** by Qusay Albonni — MIT. The npm builds of `@eulerjs/core` 0.3.0 and `@eulerjs/vehicle` 0.2.2 are vendored at `vendor/eulerjs/{core,vehicle}.esm.js` (bundled unmodified with esbuild, `three` kept external) with their licenses (`vendor/eulerjs/LICENSE.*`). The modules under `src/car/`, `src/city/`, `src/people/` and `src/scene/` are transpiled unmodified (types stripped) from the upstream `examples/city` demo; the entry point `src/main.js` is rewritten for this build-free bilingual shell (no Vite, built-in frame timer).
- **Three.js** r186 — MIT, vendored at `vendor/three.module.js`.
- Bilingual HUD © AIRobotSim Contributors, MIT.

## Layout

```
index.html                  importmap (three + @eulerjs/*) + HUD shell
src/main.js                 entry: world, car, crowd, chase camera, HUD
src/i18n.js                 EN/中文 string tables + language switch
src/car/                    raycast vehicle + keyboard controls (upstream)
src/city/                   block city geometry (upstream)
src/people/                 ragdoll pedestrians, routes, walk cycle (upstream)
src/scene/                  view + chase camera (upstream)
vendor/eulerjs/             @eulerjs/core & @eulerjs/vehicle npm builds, bundled ESM (MIT)
vendor/three.module.js      vendored Three.js runtime
scripts/serve.mjs           zero-dependency dev server
```
