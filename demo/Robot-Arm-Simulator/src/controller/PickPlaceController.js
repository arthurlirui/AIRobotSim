const STATES = ['IDLE', 'SCAN', 'MOVE', 'GRAB', 'PLACE'];
const DOWNWARD_TOOL_POSE = { roll: 0, pitch: 0, yaw: -Math.PI / 2 };

export class PickPlaceController {
  constructor({ robot, workbench, targetController, rootElement = document }) {
    if (!robot || !workbench || !targetController) throw new TypeError('PickPlaceController is missing robot, workbench or target controller.');
    this.robot = robot;
    this.workbench = workbench;
    this.targetController = targetController;
    this.stateElement = rootElement.getElementById('task-state');
    this.logElement = rootElement.getElementById('task-log');
    this.startButton = rootElement.getElementById('start-pick-place');
    this.spawnButton = rootElement.getElementById('spawn-workpieces');
    this.stopButton = rootElement.getElementById('stop-pick-place');
    this.recoveryButton = rootElement.getElementById('release-held-part');
    if (!this.stateElement || !this.logElement || !this.startButton || !this.spawnButton || !this.stopButton || !this.recoveryButton) {
      throw new Error('Pick-and-place panel is missing status, log or task buttons.');
    }

    this.state = 'IDLE';
    this.running = false;
    this.stateElapsed = 0;
    this.currentPart = null;
    this.stopAfterPlace = false;
    this.placePhase = 'move';
    this.runToken = 0;
    this.removeListeners = [];
    this.onStartClick = () => this.start();
    this.onSpawnClick = () => this.spawnWorkpieces();
    this.onStopClick = () => this.stop();
    this.onRecoveryClick = () => this.recoverHeldPart();
    this.startButton.addEventListener('click', this.onStartClick);
    this.spawnButton.addEventListener('click', this.onSpawnClick);
    this.stopButton.addEventListener('click', this.onStopClick);
    this.recoveryButton.addEventListener('click', this.onRecoveryClick);
    this.removeListeners.push(() => this.startButton.removeEventListener('click', this.onStartClick));
    this.removeListeners.push(() => this.spawnButton.removeEventListener('click', this.onSpawnClick));
    this.removeListeners.push(() => this.stopButton.removeEventListener('click', this.onStopClick));
    this.removeListeners.push(() => this.recoveryButton.removeEventListener('click', this.onRecoveryClick));
    this.setState('IDLE');
    this.writeLog('System ready, vision camera connected.');
    this.updateControls();
  }

  start() {
    if (this.running || this.state !== 'IDLE') return;
    if (this.workbench.getAvailableWorkpieces().length === 0) {
      this.writeLog('No workpieces to pick; spawn some first.');
      return;
    }
    this.running = true;
    this.stopAfterPlace = false;
    this.runToken += 1;
    this.robot.endEffector.setGripperOpen(true);
    this.transition('SCAN', 'Scanning the workbench.');
    this.updateControls();
  }

  stop() {
    if (!this.running) return;
    if (this.state === 'PLACE' && this.currentPart?.status === 'held') {
      this.stopAfterPlace = true;
      this.writeLog('Stop requested; the arm will stop after finishing the current placement.');
      this.updateControls();
      return;
    }
    this.running = false;
    this.runToken += 1;
    this.targetController.cancelMotion();
    if (this.currentPart?.status === 'available') this.workbench.setHighlight(this.currentPart, false);
    this.currentPart = null;
    this.robot.endEffector.setGripperOpen(true);
    this.transition('IDLE', 'Automatic pick-and-place stopped.');
    this.updateControls();
  }

  spawnWorkpieces() {
    if (this.running) return;
    try {
      const count = this.workbench.spawnRandomWorkpieces(5);
      this.writeLog(`Spawned ${count} random workpieces: cubes, spheres or machined parts.`);
    } catch (error) {
      this.writeLog(error.message || 'Failed to spawn workpieces.');
    }
    this.updateControls();
  }

  recoverHeldPart() {
    if (this.state !== 'IDLE' || this.currentPart?.status !== 'held') return;
    try {
      this.robot.endEffector.setGripperOpen(true);
      this.workbench.place(this.currentPart);
      this.writeLog('The held workpiece was placed safely on the tray.');
      this.currentPart = null;
      this.transition('IDLE', 'Workpiece placed safely.');
    } catch (error) {
      this.writeLog('Safe placement failed: ' + (error.message || 'unknown error'));
    }
  }

  transition(nextState, message) {
    if (!STATES.includes(nextState)) throw new RangeError(`Unknown pick state: ${nextState}`);
    this.state = nextState;
    this.stateElapsed = 0;
    this.stateElement.textContent = nextState;
    this.stateElement.dataset.state = nextState.toLowerCase();
    if (message) this.writeLog(`[${nextState}] ${message}`);
    this.updateControls();
  }

  update(deltaSeconds) {
    if (!this.running) return;
    this.stateElapsed += deltaSeconds;

    if (this.state === 'SCAN' && this.stateElapsed >= 0.45) this.scanForWorkpiece();
    if (this.state === 'GRAB') this.updateGrasp(deltaSeconds);
    if (this.state === 'PLACE' && this.placePhase === 'release') this.updateRelease(deltaSeconds);
  }

  scanForWorkpiece() {
    let detection;
    try {
      detection = this.workbench.detectNextTarget();
    } catch (error) {
      this.running = false;
      this.transition('IDLE', 'Vision scan failed: ' + (error?.message || 'unknown error'));
      return;
    }
    if (!detection) {
      this.running = false;
      this.currentPart = null;
      const message = this.workbench.getAvailableWorkpieces().length === 0
        ? 'This batch of workpieces is done.'
        : 'No graspable workpiece detected in the camera view.';
      this.transition('IDLE', message);
      return;
    }

    this.currentPart = detection.part;
    const position = detection.position;
    this.writeLog(`Vision detected ${this.currentPart.label} ${this.currentPart.id}, confidence ${(detection.confidence * 100).toFixed(1)}%, position ${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)} m.`);
    this.transition('MOVE', 'Computing grasp pose and running IK.');
    this.moveToPick(detection, this.runToken);
  }

  moveToPick(detection, token) {
    const pickPose = { position: detection.position, orientation: DOWNWARD_TOOL_POSE };
    const approachPose = {
      position: { x: detection.position.x, y: detection.position.y + 0.3, z: detection.position.z },
      orientation: DOWNWARD_TOOL_POSE,
    };
    Promise.resolve().then(() => this.targetController.moveToPose(approachPose))
      .then((approachResult) => {
        if (!this.isCurrentRun(token)) return null;
        if (approachResult?.cancelled) {
          this.abortBeforeGrip(token, 'Manual control interrupted the pick motion.');
          return null;
        }
        if (!this.motionReachedTarget(approachResult)) return approachResult;
        return this.targetController.moveToPose(pickPose);
      })
      .then((result) => {
        if (!this.isCurrentRun(token) || !result) return;
        if (result.cancelled) {
          this.abortBeforeGrip(token, 'Manual control interrupted the pick motion.');
          return;
        }
        if (!this.motionReachedTarget(result)) {
          this.workbench.markFailed(this.currentPart);
          this.writeLog(`Grasp pose unreachable; skipped ${this.currentPart.id}.`);
          this.currentPart = null;
          this.transition('SCAN', 'Continuing with the next workpiece.');
          return;
        }
        this.transition('GRAB', 'Arm above the workpiece, gripper ready to close.');
      })
      .catch((error) => this.handleMotionError(error, token));
  }

  updateGrasp(deltaSeconds) {
    const duration = 0.48;
    const progress = Math.min(1, this.stateElapsed / duration);
    this.robot.endEffector.setGripperOpening(1 - progress);
    if (progress < 1) return;

    try {
      this.workbench.pick(this.currentPart, this.robot.endEffector);
      this.writeLog(`Gripper closed on ${this.currentPart.id}.`);
      this.transition('PLACE', 'Planning the placement pose.');
      this.moveToPlace(this.currentPart, this.runToken);
    } catch (error) {
      this.workbench.markFailed(this.currentPart);
      this.writeLog('Grasp failed: ' + (error.message || 'unknown error'));
      this.currentPart = null;
      this.robot.endEffector.setGripperOpen(true);
      this.transition('SCAN', 'Continuing detection.');
    }
  }

  moveToPlace(part, token) {
    this.placePhase = 'move';
    const pose = this.workbench.getPlacementPose(part);
    Promise.resolve().then(() => this.targetController.moveToPose(pose))
      .then((result) => {
        if (!this.isCurrentRun(token)) return;
        if (result?.cancelled) {
          this.finishWithHeldPart('Manual control interrupted the place motion.');
          return;
        }
        if (!this.motionReachedTarget(result)) {
          this.writeLog('Placement pose unreachable; trying a safe placement instead.');
          this.targetController.moveToPose({
            position: { x: 2.7, y: pose.position.y + 0.15, z: 0 },
            orientation: DOWNWARD_TOOL_POSE,
          }).then((fallback) => {
            if (!this.isCurrentRun(token)) return;
            if (fallback?.cancelled) {
              this.finishWithHeldPart('Manual control interrupted the safe placement motion.');
              return;
            }
            if (!this.motionReachedTarget(fallback)) {
              this.finishWithHeldPart('Safe placement pose unreachable; task stopped.');
              return;
            }
            this.beginRelease();
          }).catch((error) => this.handleMotionError(error, token));
          return;
        }
        this.beginRelease();
      })
      .catch((error) => this.handleMotionError(error, token));
  }

  beginRelease() {
    this.placePhase = 'release';
    this.stateElapsed = 0;
    this.gripperOpeningAtRelease = this.robot.endEffector.gripperOpening;
    this.writeLog('Placement pose reached, opening the gripper.');
  }

  updateRelease() {
    const duration = 0.38;
    const progress = Math.min(1, this.stateElapsed / duration);
    const opening = this.gripperOpeningAtRelease + (1 - this.gripperOpeningAtRelease) * progress;
    this.robot.endEffector.setGripperOpening(opening);
    if (progress < 1) return;

    try {
      this.workbench.place(this.currentPart, this.robot.endEffector);
      this.writeLog(`Placed ${this.currentPart.id}.`);
      this.currentPart = null;
      if (this.stopAfterPlace) {
        this.running = false;
        this.transition('IDLE', 'Current placement finished; automatic pick-and-place stopped.');
      } else {
        this.transition('SCAN', 'Continuing to scan the workbench.');
      }
    } catch (error) {
      this.finishWithHeldPart('Placement failed: ' + (error.message || 'unknown error'));
    }
  }

  finishWithHeldPart(message) {
    this.running = false;
    this.runToken += 1;
    this.targetController.cancelMotion();
    this.writeLog(message + ' The gripper still holds a workpiece; safe placement is available.');
    this.transition('IDLE', 'Task stopped; the workpiece is still held by the gripper.');
  }

  abortBeforeGrip(token, message) {
    if (!this.isCurrentRun(token)) return;
    this.running = false;
    this.runToken += 1;
    if (this.currentPart?.status === 'available') this.workbench.setHighlight(this.currentPart, false);
    this.currentPart = null;
    this.robot.endEffector.setGripperOpen(true);
    this.writeLog(message);
    this.transition('IDLE', 'Automatic pick-and-place stopped.');
  }

  handleMotionError(error, token) {
    if (!this.isCurrentRun(token)) return;
    this.writeLog('Motion planning failed: ' + (error?.message || 'invalid target pose') + '.');
    if (this.currentPart?.status === 'held') {
      this.finishWithHeldPart('Automatic pick-and-place aborted.');
      return;
    }
    this.running = false;
    this.runToken += 1;
    this.targetController.cancelMotion();
    if (this.currentPart?.status === 'available') this.workbench.setHighlight(this.currentPart, false);
    this.currentPart = null;
    this.transition('IDLE', 'Motion planning failed; task stopped.');
  }

  motionReachedTarget(result) {
    const solution = result?.solution;
    return !result?.cancelled && solution
      && (solution.converged || (solution.positionError <= 0.025 && solution.orientationError <= 5 * Math.PI / 180));
  }

  isCurrentRun(token) {
    return this.running && token === this.runToken;
  }

  setState(state) {
    this.stateElement.textContent = state;
    this.stateElement.dataset.state = state.toLowerCase();
  }

  writeLog(message) {
    const item = this.logElement.ownerDocument.createElement('li');
    item.textContent = new Date().toLocaleTimeString('en-US', { hour12: false }) + '  ' + message;
    this.logElement.appendChild(item);
    while (this.logElement.children.length > 24) this.logElement.firstElementChild.remove();
    this.logElement.scrollTop = this.logElement.scrollHeight;
  }

  updateControls() {
    this.startButton.disabled = this.running || this.workbench.getAvailableWorkpieces().length === 0;
    this.spawnButton.disabled = this.running;
    this.stopButton.disabled = !this.running || this.stopAfterPlace;
    this.stopButton.textContent = this.stopAfterPlace ? 'Stop after placing' : 'Stop';
    this.recoveryButton.disabled = this.running || this.currentPart?.status !== 'held';
  }

  dispose() {
    this.running = false;
    this.runToken += 1;
    this.targetController.cancelMotion();
    this.removeListeners.forEach((removeListener) => removeListener());
  }
}

export const PickPlaceStates = STATES.slice();
