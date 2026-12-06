# Robot Arm Simulator

**English** | [简体中文](README_ZH.md) | [历史中文 README](README_EN.md)（v1.x 存档）

A browser-based 3D simulator for a six-axis industrial robot arm, built with Three.js. It provides forward/inverse kinematics, joint and end-effector control, automatic pick-and-place, a configurable card workbench, and simulated sensor telemetry — plus an interactive kinematics learning card.

- **Current version:** v2.0.0 (ES-module refactor, English UI, deterministic capture pipeline)
- **Use cases:** kinematics demonstrations and teaching, interactive simulation, frontend/WebGL development
- **Important boundary:** this is a simulator; it never connects to a physical robot, camera, or sensor
- **Credits:** refactored from [lyh355016875-ui/Robot-Arm-Simulator](https://github.com/lyh355016875-ui/Robot-Arm-Simulator) (MIT). The original project also ships a Windows Electron desktop app and a Chinese UI.

## Interface tour

### Main workbench: joint control and robot status

![Six-axis robot arm main workbench with joint sliders, the 3D scene, and end-effector feedback](docs/screenshots/desktop-workbench.png)

Six joints are controlled from the left; the right card shows the tool XYZ position and Rx/Ry/Rz orientation. The center viewport supports orbit, zoom, and pan.

### End-effector target: interactive inverse kinematics

![IK control view with target pose inputs, the scene target ball, and solver status](docs/screenshots/desktop-ik-control.png)

Type a target position and orientation, or drag the target ball in the scene; the solver computes joint angles and interpolates the arm to the target.

### Automatic pick and place: tasks, workpieces, and the workbench

![Automatic pick-and-place view with the task manager, target settings, and simulated workpieces](docs/screenshots/desktop-grab-task.png)

Spawn workpieces, watch task state and logs, and configure target type, count, color, and position.

### Sensor monitor: visualized simulated telemetry

![Sensor monitor showing the tool camera view, distance, force/torque, and joint state](docs/screenshots/desktop-sensor-monitor.png)

Observe the tool camera, distance readings, force/torque estimates, and per-joint state. All readings are computed from the simulated scene and simplified models.

### Kinematics learning (FK & IK walkthroughs)

![Kinematics learning card with the FK transform chain, accumulated matrix, and 3D skeleton](docs/screenshots/desktop-kinematics-learning.png)

Open **Robot → Kinematics Learning**. The FK tour expands the 13 translation/rotation transforms from base to tool with per-step 4×4 matrices and live 3D frames; the IK demo iterates damped least squares step by step with a convergence chart.

## Features

| Feature | How to use | Notes |
| --- | --- | --- |
| Six-axis joint control | Drag the J1–J6 sliders, or nudge with the keyboard | Angles are clamped to each joint's limits |
| Keyboard control | J1: A/D · J2: S/W · J3: F/R · J4: G/T · J5: H/Y · J6: J/U | Hold `Shift` for 10° steps |
| Camera | Left-drag orbit · wheel zoom · right-drag pan | Three.js OrbitControls |
| End-effector target | Type X/Y/Z and RX/RY/RZ, or drag the scene target ball | Position in meters; UI angles in degrees |
| Automatic pick & place | Spawn workpieces, then start picking | States flow `SCAN` → `MOVE` → `GRAB` → `PLACE` |
| Color themes | Pick a palette in the topbar **THEME** dropdown | Five palettes; the choice persists and re-colors the page and the 3D scene |
| Workbench layout | Drag, resize, collapse, or hide cards; save layouts from the menu | Layouts persist in browser `localStorage` |
| Scene configuration | Pick workbench type, target type/count/position/color | Cubes, spheres, cylinders, and custom workpieces |
| Monitoring | Open the data, event, and sensor cards | Data is for simulation observation and debugging only |
| Kinematics learning | **Robot → Kinematics Learning** | FK transform chain tour; IK iteration animation with convergence chart |

## Color themes

The topbar **THEME** dropdown switches the entire palette — every panel, card,
menu, slider and status color follows CSS design tokens (`src/styles.css`),
and the 3D scene (background, fog, ground, grid, light tints) re-colors with
it (`src/theme.js`). The choice is stored in `localStorage` and can be forced
per URL with `?theme=<id>` — the themed screenshots below are captured this
way by the same pipeline.

**Midnight Cyan** (default) · **Graphite Amber** · **Lab Mint** · **Synthwave** · **Paper Light**

![Workbench in the Graphite Amber theme](docs/screenshots/desktop-workbench-amber.png)

![Workbench in the Paper Light theme](docs/screenshots/desktop-workbench-paper.png)

**Stop and recover:** stop while the gripper is empty to cancel motion; during placement the arm finishes the current drop first. If a workpiece stays in the gripper after an error, use "Place held workpiece safely".

## How it works

### Architecture

The app is a single ES-module graph: `src/main.js` is the composition root — it wires the scene, robot model, controllers, sensors, and the card workbench, then drives the animation loop. Controllers connect the kinematics modules, the robot model, and the UI cards.

```text
src/
├── main.js               # composition root + animation loop (+ capture hooks)
├── demo_timeline.js      # deterministic 40s choreography for recording
├── scene.js / camera.js / renderer.js
├── random.js             # seeded RNG (deterministic capture)
├── events.js             # workspace event bus
├── RobotSensors.js       # tool camera, distance, F/T, joint state simulation
├── kinematics/           # matrix math, FK (fkChain), IK (createIKSession)
├── robot/                # Joint, Link, EndEffector, RobotArm, Workbench
├── controller/           # joint, keyboard, pose, IK target, pick-and-place, learning
└── ui/                   # cards, layout persistence, menu bar, workspace modes
```

### Kinematics conventions

- Scene positions are in **meters**; UI orientation angles and joint angles are in **degrees**.
- `forwardKinematics()` / `inverseKinematics()` take **radians**; UI controllers convert.
- The FK transform order mirrors the `Object3D` hierarchy and joint axes in `src/robot/RobotArm.js`.
- IK is damped-least-squares with joint-limit clamping; it reports convergence, position error, orientation error, and iteration count. For unreachable targets, check the reported error rather than assuming the returned angles are a valid solution.

### Embed mode

`?embed=1` tunes the presentation for full-page iframes (the project site's demo page uses it): the decorative overlays (heading, engine card, controls hint) are hidden, the camera starts on a closer hero framing of the arm, and the clean default card layout (joint control + status) is forced without touching the host origin's saved layout. The topbar — including the **THEME** dropdown — stays.

### Deterministic capture pipeline

The demo can be recorded frame-by-frame with no timing jitter:

1. `?capture=1` freezes the rAF loop and exposes `window.__setTime(t)`, which applies the scripted timeline (`src/demo_timeline.js`) at sim-time `t` and renders exactly one frame. Random workpiece spawns and detection noise use a seeded RNG.
2. `npm run shots` — puppeteer renders the five README screenshots plus a poster. Add `--theme amber` (or any theme id) for themed shots, e.g. `node scripts/capture_demo.cjs --shots --theme paper`.
3. `npm run video` — puppeteer captures a 40 s, 1280×720, 24 fps JPEG sequence (`--theme` works here too).
4. `python scripts/assemble_demo.py [--site]` — OpenCV assembles the frames into an mp4 (and optionally copies it into the project site's `public/videos/`).

## Local development

### Requirements

- Node.js 22+ and npm
- A WebGL 2 capable browser

`npm install` also copies the Three.js r186 runtime into `vendor/` (postinstall), so the demo runs fully offline — no CDN.

### Run

```bash
npm install
npm run dev        # serve at http://127.0.0.1:8000/
```

### Test and record

```bash
npm test           # FK, IK, joint limits, pick-and-place, learning modules (15 tests)
npm run shots      # regenerate docs/screenshots/ + poster
npm run video      # capture output_demos/frames/ (40 s @ 24 fps)
python scripts/assemble_demo.py   # frames -> output_demos/robot_arm_demo.mp4
```

## Limitations

- Arm motion, collision/target detection, camera images, distance, force/torque, and communication events are simulated or simplified estimates — never treat them as real device data.
- IK depends on the model, joint limits, and numerical convergence; unreachable targets return a best-effort solution plus error metrics.
- The sensor readouts are simplified estimates and do not represent real hardware.

## License

[MIT](LICENSE). Refactored from [lyh355016875-ui/Robot-Arm-Simulator](https://github.com/lyh355016875-ui/Robot-Arm-Simulator) with thanks.
