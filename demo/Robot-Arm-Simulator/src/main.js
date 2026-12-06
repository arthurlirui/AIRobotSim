// Composition root: wires scene, robot, controllers and the card workbench,
// then drives the animation loop. In capture mode (?capture=1) the loop is
// driven externally through window.__setTime(t) for deterministic recording.
import { createScene } from './scene.js';
import { createCamera } from './camera.js';
import { createRenderer } from './renderer.js';
import { createRobotArm } from './robot/RobotArm.js';
import { Workbench } from './robot/Workbench.js';
import { JointController } from './controller/JointController.js';
import { KeyboardController } from './controller/KeyboardController.js';
import { PoseDisplay } from './controller/PoseDisplay.js';
import { TargetController } from './controller/TargetController.js';
import { PickPlaceController } from './controller/PickPlaceController.js';
import { LearningController } from './controller/LearningController.js';
import { RobotSensors } from './RobotSensors.js';
import { WorkspaceManager } from './ui/WorkspaceManager.js';
import { MonitorCards } from './ui/MonitorCards.js';
import { onWorkspaceEvent } from './events.js';
import { seedRandom } from './random.js';
import { createDemoTimeline, DEMO_DURATION } from './demo_timeline.js';
import { applyTheme, attachThemeSelect, getStoredTheme } from './theme.js';

const searchParams = new URLSearchParams(window.location.search);
const captureMode = searchParams.get('capture') === '1';
const captureSeed = Number(searchParams.get('seed')) || 20260601;
// Embed mode (?embed=1): presentation tuned for full-page iframes — decorative
// overlays are hidden, the camera frames the arm as the hero, and the clean
// default card layout is forced without touching the host origin's storage.
const embedMode = searchParams.get('embed') === '1';

const STATE_CLASSES = ['is-starting', 'is-ready', 'has-error'];

function setEngineStatus(state, label) {
  const engineState = document.getElementById('engine-state');
  const engineIndicator = document.getElementById('engine-indicator');
  const rendererState = document.getElementById('renderer-state');
  const rendererStateLabel = document.getElementById('renderer-state-label');
  const stateClass = state === 'ready' ? 'is-ready' : state === 'error' ? 'has-error' : 'is-starting';
  if (engineState) engineState.textContent = label.text;
  if (engineIndicator) {
    engineIndicator.classList.remove(...STATE_CLASSES);
    engineIndicator.classList.add(stateClass);
  }
  if (rendererState) {
    rendererState.classList.remove(...STATE_CLASSES);
    rendererState.classList.add(stateClass);
  }
  if (rendererStateLabel) rendererStateLabel.textContent = label.badge;
}

async function main() {
  const container = document.querySelector('#scene-container');
  const fpsValue = document.querySelector('#fps-value');

  // Apply the saved (or ?theme=) palette before the scene exists to avoid a
  // flash of the default theme; the scene side is re-applied once wired up.
  applyTheme(getStoredTheme(), { persist: false });

  const scene = createScene();
  const robot = createRobotArm(scene);
  const workbench = new Workbench(scene);
  const { camera, controls } = createCamera(container);
  const { renderer, resize } = createRenderer(container);

  const poseDisplay = new PoseDisplay(robot);
  let targetController = null;
  const jointController = new JointController(robot, {
    onChange: () => poseDisplay.update(),
    onManualChange: () => targetController?.cancelMotion(),
  });
  const keyboardController = new KeyboardController(jointController);
  targetController = new TargetController({ robot, scene, camera, renderer, orbitControls: controls, jointController });
  const workspaceManager = new WorkspaceManager({ layer: document.getElementById('card-layer'), workbench, scene });
  const pickPlaceController = new PickPlaceController({ robot, workbench, targetController });
  workspaceManager.setTaskController(pickPlaceController);
  const learningController = new LearningController({ robot, scene, jointController, targetController, taskController: pickPlaceController });
  const robotSensors = new RobotSensors({ scene, robot, workbench, taskController: pickPlaceController });
  const monitorCards = new MonitorCards({ robot, workbench, taskController: pickPlaceController });
  onWorkspaceEvent((message) => monitorCards.record(message));
  poseDisplay.update();

  const runtime = {
    scene, robot, workbench, camera, controls, renderer,
    jointController, targetController, pickPlaceController,
    learningController, robotSensors, workspaceManager, monitorCards,
  };
  window.RobotArmSimulator = window.RobotArmSimulator || {};
  window.RobotArmSimulator.runtime = runtime;

  // Populate the topbar dropdown and apply the theme to the 3D scene.
  attachThemeSelect(runtime);

  if (embedMode) {
    document.body.classList.add('embed-mode');
    // Hero framing: closer than the default wide shot, arm centered.
    camera.position.set(5.6, 3.9, 6.4);
    controls.target.set(1.4, 1.8, 0);
    controls.update();
    // Force the clean default layout (robot control + status only) and keep
    // the host origin's saved layout untouched.
    runtime.workspaceManager.cardManager.saveSoon = () => {};
    runtime.workspaceManager.cardManager.layoutManager.apply('default', { save: false });
  }

  window.addEventListener('pagehide', () => {
    jointController.dispose();
    keyboardController.dispose();
    pickPlaceController.dispose();
    learningController.dispose();
    robotSensors.dispose();
    targetController.dispose();
    controls.dispose();
    renderer.dispose();
  }, { once: true });

  resize(camera);
  const resizeObserver = new ResizeObserver(() => resize(camera));
  resizeObserver.observe(container);

  const updatable = [
    targetController,
    pickPlaceController,
    learningController,
    robotSensors,
    monitorCards,
  ];

  // One simulation step: advance every time-based subsystem by delta seconds,
  // then render. Shared by the live rAF loop and the capture pipeline.
  function step(deltaSeconds, { updateCamera = true } = {}) {
    const delta = Math.min(Math.max(deltaSeconds, 0), 0.05);
    if (updateCamera) controls.update(delta);
    for (const system of updatable) system.update(delta);
    renderer.render(scene, camera);
  }

  if (!captureMode) {
    let frameCount = 0;
    let lastFpsUpdate = performance.now();
    let lastFrameTime = lastFpsUpdate;
    let fps = 60;

    function animate(now) {
      requestAnimationFrame(animate);
      frameCount += 1;

      const elapsed = now - lastFpsUpdate;
      if (elapsed >= 500) {
        const measuredFps = (frameCount * 1000) / elapsed;
        fps = Math.round(fps * 0.35 + measuredFps * 0.65);
        fpsValue.textContent = String(fps);
        frameCount = 0;
        lastFpsUpdate = now;
      }

      const delta = (now - lastFrameTime) / 1000;
      lastFrameTime = now;
      step(delta);
    }

    setEngineStatus('ready', { text: '3D engine running', badge: 'READY' });
    requestAnimationFrame(animate);
    return;
  }

  // --- capture mode: deterministic, externally driven ---------------------
  seedRandom(captureSeed);
  fpsValue.textContent = '60';
  const timeline = createDemoTimeline({ runtime });
  let simTime = 0;
  let ready = false;

  // Freeze workspace persistence while recording.
  runtime.workspaceManager.cardManager.saveSoon = () => {};

  window.__setTime = async (t) => {
    const time = Math.max(0, Number(t) || 0);
    const delta = time - simTime;
    simTime = time;
    timeline.apply(time, delta);
    step(delta, { updateCamera: false });
    // Let pick-and-place promise chains settle between recorded frames.
    await Promise.resolve();
    await Promise.resolve();
    if (!ready) {
      ready = true;
      window.__ready = true;
    }
  };
  window.__demoDuration = DEMO_DURATION;
  window.__showLearning = (step) => timeline.showLearning(step);

  setEngineStatus('ready', { text: '3D engine running', badge: 'READY' });
  await window.__setTime(0);
}

try {
  await main();
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  console.error('Failed to start the 3D scene:', error);
  const fpsValue = document.querySelector('#fps-value');
  if (fpsValue) fpsValue.textContent = 'ERR';
  setEngineStatus('error', { text: 'Engine failed: check WebGL support', badge: 'ERROR' });
  const engineState = document.getElementById('engine-state');
  if (engineState) engineState.title = detail;
  if (!window.__ready) window.__ready = true;
  window.__setTime = async () => {};
}
