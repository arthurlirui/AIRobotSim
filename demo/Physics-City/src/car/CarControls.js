import { MathUtils, Quaternion, Vector3 } from "three";
import { CAR_LAYOUT } from "./carLayout.js";
import { rideHeight } from "./createCarPhysics.js";
const STEER_RATE = 2.5;
const STEER_RETURN_RATE = 4;
const REVERSE_BELOW_SPEED = 0.5;
const UP = new Vector3(0, 1, 0);
const forward = new Vector3();
const upright = new Quaternion();
class CarControls {
  constructor(body, vehicle, target) {
    this.body = body;
    this.vehicle = vehicle;
    this.target = target;
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }
  pressed = /* @__PURE__ */ new Set();
  onKeyDown = (event) => {
    this.pressed.add(event.code);
    if (event.code === "KeyR" && !event.repeat) this.putBackOnWheels();
  };
  onKeyUp = (event) => this.pressed.delete(event.code);
  onBlur = () => this.pressed.clear();
  update(frameDelta) {
    const accelerating = this.isPressed("KeyW", "ArrowUp");
    const braking = this.isPressed("KeyS", "ArrowDown");
    const speed = this.vehicle.forwardSpeed(this.body);
    this.vehicle.throttle = 0;
    this.vehicle.brake = 0;
    if (accelerating) {
      if (speed < -REVERSE_BELOW_SPEED) this.vehicle.brake = 1;
      else this.vehicle.throttle = 1;
    } else if (braking) {
      if (speed > REVERSE_BELOW_SPEED) this.vehicle.brake = 1;
      else this.vehicle.throttle = -1;
    }
    this.vehicle.handbrake = this.isPressed("Space");
    const steerTarget = (this.isPressed("KeyA", "ArrowLeft") ? 1 : 0) - (this.isPressed("KeyD", "ArrowRight") ? 1 : 0);
    const rate = steerTarget === 0 ? STEER_RETURN_RATE : STEER_RATE;
    const change = MathUtils.clamp(steerTarget - this.vehicle.steering, -rate * frameDelta, rate * frameDelta);
    this.vehicle.steering += change;
  }
  dispose() {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.onBlur);
  }
  isPressed(...codes) {
    return codes.some((code) => this.pressed.has(code));
  }
  /** Stands the car back on its wheels where it is, a little above the road, facing the way it was. */
  putBackOnWheels() {
    forward.set(0, 0, 1).applyQuaternion(this.body.quaternion).setY(0);
    const heading = forward.lengthSq() > 1e-6 ? Math.atan2(forward.x, forward.z) : 0;
    this.body.setPose(this.body.position.clone().setY(rideHeight(CAR_LAYOUT) + 0.3), upright.setFromAxisAngle(UP, heading));
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
  }
}
export {
  CarControls
};
