# Auto-Drive Car · 模糊控制自动驾驶小车

Drive a three-sensor car through walled tracks in the browser — then flip to the Fuzzy Autopilot tab and let seven fuzzy rules steer it to the finish line on their own.

在浏览器里驾驶一辆三传感器小车穿越围墙赛道——切到“模糊自动驾驶”，交给七条模糊规则自己开到终点。双语界面（English / 简体中文）。

![Auto-Drive Car](docs/screenshots/desktop-fuzzy-autopilot.png)

## Highlights

- **Manual driving** — steering slider or A/D keys, Space/M start-stop, R reset; the car uses the original bicycle-style motion equation
- **Fuzzy Autopilot** — seven fuzzy rules over three 45°-spaced distance rays, defuzzified by discrete center of gravity, driving the car to the finish
- **Three tracks** — S-curve, corridor and island, each with its own dashed finish line
- **Live telemetry** — position, heading, steering angle and all three sensor readings update in real time
- **Sensor rays + trajectory** — red rays show what the controller sees; the cyan polyline traces the driven path
- **First / third person cameras**, adjustable simulation speed
- **Bilingual UI** — English / 简体中文 toggle; `?lang=zh` also works
- **URL-driven** — `?mode=fuzzy` boots straight into autopilot; `?shot=1` hides the UI for screenshots; `?embed=1` tunes the layout for site iframes

## Run

```bash
npm run dev     # zero-dependency static server → http://127.0.0.1:8000
```

Fully build-free and offline — any static file server works.

## Attribution

- **[Jasonnor/Car-Simulator](https://github.com/Jasonnor/Car-Simulator)** by Jason Wu — MIT (license kept at `LICENSE.car-simulator`). The motion model (`car.js`), sensor raycasting (`sensor.js`), track maps & scene layout (`scene.js`) and the fuzzy controller (`fuzzy.js`) are ported to modern Three.js (r186, BufferGeometry, z-up world). The original's genetic-algorithm / particle-swarm RBF-network training is offline dataset training and is intentionally out of scope here. Track textures (`assets/texture_*.jpg`) are copied from the original. The original map3 was labeled "not yet finished" in its own UI (the fuzzy controller crashes there); this demo ships a validated island layout as Track 3 instead.
- **Three.js** r186 — MIT, vendored at `vendor/three.module.js`.
- Demo shell, HUD and bilingual UI © AIRobotSim Contributors, MIT.

## Layout

```
index.html              importmap + HUD shell
src/main.js             motion model, sensors, fuzzy rules, Three.js scene
src/i18n.js             EN/中文 string tables + language switch
assets/                 track/car textures from the original repo
vendor/three.module.js  vendored Three.js runtime
scripts/serve.mjs       zero-dependency dev server
```
