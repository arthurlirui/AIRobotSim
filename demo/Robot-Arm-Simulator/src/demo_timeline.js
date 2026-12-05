// Deterministic demo choreography for the capture pipeline.
// window.__setTime(t) calls timeline.apply(t, delta) every recorded frame:
// camera keyframes are interpolated, joint poses are scripted, and one-shot
// actions (IK moves, pick-and-place) fire when the timeline crosses them.

export const DEMO_DURATION = 40;

const DEG = Math.PI / 180;

function lerp(a, b, k) { return a + (b - a) * k; }
function smoothstep(k) { return k * k * (3 - 2 * k); }

// Camera keyframes: [time, eye, target]
const CAMERA_KEYS = [
  [0.0, [7.5, 6.5, 9.7], [1.35, 1.65, 0.0]],
  [6.0, [5.2, 4.2, 6.8], [1.6, 1.8, 0.0]],
  [10.0, [3.6, 3.2, 5.6], [1.8, 2.0, 0.2]],
  [14.0, [5.0, 4.6, 5.2], [2.0, 1.6, 0.0]],
  [18.0, [4.2, 3.8, 4.2], [2.4, 1.5, 0.2]],
  [22.0, [6.4, 5.2, 6.4], [2.2, 1.2, -0.1]],
  [28.0, [5.6, 4.4, 5.2], [2.6, 1.1, -0.1]],
  [34.0, [7.8, 5.8, 8.6], [1.8, 1.4, 0.0]],
  [40.0, [9.2, 6.8, 10.2], [1.5, 1.5, 0.0]],
];

// Scripted joint poses (degrees) for the manual-control segment: [time, 6 angles]
const JOINT_KEYS = [
  [6.0, [0, 30, -55, 0, 35, 0]],
  [8.0, [45, 55, -95, 0, 60, 0]],
  [10.0, [-40, 10, -20, 30, 10, 45]],
  [12.0, [30, 70, -110, -20, 80, -30]],
  [14.0, [0, 30, -55, 0, 35, 0]],
];

// Card layout per phase: [id, x, y, width, height]
const PHASE_CARDS = {
  intro: [
    ['robotControl', 24, 96, 268, 430],
    ['robotStatus', 24, 540, 268, 168],
  ],
  joints: [
    ['robotControl', 24, 96, 268, 430],
    ['robotStatus', 24, 540, 268, 168],
  ],
  ik: [
    ['ikControl', 24, 96, 292, 330],
    ['robotStatus', 24, 440, 292, 205],
  ],
  task: [
    ['taskManager', 24, 96, 316, 300],
    ['dataMonitor', 24, 410, 316, 210],
  ],
  finale: [
    ['sensors', 24, 96, 372, 560],
  ],
};

const ALL_CARD_IDS = ['robotControl', 'robotStatus', 'ikControl', 'sensors', 'taskManager',
  'targetSettings', 'workbenchSettings', 'workspaceSettings', 'communications', 'dataMonitor', 'learning'];

const DOWNWARD = { roll: 0, pitch: 0, yaw: -Math.PI / 2 };

export function createDemoTimeline({ runtime }) {
  const { camera, controls, jointController, targetController, pickPlaceController, workbench, workspaceManager } = runtime;
  const fired = new Set();
  let lastPhase = null;

  function fire(id, action) {
    if (fired.has(id)) return;
    fired.add(id);
    action();
  }

  function applyCards(phase) {
    if (phase === lastPhase) return;
    lastPhase = phase;
    const visible = new Set((PHASE_CARDS[phase] || []).map(([id]) => id));
    const manager = workspaceManager.cardManager;
    for (const id of ALL_CARD_IDS) {
      manager.applyCardState(id, { visible: visible.has(id), collapsed: false });
    }
    for (const [id, x, y, width, height] of PHASE_CARDS[phase] || []) {
      manager.applyCardState(id, { x, y, width, height, visible: true, collapsed: false, zIndex: 30 });
    }
  }

  function applyCamera(t) {
    let index = 0;
    while (index < CAMERA_KEYS.length - 2 && t >= CAMERA_KEYS[index + 1][0]) index += 1;
    const [t0, eye0, target0] = CAMERA_KEYS[index];
    const [t1, eye1, target1] = CAMERA_KEYS[index + 1];
    const k = smoothstep(Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0))));
    camera.position.set(lerp(eye0[0], eye1[0], k), lerp(eye0[1], eye1[1], k), lerp(eye0[2], eye1[2], k));
    controls.target.set(lerp(target0[0], target1[0], k), lerp(target0[1], target1[1], k), lerp(target0[2], target1[2], k));
    camera.lookAt(controls.target);
  }

  function applyJoints(t) {
    let index = 0;
    while (index < JOINT_KEYS.length - 2 && t >= JOINT_KEYS[index + 1][0]) index += 1;
    const [t0, a0] = JOINT_KEYS[index];
    const [t1, a1] = JOINT_KEYS[index + 1];
    const k = smoothstep(Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0))));
    jointController.setAngles(a0.map((angle, i) => lerp(angle, a1[i], k)));
  }

  function apply(t) {
    // Phase 1 (0-6s): establishing orbit, home pose, control cards.
    if (t < 6) {
      applyCards('intro');
      fire('home', () => jointController.setAngles([0, 30, -55, 0, 35, 0]));
    }
    // Phase 2 (6-14s): scripted joint control.
    else if (t < 14) {
      applyCards('joints');
      applyJoints(t);
      fire('hide-ik-marker-1', () => targetController.setTargetVisible(false));
    }
    // Phase 3 (14-22s): interactive IK to two targets.
    else if (t < 22) {
      applyCards('ik');
      fire('ik-1', () => {
        targetController.setTargetVisible(true);
        targetController.moveToPose({ position: { x: 2.6, y: 1.6, z: 0.6 }, orientation: DOWNWARD });
      });
      if (t >= 17.5) fire('ik-2', () => targetController.moveToPose({ position: { x: 1.4, y: 2.2, z: -0.8 }, orientation: DOWNWARD }));
    }
    // Phase 4 (22-34s): automatic pick and place with the task log open.
    else if (t < 34) {
      applyCards('task');
      fire('spawn', () => {
        workbench.setTargetMode('grabTask');
        pickPlaceController.updateControls();
      });
      if (t >= 23) fire('start-task', () => pickPlaceController.start());
    }
    // Phase 5 (34-40s): sensor telemetry finale.
    else {
      applyCards('finale');
    }
    applyCamera(t);
  }

  // Screenshot helper: show the kinematics learning card with the FK tour at a
  // given step, used by the capture script for the README shot.
  function showLearning(step = 8) {
    const manager = workspaceManager.cardManager;
    for (const id of ALL_CARD_IDS) manager.applyCardState(id, { visible: false, collapsed: false });
    manager.applyCardState('learning', { x: 24, y: 96, width: 720, height: 520, visible: true, collapsed: false, zIndex: 40 });
    manager.applyCardState('robotStatus', { x: 768, y: 96, width: 280, height: 205, visible: true, collapsed: false, zIndex: 40 });
    runtime.learningController.setMode('fk');
    runtime.learningController.setStep(step);
  }

  return { apply, showLearning, DEMO_DURATION };
}

// Utility used by demo_timeline consumers that want degree-based poses.
export function poseDegrees(x, y, z, rollDeg, pitchDeg, yawDeg) {
  return { position: { x, y, z }, orientation: { roll: rollDeg * DEG, pitch: pitchDeg * DEG, yaw: yawDeg * DEG } };
}
