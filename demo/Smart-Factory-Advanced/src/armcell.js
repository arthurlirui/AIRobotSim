// Robotic work cell — the six-axis arm from the Robot Arm Simulator is
// embedded here as a factory component. Keyframe poses (approach / pick /
// place) are solved once at startup with the damped least-squares IK; the
// runtime state machine then replays them with joint-space interpolation,
// exactly how a real cell program is taught offline and executed on the floor.
import * as THREE from 'three';
import { createRobotArm } from './robot/RobotArm.js';
import { inverseKinematics } from './kinematics/inverse.js';

const DOWNWARD_TOOL_POSE = { roll: 0, pitch: 0, yaw: -Math.PI / 2 };
const APPROACH_CLEARANCE = 0.4;
const GRIP_TCP_OFFSET = 0.19;

const CRATE_SIZE = 0.34;
const CRATE_MAT = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.25, roughness: 0.55 });
const CRATE_EDGE_MAT = new THREE.MeshStandardMaterial({ color: 0x8a5f1e, metalness: 0.4, roughness: 0.5 });

export function createCrate(scene, position) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE), CRATE_MAT);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  for (const sz of [CRATE_SIZE + 0.015, CRATE_SIZE * 0.62]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), CRATE_EDGE_MAT);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sz, sz, sz)),
      new THREE.LineBasicMaterial({ color: 0x5c3d10 }),
    );
    group.add(frame.clone(), wire);
  }
  group.position.copy(position);
  scene.add(group);
  return group;
}

function lerpAngles(from, to, k) {
  return from.map((angle, index) => angle + (to[index] - angle) * k);
}

function easeInOut(k) {
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

// Phase table: [name, duration, fromKey, toKey, gripperOpenAtEnd]
function buildPhases() {
  return [
    { name: 'MOVE TO PICK', duration: 1.7, from: 'HOME', to: 'PICK_APPROACH' },
    { name: 'DESCEND', duration: 0.7, from: 'PICK_APPROACH', to: 'PICK' },
    { name: 'GRIP', duration: 0.4, from: 'PICK', to: 'PICK', grip: 'close' },
    { name: 'LIFT', duration: 0.7, from: 'PICK', to: 'PICK_APPROACH' },
    { name: 'TRANSFER', duration: 1.6, from: 'PICK_APPROACH', to: 'PLACE_APPROACH' },
    { name: 'PLACE DOWN', duration: 0.7, from: 'PLACE_APPROACH', to: 'PLACE' },
    { name: 'RELEASE', duration: 0.4, from: 'PLACE', to: 'PLACE', grip: 'open' },
    { name: 'PLACE UP', duration: 0.7, from: 'PLACE', to: 'PLACE_APPROACH' },
    { name: 'RETURN', duration: 1.6, from: 'PLACE_APPROACH', to: 'HOME' },
  ];
}

export function createArmCell(scene, { name, base, pickPoint, standPoint, startDelay = 0, feedZ = null }) {
  const robot = createRobotArm(scene);
  robot.object3D.position.copy(base);

  const toLocal = (world) => new THREE.Vector3(world.x - base.x, world.y, world.z - base.z);

  // --- Offline IK program: solve every keyframe once, record solver stats.
  const pickTCP = new THREE.Vector3(pickPoint.x, pickPoint.y + GRIP_TCP_OFFSET, pickPoint.z);
  const placeTCP = new THREE.Vector3(standPoint.x, standPoint.y + GRIP_TCP_OFFSET, standPoint.z);

  const homeAngles = [0, 34, -58, 0, 30, 0];
  const keyframeDefs = {
    HOME: { angles: homeAngles.slice(), target: null },
    PICK_APPROACH: { target: pickTCP.clone().add(new THREE.Vector3(0, APPROACH_CLEARANCE, 0)) },
    PICK: { target: pickTCP },
    PLACE_APPROACH: { target: placeTCP.clone().add(new THREE.Vector3(0, APPROACH_CLEARANCE, 0)) },
    PLACE: { target: placeTCP },
  };

  const keyframes = {};
  const ikStats = [];
  let previous = homeAngles.map((deg) => THREE.MathUtils.degToRad(deg));
  for (const [key, def] of Object.entries(keyframeDefs)) {
    if (!def.target) {
      keyframes[key] = def.angles.slice();
      continue;
    }
    const local = toLocal(def.target);
    // Seed J1 toward the target so the solver starts in the right quadrant
    // (a y-axis rotation maps the arm's +x reach toward -z).
    const seed = previous.slice();
    seed[0] = Math.atan2(-local.z, local.x);
    const solution = inverseKinematics(
      { position: local, orientation: DOWNWARD_TOOL_POSE },
      seed,
      null,
      { maxIterations: 220 },
    );
    const acceptable = solution.converged
      || (solution.positionError <= 0.025 && solution.orientationError <= THREE.MathUtils.degToRad(5));
    if (!acceptable) {
      throw new Error(`${name}: IK failed for keyframe ${key} (posErr=${solution.positionError.toFixed(3)}m)`);
    }
    keyframes[key] = solution.angles.map((rad) => THREE.MathUtils.radToDeg(rad));
    ikStats.push({ keyframe: key, iterations: solution.iterations, positionError: solution.positionError });
    previous = solution.angles;
  }

  // Apply home pose immediately.
  keyframes.HOME.forEach((angle, index) => robot.setJointAngle(index, angle));
  robot.endEffector.setGripperOpen(true);

  // --- Crates on the inbound conveyor.
  const queueSpacing = 0.62;
  const crates = [];
  function spawnCrate(slot, fromFeed = false) {
    const z = fromFeed && feedZ != null ? feedZ : pickPoint.z - queueSpacing * slot;
    const position = new THREE.Vector3(pickPoint.x, pickPoint.y, z);
    const crate = createCrate(scene, position);
    crate.userData.slot = slot;
    crates.push(crate);
    return crate;
  }
  for (let slot = 1; slot <= 3; slot += 1) spawnCrate(slot);

  const cell = {
    name,
    robot,
    base: base.clone(),
    keyframes,
    ikStats,
    phases: buildPhases(),
    phaseIndex: 0,
    phaseElapsed: 0,
    elapsed: -startDelay,
    running: false,
    faulted: false,
    heldCrate: null,
    standCrate: null,
    cycles: 0,
    lastCycleTime: 0,
    cycleStart: 0,
    simElapsed: 0,
    gripCount: 0,
    state: 'STARTING',
    gripperOpen: true,
    crates,
    pickPoint: pickPoint.clone(),
    standPoint: standPoint.clone(),

    fault() {
      if (cell.faulted) return;
      cell.faulted = true;
      cell.state = 'FAULT';
    },

    repair() {
      if (!cell.faulted) return;
      cell.faulted = false;
      cell.state = cell.phases[cell.phaseIndex].name;
    },

    attachHeldCrateVisual(crate) {
      // Hang the crate just below the gripper fingers (end-effector local +x
      // maps to world -y in the tool-down pose).
      crate.position.set(1.06, 0, 0);
      robot.endEffector.object3D.add(crate);
    },

    update(dt, hooks = {}) {
      cell.simElapsed += dt;
      const active = !cell.faulted && cell.elapsed >= 0;

      if (cell.faulted) {
        cell.state = 'FAULT';
        return;
      }
      if (cell.elapsed < 0) {
        cell.elapsed += dt;
        cell.state = 'IDLE';
        return;
      }

      const phase = cell.phases[cell.phaseIndex];
      cell.phaseElapsed += dt;
      cell.state = phase.name;

      // Flow control: hold above the output stand until the AGV collects the
      // previous crate — mirrors a real cell interlock.
      if (phase.name === 'TRANSFER' && cell.standCrate) {
        cell.state = 'WAIT STAND';
        return;
      }

      const from = keyframes[phase.from];
      const to = keyframes[phase.to];
      const k = easeInOut(Math.min(cell.phaseElapsed / phase.duration, 1));
      const angles = phase.from === phase.to ? from : lerpAngles(from, to, k);
      angles.forEach((angle, index) => robot.setJointAngle(index, angle));

      if (phase.grip === 'close') {
        const grip = 1 - Math.min(cell.phaseElapsed / phase.duration, 1);
        robot.endEffector.setGripperOpening(grip);
        cell.gripperOpen = grip > 0.5;
        if (cell.phaseElapsed >= phase.duration && !cell.heldCrate && crates.length > 0) {
          const crate = crates.shift();
          cell.heldCrate = crate;
          cell.attachHeldCrateVisual(crate);
          cell.gripCount += 1;
          if (hooks.onGrip) hooks.onGrip(cell);
          // Advance the queue and feed a new crate from the machine.
          crates.forEach((c) => { c.userData.slot -= 1; });
          spawnCrate(3, true);
        }
      } else if (phase.grip === 'open') {
        const grip = Math.min(cell.phaseElapsed / phase.duration, 1);
        robot.endEffector.setGripperOpening(grip);
        cell.gripperOpen = grip > 0.5;
        if (cell.phaseElapsed >= phase.duration && cell.heldCrate) {
          const crate = cell.heldCrate;
          cell.heldCrate = null;
          scene.attach(crate);
          crate.position.set(standPoint.x, standPoint.y, standPoint.z);
          crate.rotation.set(0, 0, 0);
          cell.standCrate = crate;
          cell.cycles += 1;
          cell.lastCycleTime = cell.simElapsed - cell.cycleStart;
          cell.cycleStart = cell.simElapsed;
          if (hooks.onPlace) hooks.onPlace(cell);
        }
      } else {
        robot.endEffector.setGripperOpening(cell.heldCrate ? 0 : 1);
      }

      // Queue crates creep toward the stop position (upstream is -z).
      for (const crate of crates) {
        const targetZ = pickPoint.z - queueSpacing * crate.userData.slot;
        const dz = targetZ - crate.position.z;
        if (Math.abs(dz) > 1e-4) crate.position.z += Math.sign(dz) * Math.min(Math.abs(dz), dt * 1.6);
      }

      if (cell.phaseElapsed >= phase.duration) {
        cell.phaseElapsed = 0;
        cell.phaseIndex = (cell.phaseIndex + 1) % cell.phases.length;
        if (cell.phaseIndex === 0) cell.phaseElapsed = 0;
      }
    },

    /** Remove the crate from the output stand (AGV pickup). */
    takeStandCrate() {
      const crate = cell.standCrate;
      cell.standCrate = null;
      return crate;
    },

    get conveyorActive() {
      return !cell.faulted && cell.elapsed >= 0;
    },
  };

  cell.cycleStart = startDelay;
  return cell;
}
