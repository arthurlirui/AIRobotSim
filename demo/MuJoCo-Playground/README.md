# MuJoCo Playground

Google DeepMind's **MuJoCo** physics engine — the research-grade contact
solver used across robotics and RL — compiled to **WebAssembly** and running
entirely in your browser. No install, no server-side physics: every joint
torque and contact impulse below is computed by the same C engine, shipped
here through the official `@mujoco/mujoco` bindings and rendered with
Three.js.

## Scenes

| Scene | What it shows |
| --- | --- |
| **Push Bot** | A capsule humanoid held upright by 8 joint servos. Grab and shove it. With **BALANCE ASSIST** on, a two-term ankle + hip reflex (proportional on CoM-vs-feet offset) recovers from 120 N shoves; switch it off and a 60 N push knocks the robot flat. |
| **Arm & Blocks** | A six-axis arm driven by position servos with live degree sliders (ctrl is written in radians, like the real API). Sweep the blocks off the workbench, or grab links directly. |
| **Block Tower** | A 10-slab tower plus loose balls. Yank the bottom slab out Jenga-style, or bowl the whole thing over and watch the convex contact solver keep up. |

In every scene you can **grab any dynamic body** with the left mouse button:
the drag is a clamped spring force written into `mjData.xfrc_applied` (force at
the body CoM plus the matching torque) — the same mechanism MuJoCo's native
visualiser uses for its "reach into the simulation" perturbation. Empty-space
drag orbits the camera, `R` resets, `Space` pauses.

## Run

```sh
npm run dev     # http://127.0.0.1:8000
npm test        # headless physics verification (Node, no browser needed)
```

## Layout

```
index.html            importmap + HUD
src/main.js           app loop, UI, fixed-step accumulator
src/styles.css        dark lab theme
sim/scenes.js         hand-authored compact MJCF models (primitives only)
sim/assist.js         balance reflex for the Push Bot (tuned headless)
sim/test/headless.mjs 8 physics assertions over the real WASM binary
view/renderer.js      MJCF geoms → Three.js meshes, per-frame transform sync
view/grab.js          mouse-grab spring interaction
view/scene.js         camera / lights / grid shell
vendor/mujoco/        official @mujoco/mujoco 4.1.0 WASM build (Apache-2.0)
vendor/three*          Three.js r186 (vendored, no CDN)
```

## Notes

- The vendored WASM build is the **single-threaded** one — no
  COOP/COEP headers required, works from any static file server.
- MJCF is authored with `<compiler angle="degree"/>` but position-actuator
  `ctrl` is always in **radians**; the UI converts.
- Balance-reflex gains were tuned headlessly: pure proportional terms only —
  the finite-difference CoM velocity acts as negative damping at 250 Hz and
  destabilises the loop, so no derivative is used.

## Licenses

- MuJoCo: Apache-2.0, © Google DeepMind / Roboti LLC — https://mujoco.org
- Three.js: MIT
- Demo code: MIT
