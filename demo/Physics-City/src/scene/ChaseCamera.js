import { Vector3 } from "three";
const CHASE_OFFSET = new Vector3(0, 3.2, -8);
const LOOK_AHEAD = 4;
const OVERHEAD_OFFSET = new Vector3(0, 45, -12);
const FOLLOW_RATE = 5;
const desired = new Vector3();
const lookAt = new Vector3();
const forward = new Vector3();
class ChaseCamera {
  constructor(camera, target) {
    this.camera = camera;
    this.target = target;
    this.update(1);
  }
  overhead = false;
  toggleView() {
    this.overhead = !this.overhead;
  }
  update(frameDelta) {
    forward.set(0, 0, 1).applyQuaternion(this.target.quaternion).setY(0);
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
    forward.normalize();
    const offset = this.overhead ? OVERHEAD_OFFSET : CHASE_OFFSET;
    desired.copy(this.target.position).addScaledVector(forward, offset.z).setY(this.target.position.y + offset.y);
    const catchUp = 1 - Math.exp(-FOLLOW_RATE * frameDelta);
    this.camera.position.lerp(desired, catchUp);
    lookAt.copy(this.target.position).addScaledVector(forward, LOOK_AHEAD);
    this.camera.lookAt(lookAt);
  }
}
export {
  ChaseCamera
};
