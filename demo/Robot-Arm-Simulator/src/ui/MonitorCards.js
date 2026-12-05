import { onWorkspaceEvent } from '../events.js';

export class MonitorCards {
  constructor({ robot, workbench, taskController }) {
    this.robot = robot; this.workbench = workbench; this.taskController = taskController;
    this.eventLog = document.getElementById('workspace-event-log');
    this.joints = document.getElementById('data-joints');
    this.pose = document.getElementById('data-pose');
    this.taskState = document.getElementById('data-task-state');
    this.workpieceCount = document.getElementById('data-workpieces');
    this.elapsed = 0;
    this.record('Simulator ready; the event log keeps the last 24 entries.');
  }

  record(message) {
    if (!this.eventLog) return;
    const item = document.createElement('li');
    item.textContent = new Date().toLocaleTimeString('en-US', { hour12: false }) + '  ' + message;
    this.eventLog.prepend(item);
    while (this.eventLog.children.length > 24) this.eventLog.lastElementChild.remove();
  }

  update(deltaSeconds) {
    this.elapsed += Math.max(0, deltaSeconds || 0);
    if (this.elapsed < 0.25) return;
    this.elapsed = 0;
    const angles = this.robot.jointAngles.map((value) => Number(value.toFixed(1)) + '°').join(' · ');
    const position = this.robot.getEndEffectorPose().position;
    this.joints.textContent = angles;
    this.pose.textContent = [position.x, position.y, position.z].map((value) => value.toFixed(2)).join(', ') + ' m';
    this.taskState.textContent = this.taskController.state;
    this.workpieceCount.textContent = String(this.workbench.getAvailableWorkpieces().length);
  }
}
