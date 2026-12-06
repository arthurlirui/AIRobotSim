import { Vector3 } from "three";
import { Body, BoxCollider, MassProperties } from "@eulerjs/core";
import { CAR_LAYOUT } from "./carLayout.js";
import { Vehicle } from "./Vehicle.js";
function createCarPhysics(options) {
  const layout = options.layout ?? CAR_LAYOUT;
  const chassisMass = layout.mass - layout.lowMass.mass;
  const massProperties = MassProperties.box(layout.chassisSize, chassisMass).combine(MassProperties.point(layout.lowMass.mass, layout.lowMass.position));
  const position = options.position?.clone() ?? new Vector3();
  position.y = rideHeight(layout);
  const body = options.world.addBody(
    new Body({
      massProperties,
      position,
      quaternion: options.quaternion,
      object: options.object,
      colliders: [new BoxCollider({ size: layout.chassisSize, friction: 0.4 })],
      // a parked car would fall asleep, and its wheels with it, waiting for a push
      canSleep: false
    })
  );
  const vehicle = body.addBehavior(new Vehicle(layout));
  return { body, vehicle };
}
function rideHeight(layout, gravity = 9.81) {
  const compression = layout.mass * gravity / layout.wheels.length / layout.springStiffness;
  return -layout.wheels[0].mount.y + layout.suspensionLength - compression + layout.wheelRadius;
}
export {
  createCarPhysics,
  rideHeight
};
