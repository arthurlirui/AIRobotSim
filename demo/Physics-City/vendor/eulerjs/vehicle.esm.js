/* @eulerjs/vehicle 0.2.2 | MIT | https://github.com/QusaiAlbonni/eulerjs | npm dist bundled unmodified via esbuild */

// pkg-vehicle/package/dist/RaycastVehicle.js
import { Vector3 } from "three";
var Wheel = class {
  mount;
  radius;
  suspensionLength;
  springStiffness;
  springDamping;
  /** Change it to make the tyre slide more or less, as a handbrake does to the rear tyres. */
  grip;
  rollingResistance;
  /** In kg·m². */
  inertia;
  peakSlipAngle;
  peakSlipRatio;
  slidingGrip;
  loadSensitivity;
  nominalLoad;
  /** The tyre curve's shape and stiffness (Pacejka's C and B), from `slidingGrip`. */
  curveShape;
  curveStiffness;
  /** How far the wheel is turned about its strut, in radians: positive turns it to the body's left. */
  steerAngle = 0;
  /** The force the engine drives the tyre forward with, in newtons; negative drives it backward. */
  driveForce = 0;
  /** The most force the brake slows the wheel with, in newtons. It stops the wheel, but never drives it backward. */
  brakeForce = 0;
  /** With `tyres: 'slip'`: the torque the engine drives the wheel with, in N·m; negative drives it backward. `driveForce` adds to it, times the radius. */
  driveTorque = 0;
  /** With `tyres: 'slip'`: the most torque the brake slows the wheel's spin with, in N·m. `brakeForce` adds to it, times the radius. */
  brakeTorque = 0;
  /** Whether the tyre was on the ground on the last step. */
  onGround = false;
  /** How far its spring was compressed, in metres; 0 off the ground. */
  compression = 0;
  /** How hard the ground pushed on the tyre, in newtons. */
  load = 0;
  /** Whether the tyre was asked for more grip than it has, and slid; with `tyres: 'slip'`, whether it was past its peak. */
  sliding = false;
  /** With `tyres: 'slip'`: how fast the wheel spins about its axle, in rad/s, positive rolling forward. */
  spinSpeed = 0;
  /** With `tyres: 'slip'`: (spin × radius − speed) / speed on the last step: positive spinning up, −1 locked. */
  slipRatio = 0;
  /** With `tyres: 'slip'`: the angle between where the tyre points and where it goes, in radians, positive sliding to its left. */
  slipAngle = 0;
  /** How far the wheel has turned about its axle, in radians, for drawing it. */
  spinAngle = 0;
  /** Where the tyre touched the ground, and the ground's normal there, in world space. */
  contactPoint = new Vector3();
  contactNormal = new Vector3();
  /** What it stood on. */
  ground;
  /** What `RaycastVehicleOptions.surface` said the ground was like where it touched, on the last step. */
  surface;
  /** Where the wheel's centre is, in world space, for drawing it. */
  center = new Vector3();
  constructor(options) {
    this.mount = options.mount.clone();
    this.radius = options.radius;
    this.suspensionLength = options.suspensionLength;
    this.springStiffness = options.springStiffness;
    this.springDamping = options.springDamping;
    this.grip = options.grip ?? 1;
    this.rollingResistance = options.rollingResistance ?? 0.015;
    this.inertia = options.inertia ?? 1;
    this.peakSlipAngle = options.peakSlipAngle ?? 0.1;
    this.peakSlipRatio = options.peakSlipRatio ?? 0.1;
    this.slidingGrip = options.slidingGrip ?? 0.75;
    this.loadSensitivity = options.loadSensitivity ?? 0.1;
    this.nominalLoad = options.nominalLoad;
    if (!(this.slidingGrip > 0 && this.slidingGrip < 1))
      throw new RangeError(`slidingGrip must be above 0 and below 1, not ${this.slidingGrip}`);
    this.curveShape = 2 - 2 / Math.PI * Math.asin(this.slidingGrip);
    this.curveStiffness = Math.tan(Math.PI / (2 * this.curveShape));
  }
};
var LEAST_GROUND_FACING = 0.34;
var up = new Vector3();
var down = new Vector3();
var mount = new Vector3();
var forward = new Vector3();
var side = new Vector3();
var contactVelocity = new Vector3();
var groundVelocity = new Vector3();
var contact = new Vector3();
var force = new Vector3();
var leverArm = new Vector3();
var turnPerImpulse = new Vector3();
var stopImpulse = new Vector3();
var tyreForce = { along: 0, side: 0 };
var slipForce = { along: 0, side: 0 };
var BUMP_STOP_RECOVERY = 0.2;
var SLIP_TYRES_FROM = 2;
var SLIP_TYRES_FULLY = 4;
var LEAST_SLIP_SPEED = 1;
var SPIN_STEPS = 4;
var BRAKED_STANDSTILL = 0.01;
var RaycastVehicle = class {
  wheels;
  localUp;
  localForward;
  sidewaysResponse;
  tyres;
  surface;
  constructor(options) {
    this.wheels = options.wheels.map((wheel) => new Wheel(wheel));
    this.localUp = (options.up ?? new Vector3(0, 1, 0)).clone().normalize();
    this.localForward = (options.forward ?? new Vector3(0, 0, 1)).clone().normalize();
    this.sidewaysResponse = options.sidewaysResponse ?? 0.5;
    this.tyres = options.tyres ?? "grip";
    this.surface = options.surface;
  }
  /** How fast the body is going forward, in m/s; negative going backward. */
  forwardSpeed(body) {
    return body.velocity.dot(body.directionToWorld(forward.copy(this.localForward)));
  }
  fixedUpdate(body, timestep, world) {
    body.directionToWorld(up.copy(this.localUp));
    down.copy(up).negate();
    for (const wheel of this.wheels)
      this.updateWheel(body, wheel, timestep, world);
  }
  updateWheel(body, wheel, timestep, world) {
    body.pointToWorld(wheel.mount, mount);
    const reach = wheel.suspensionLength + wheel.radius;
    const hit = groundUnder(world, body, reach);
    wheel.surface = hit ? this.surface?.(hit.point, hit) : void 0;
    const distance = hit ? hit.distance - (wheel.surface?.height ?? 0) : Infinity;
    if (!hit || distance > reach) {
      wheel.onGround = false;
      wheel.compression = 0;
      wheel.load = 0;
      wheel.sliding = false;
      wheel.ground = void 0;
      wheel.center.copy(mount).addScaledVector(down, wheel.suspensionLength);
      if (this.tyres === "slip") {
        spinFreely(wheel, timestep);
        wheel.spinAngle += wheel.spinSpeed * timestep;
      } else {
        wheel.spinAngle += this.forwardSpeed(body) / wheel.radius * timestep;
      }
      return;
    }
    contact.copy(hit.point).addScaledVector(up, wheel.surface?.height ?? 0);
    body.pointVelocity(contact, contactVelocity).sub(hit.body.pointVelocity(contact, groundVelocity));
    const compression = Math.min(reach - distance, wheel.suspensionLength);
    const compressionRate = -contactVelocity.dot(up);
    const normal = hit.normal;
    const springLoad = Math.max(0, wheel.springStiffness * compression + wheel.springDamping * compressionRate);
    this.push(body, hit.body, force.copy(normal).multiplyScalar(springLoad), contact);
    const load = springLoad + bumpStop(body, hit.body, contact, normal, reach - distance - wheel.suspensionLength, timestep);
    forward.copy(this.localForward).applyAxisAngle(this.localUp, wheel.steerAngle);
    body.directionToWorld(forward).addScaledVector(normal, -forward.dot(normal)).normalize();
    side.crossVectors(normal, forward);
    const rollingSpeed = contactVelocity.dot(forward);
    const slipSpeed = contactVelocity.dot(side);
    const massShare = body.mass / this.wheels.length;
    const alongPull = world.gravity.dot(forward) * body.gravityScale;
    const sidePull = world.gravity.dot(side) * body.gravityScale;
    if (this.tyres === "slip") {
      this.slipTyre(body, wheel, load, rollingSpeed, slipSpeed, massShare, alongPull, sidePull, timestep, world.gravity.length());
    } else {
      this.gripTyre(wheel, load, rollingSpeed, slipSpeed, massShare, alongPull, sidePull, timestep, wheel.driveForce, wheel.brakeForce);
    }
    this.push(body, hit.body, force.copy(forward).multiplyScalar(tyreForce.along).addScaledVector(side, tyreForce.side), contact);
    wheel.onGround = true;
    wheel.compression = compression;
    wheel.load = load;
    wheel.ground = hit.body;
    wheel.contactPoint.copy(contact);
    wheel.contactNormal.copy(normal);
    wheel.center.copy(mount).addScaledVector(down, wheel.suspensionLength - compression);
    if (this.tyres === "slip")
      wheel.spinAngle += wheel.spinSpeed * timestep;
    else if (!(wheel.sliding && wheel.brakeForce > 0))
      wheel.spinAngle += rollingSpeed / wheel.radius * timestep;
  }
  /**
   * A grip tyre's pull, into `tyreForce`, given what drives and brakes it as forces at the ground.
   * The brake and the tyre's rolling resistance can stop the wheel, but not drive it backward:
   * no more than stops how fast it would roll by the end of the step, gravity and the engine
   * pulling it on, so that a car braked on a slope stands still rather than creeping down it.
   */
  gripTyre(wheel, load, rollingSpeed, slipSpeed, massShare, alongPull, sidePull, timestep, driveForce, brakeForce) {
    const rollingOn = rollingSpeed + (alongPull + driveForce / massShare) * timestep;
    const resisting = Math.min(brakeForce + rollingResistanceOf(wheel) * load, Math.abs(rollingOn) * massShare / timestep);
    let alongForce = driveForce - Math.sign(rollingOn) * resisting;
    let sideForce = -massShare * (slipSpeed * this.sidewaysResponse / timestep + sidePull);
    const grip = gripOf(wheel) * load;
    const asked = Math.hypot(alongForce, sideForce);
    wheel.sliding = asked > grip;
    if (wheel.sliding) {
      alongForce *= grip / asked;
      sideForce *= grip / asked;
    }
    tyreForce.along = alongForce;
    tyreForce.side = sideForce;
  }
  /**
   * A slip tyre's pull, into `tyreForce`. The wheel's spin is stepped a few times within the
   * world's step, against its tyre's pull on the ground going by, which holds it so stiffly that
   * each step leans on the stiffness of that hold (implicitly) to stay steady. Slow over the
   * ground, the tyre hands over to a grip tyre's, which holds a car still.
   */
  slipTyre(body, wheel, load, rollingSpeed, slipSpeed, massShare, alongPull, sidePull, timestep, gravity) {
    const radius = wheel.radius;
    const driveTorque = wheel.driveTorque + wheel.driveForce * radius;
    const brakeTorque = wheel.brakeTorque + wheel.brakeForce * radius;
    const handOver = smoothstep(SLIP_TYRES_FROM, SLIP_TYRES_FULLY, Math.hypot(rollingSpeed, slipSpeed));
    const against = Math.max(Math.abs(rollingSpeed), LEAST_SLIP_SPEED);
    let along = 0;
    let side2 = 0;
    wheel.slipAngle = Math.atan2(slipSpeed, against);
    wheel.slipRatio = 0;
    if (handOver > 0) {
      const nominalLoad = wheel.nominalLoad ?? body.mass * gravity / this.wheels.length;
      const peak = gripOf(wheel) * load * Math.pow(Math.max(load, 1e-9) / nominalLoad, -wheel.loadSensitivity);
      const across = slipSpeed / against / Math.tan(wheel.peakSlipAngle);
      const holding = peak * wheel.curveShape * wheel.curveStiffness * radius * radius / (wheel.peakSlipRatio * against * wheel.inertia);
      const step = timestep / SPIN_STEPS;
      const spinPerTorque = step / (wheel.inertia * (1 + step * holding));
      const slipRatioOf = (spinSpeed) => (spinSpeed * radius - rollingSpeed) / against;
      let ratio = 0;
      for (let index = 0; index < SPIN_STEPS; index++) {
        combinedSlip(wheel, slipRatioOf(wheel.spinSpeed) / wheel.peakSlipRatio, across, peak);
        const resisting = rollingResistanceOf(wheel) * load * radius * Math.sign(wheel.spinSpeed);
        const free = wheel.spinSpeed + (driveTorque - slipForce.along * radius - resisting) * spinPerTorque;
        wheel.spinSpeed = Math.sign(free) * Math.max(Math.abs(free) - brakeTorque * spinPerTorque, 0);
        ratio = slipRatioOf(wheel.spinSpeed);
        combinedSlip(wheel, ratio / wheel.peakSlipRatio, across, peak);
        along += slipForce.along / SPIN_STEPS;
        side2 += slipForce.side / SPIN_STEPS;
      }
      const steadying = massShare * Math.abs(slipSpeed) * this.sidewaysResponse / timestep;
      side2 = Math.min(Math.max(side2, -steadying), steadying);
      wheel.slipRatio = ratio;
      wheel.sliding = Math.hypot(ratio / wheel.peakSlipRatio, across) > 1;
    }
    if (handOver < 1) {
      this.gripTyre(wheel, load, rollingSpeed, slipSpeed, massShare, alongPull, sidePull, timestep, driveTorque / radius, brakeTorque / radius);
      along = handOver * along + (1 - handOver) * tyreForce.along;
      side2 = handOver * side2 + (1 - handOver) * tyreForce.side;
      const held = brakeTorque > 0 && (wheel.sliding || Math.abs(rollingSpeed) < BRAKED_STANDSTILL);
      const rolling = held ? 0 : rollingSpeed / radius;
      wheel.spinSpeed = handOver * wheel.spinSpeed + (1 - handOver) * rolling;
    }
    tyreForce.along = along;
    tyreForce.side = side2;
  }
  /** Pushes the body with `pushed` at `point`, and the ground back (static ground takes no notice). */
  push(body, ground, pushed, point) {
    body.applyForce(pushed, point);
    ground.applyForce(pushed.negate(), point);
  }
};
function groundUnder(world, body, reach) {
  for (const hit of world.castRayAll(mount, down, { maxDistance: reach, exclude: body })) {
    if (hit.distance > 1e-6 && hit.normal.dot(up) >= LEAST_GROUND_FACING)
      return hit;
  }
  return void 0;
}
function bumpStop(body, ground, point, normal, overshoot, timestep) {
  if (overshoot <= 0)
    return 0;
  const approach = contactVelocity.dot(normal);
  const wanted = BUMP_STOP_RECOVERY * overshoot / timestep;
  if (approach >= wanted)
    return 0;
  const inverseMass = inverseMassAt(body, point, normal) + inverseMassAt(ground, point, normal);
  if (inverseMass === 0)
    return 0;
  const impulse = (wanted - approach) / inverseMass;
  body.applyImpulse(stopImpulse.copy(normal).multiplyScalar(impulse), point);
  ground.applyImpulse(stopImpulse.negate(), point);
  contactVelocity.addScaledVector(normal, wanted - approach);
  return impulse / timestep;
}
function inverseMassAt(body, point, direction) {
  if (body.type !== "dynamic")
    return 0;
  leverArm.subVectors(point, body.worldCenterOfMass).cross(direction);
  return body.inverseMass + leverArm.dot(turnPerImpulse.copy(leverArm).applyMatrix3(body.worldInverseInertia));
}
function gripOf(wheel) {
  return wheel.grip * (wheel.surface?.grip ?? 1);
}
function rollingResistanceOf(wheel) {
  return wheel.rollingResistance + (wheel.surface?.rollingResistance ?? 0);
}
function combinedSlip(wheel, along, across, peak) {
  const slip = Math.hypot(along, across);
  if (slip < 1e-12) {
    slipForce.along = 0;
    slipForce.side = 0;
    return;
  }
  const pull = peak * Math.sin(wheel.curveShape * Math.atan(wheel.curveStiffness * slip)) / slip;
  slipForce.along = pull * along;
  slipForce.side = -pull * across;
}
function spinFreely(wheel, timestep) {
  const spinPerTorque = timestep / wheel.inertia;
  const free = wheel.spinSpeed + (wheel.driveTorque + wheel.driveForce * wheel.radius) * spinPerTorque;
  wheel.spinSpeed = Math.sign(free) * Math.max(Math.abs(free) - (wheel.brakeTorque + wheel.brakeForce * wheel.radius) * spinPerTorque, 0);
  wheel.slipRatio = 0;
  wheel.slipAngle = 0;
}
function smoothstep(from, to, value) {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
}
export {
  RaycastVehicle,
  Wheel
};
