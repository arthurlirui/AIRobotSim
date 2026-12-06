import { Vector3 } from "three";
import { RaycastVehicle } from "@eulerjs/vehicle";
const AIR_DENSITY = 1.2;
const dragForce = new Vector3();
class Vehicle {
  constructor(layout) {
    this.layout = layout;
    this.raycast = new RaycastVehicle({
      wheels: layout.wheels.map((wheel) => ({
        mount: wheel.mount,
        radius: layout.wheelRadius,
        suspensionLength: layout.suspensionLength,
        springStiffness: layout.springStiffness,
        springDamping: layout.springDamping,
        grip: layout.grip,
        rollingResistance: layout.rollingResistance
      }))
    });
    this.drivenWheelCount = layout.wheels.filter((wheel) => wheel.driven).length;
  }
  /** Engine, from -1 (full reverse) to 1 (full forward). */
  throttle = 0;
  /** Brake pedal, from 0 to 1. */
  brake = 0;
  /** Steering, from -1 (full right) to 1 (full left). */
  steering = 0;
  /** Locks the rear wheels and lets them slide. */
  handbrake = false;
  raycast;
  drivenWheelCount;
  /** The wheels, and what each was doing on the last step. */
  get wheels() {
    return this.raycast.wheels;
  }
  /** How fast the car is going forward, in m/s; negative when reversing. */
  forwardSpeed(body) {
    return this.raycast.forwardSpeed(body);
  }
  fixedUpdate(body, timestep, world) {
    const speed = this.forwardSpeed(body);
    const steerAngle = this.steering * this.layout.maxSteerAngle / (1 + Math.abs(speed) / this.layout.steerHalvingSpeed);
    const driveForce = this.driveForce(speed) / this.drivenWheelCount;
    this.layout.wheels.forEach((layout, index) => {
      const wheel = this.raycast.wheels[index];
      const rearLocked = this.handbrake && !layout.steered;
      wheel.steerAngle = layout.steered ? steerAngle : 0;
      wheel.driveForce = layout.driven ? driveForce : 0;
      wheel.brakeForce = (rearLocked ? 1 : this.brake) * this.layout.brakeForce / this.layout.wheels.length;
      wheel.grip = rearLocked ? this.layout.handbrakeGrip : this.layout.grip;
    });
    this.raycast.fixedUpdate(body, timestep, world);
    this.applyAirDrag(body);
  }
  /** Force at the driven wheels: the engine's full push at low speed, its power over the speed beyond. */
  driveForce(speed) {
    if (this.throttle === 0) return 0;
    const pushLimit = this.layout.enginePower / Math.max(Math.abs(speed), 1);
    const force = Math.min(this.layout.engineForce, pushLimit) * this.throttle;
    return this.throttle < 0 ? force * this.layout.reverseFraction : force;
  }
  applyAirDrag(body) {
    const airSpeed = body.velocity.length();
    body.applyForce(dragForce.copy(body.velocity).multiplyScalar(-0.5 * AIR_DENSITY * this.layout.dragArea * airSpeed));
  }
}
export {
  Vehicle
};
