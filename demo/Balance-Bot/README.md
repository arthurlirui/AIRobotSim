# Balance Bot · 推不倒的平衡机器人

A push-recovery humanoid that runs entirely in the browser. Shove it, throw balls
at it, switch its balance off to see it collapse — then watch it catch itself
with a layered balance controller.

**Try it:** `npm run dev` → http://127.0.0.1:8000/

![Balance Bot](../../site/public/posters/balance-bot.jpg)

## What it shows

| Layer | Mechanism |
|---|---|
| Robot | 13 rigid bodies, 8 sagittal revolute joints, ~58 kg, procedurally built |
| Actuation | Implicit `AccelerationBased` position motors (unconditionally stable) |
| Sticky feet | Grounded feet are switched to fixed bodies (rubber-sole model); stepping or an oversized shove releases them |
| Ankle strategy | COP shift by pitching the planted feet (clamped to foot geometry) |
| Sagittal hip assist | Both legs pitch together to translate the pelvis back over the ankles |
| Cat reflex | Arms raise + elbows bend when destabilized; the reflex blend decays slowly |
| Capture-point stepping | Lateral perturbations trigger a step to the DCM (com + v/ω) |
| Grip limit | Shoves beyond ≈145 N·s break the sole grip (slip) — the robot honestly falls |

Headless verification (`npm test`) runs the exact shipped controller in Node
through the same vendored Rapier build:

```
PASS  settle only                    final pelvis y=0.96
PASS  light push 60N·s (±x)          final pelvis y=0.96
PASS  light push 60N·s (±z)          final pelvis y=0.92
PASS  medium 120N·s (±x)             final pelvis y=0.93
PASS  medium 120N·s (±z)             final pelvis y=0.95
PASS  hard 200N·s (fall allowed)     fell (expected fall)
PASS  shove 300N·s (fall allowed)    fell (expected fall)
```

## Controls

- **Buttons / arrow keys** — push the robot in four directions
- **Click the robot** — shove it away from its center
- **Shove!** — 220–310 N·s in a random direction (usually falls: grip limit)
- **Throw ball (B)** — a 4 kg ball at the chest
- **Space** — balance on/off (off = pure ragdoll)
- **Debug (D)** — COM / DCM / support polygon / step-target markers
- **R** — reset

## Architecture notes

The controller writes **joint-space motor targets** only; every DoF is a direct
parent↔child revolute hinge (no intermediate bodies — the implicit motor's
authority scales with the child limb's inertia, verified by a free-hang servo
calibration). Posture targets pass through a **slew-rate limiter**: a step
change in target gets slammed down by the high-stiffness servos and knocks the
robot over by itself. Sagittal perturbations are absorbed in double support
(single-support forward folds cannot be arrested in time); stepping is reserved
for lateral pushes, where a wide stance landing reliably catches the body.

Research background: capture-point / DCM foot placement (Coros et al. 2010,
SIMBICON 2007), NVIDIA metatron-browser for the browser-native humanoid
reference class.

## Provenance & licenses

- **Rapier** — vendored single-file ESM build of
  [`@dimforge/rapier3d-compat`](https://github.com/dimforge/rapier) 0.21.0
  (Apache-2.0), see `vendor/rapier/LICENSE`. Re-bundle with:
  `npm i --no-save @dimforge/rapier3d-compat && npx esbuild node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs --bundle --format=esm --outfile=vendor/rapier/rapier.esm.js`
- **three.js r186** — vendored, MIT
- Robot, controller, view: original code for this demo (MIT)

## Files

```
index.html            entry + importmap + bilingual HUD
src/main.js           wiring: sim lifecycle, interactions, HUD, main loop
src/i18n.js           EN/中文 strings
src/styles.css        dark lab theme
src/sim/rapier.js     re-export of the vendored Rapier build
src/sim/robot.js      procedural humanoid (bodies/joints/anchors)
src/sim/controller.js balance controller (strategies + motor targets)
src/sim/mathx.js      minimal vec3/quat math (no three.js in sim)
src/test/headless.mjs Node verification suite (npm test)
src/view/scene.js     three.js environment
src/view/view.js      robot meshes + debug markers
scripts/serve.mjs     static dev server
```
