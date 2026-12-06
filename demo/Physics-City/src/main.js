// Physics City — drive a raycast-vehicle car through a block city where thirty
// ragdoll pedestrians walk the pavements, all simulated by the eulerjs
// rigid-body engine (https://github.com/QusaiAlbonni/eulerjs, MIT).
//
// The car, city, crowd and camera modules under src/car, src/city, src/people
// and src/scene are transpiled unmodified (TypeScript → JavaScript, types
// stripped) from the upstream `examples/city` demo. This module is a rewritten
// entry point: no Vite/import.meta.env, a bilingual HUD and a tiny built-in
// frame timer instead of the three/addons Timer.

import { JavaScriptBackend, World } from '@eulerjs/core';
import { createCar } from './car/createCar.js';
import { BLOCK_PITCH, createCity } from './city/createCity.js';
import { Crowd } from './people/Crowd.js';
import { ChaseCamera } from './scene/ChaseCamera.js';
import { createView } from './scene/createView.js';
import { applyStrings, getLang, setLang } from './i18n.js';

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot');
const embedMode = params.get('embed') === '1';
if (shotMode) document.body.classList.add('shot-mode');
if (embedMode) document.body.classList.add('embed-mode');

/** People walking the pavements, each a ragdoll of eleven bodies. */
const PEDESTRIANS = 30;

const solver = params.get('solver') === 'xpbd' ? 'xpbd' : 'soft-step';
document.getElementById('solver').textContent = solver === 'xpbd' ? 'XPBD' : 'soft step';

const view = createView(document.getElementById('scene-container'));
const world = new World({ backend: new JavaScriptBackend({ solver }) });
const city = createCity(world, view.scene);
const car = createCar({ world, scene: view.scene });
// On the blocks round where the car starts, so there are people about from the first corner.
const nearbyBlocks = city.blocks.filter((block) => block.length() < 2 * BLOCK_PITCH);
world.use(
  new Crowd(world, { count: PEDESTRIANS, blocks: nearbyBlocks, scene: view.scene, random: Math.random }),
);
const camera = new ChaseCamera(view.camera, car.object);

const speedometer = document.getElementById('speed');

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyV' && !event.repeat) camera.toggleView();
  // keep the arrow keys and space from scrolling the page
  if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
});

document.getElementById('btn-solver').addEventListener('click', () => {
  const next = new URLSearchParams(location.search);
  next.set('solver', solver === 'xpbd' ? 'soft-step' : 'xpbd');
  location.search = next.toString();
});
document.getElementById('btn-restart').addEventListener('click', () => location.reload());
document.getElementById('btn-lang').addEventListener('click', () => setLang(getLang() === 'zh' ? 'en' : 'zh'));

setLang(getLang());

// Physics steps on a wall-clock timer, decoupled from requestAnimationFrame,
// so the simulation keeps running in background tabs and occluded iframes;
// rendering stays on rAF. Deltas are clamped so a long stall never explodes
// the solver.
let lastStep = performance.now();
setInterval(() => {
  const now = performance.now();
  const frameDelta = Math.min((now - lastStep) / 1000, 1 / 20);
  lastStep = now;

  car.update(frameDelta);
  world.update(frameDelta);
  camera.update(frameDelta);
  view.followWithShadows(car.object);
  speedometer.textContent = `${Math.round(Math.abs(car.vehicle.forwardSpeed(car.body)) * 3.6)} km/h`;
}, 1000 / 60);

view.renderer.setAnimationLoop(() => {
  view.render();
});
