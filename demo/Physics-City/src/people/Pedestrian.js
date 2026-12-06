import { CapsuleGeometry, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { Body, CapsuleCollider, ConeTwistJoint, HingeJoint, TargetJoint } from "@eulerjs/core";
import { RAGDOLL_JOINTS, RAGDOLL_PARTS } from "./ragdollLayout.js";
import { placePart } from "./walkCycle.js";
const MUSCLE_FREQUENCY = 6;
const CARRY_FREQUENCY = 6;
const CARRY_TURN_FREQUENCY = 30;
const JOINT_FRICTION_PER_KILOGRAM = 0.3;
const LIMP_DAMPING_RATE = 6;
const LIMB_ROLLING_RESISTANCE = 0.1;
const skin = new MeshStandardMaterial({ color: 14263171, roughness: 0.8 });
const trousers = new MeshStandardMaterial({ color: 2962240, roughness: 0.9 });
const SHIRT_COLORS = [12076079, 3829413, 14730049, 5212748, 15263457, 8015247];
const targetPosition = new Vector3();
const targetQuaternion = new Quaternion();
const relative = new Quaternion();
class Pedestrian {
  parts;
  joints;
  driven;
  /** Carries the hips along the walk. */
  carrier;
  isWalking = true;
  constructor(world, placement, pose, options = {}) {
    const shirt = new MeshStandardMaterial({ color: options.shirtColor ?? SHIRT_COLORS[0], roughness: 0.85 });
    const materials = { skin, shirt, trousers };
    const parts = /* @__PURE__ */ new Map();
    for (const layout of RAGDOLL_PARTS) {
      const collider = new CapsuleCollider({ radius: layout.radius, length: layout.length, friction: 0.8, rollingResistance: LIMB_ROLLING_RESISTANCE });
      let object;
      if (options.scene) {
        object = new Mesh(new CapsuleGeometry(layout.radius, layout.length, 3, 8), materials[layout.clothing]);
        object.castShadow = true;
        options.scene.add(object);
      }
      placePart(placement, pose, layout.name, targetPosition, targetQuaternion);
      parts.set(layout.name, world.addBody(new Body({ colliders: [collider], mass: layout.mass, position: targetPosition, quaternion: targetQuaternion, object })));
    }
    this.parts = parts;
    this.driven = RAGDOLL_JOINTS.map((layout) => {
      const turn = layout.joint.kind === "ball" ? new Quaternion().setFromUnitVectors(xAxis, layout.joint.axis) : new Quaternion();
      return { joint: world.addJoint(jointFor(layout, parts.get(layout.parent), parts.get(layout.child), turn)), layout, turn, limpDamping: LIMP_DAMPING_RATE * inertiaAboutJoint(layout) };
    });
    this.joints = this.driven.map((driven) => driven.joint);
    this.carrier = world.addJoint(new TargetJoint({ body: parts.get("pelvis"), frequency: CARRY_FREQUENCY, turnFrequency: CARRY_TURN_FREQUENCY }));
    this.walking = true;
    this.followPose(placement, pose);
  }
  /** Whether the person is walking, carried and held in the walk's pose; or limp, falling under gravity. */
  get walking() {
    return this.isWalking;
  }
  set walking(walking) {
    this.isWalking = walking;
    for (const part of this.parts.values()) part.gravityScale = walking ? 0 : 1;
    this.carrier.frequency = walking ? CARRY_FREQUENCY : 0;
    for (const { joint, limpDamping } of this.driven) {
      if (joint instanceof HingeJoint) joint.motor = walking ? { targetPosition: 0, frequency: MUSCLE_FREQUENCY } : { damping: limpDamping };
      else joint.orientationDrive = walking ? { target: new Quaternion(), frequency: MUSCLE_FREQUENCY } : { target: new Quaternion(), damping: limpDamping };
      joint.bodyA.wakeUp();
    }
  }
  /** Drives every joint toward its turn in `pose`, and carries the hips to where `placement` puts them. */
  followPose(placement, pose) {
    if (!this.isWalking) return;
    for (const { joint, layout, turn } of this.driven) {
      relative.copy(pose[layout.parent].quaternion).multiply(turn).invert().multiply(pose[layout.child].quaternion).multiply(turn);
      if (joint instanceof HingeJoint) {
        if (relative.w < 0) relative.set(-relative.x, -relative.y, -relative.z, -relative.w);
        joint.motor.targetPosition = 2 * Math.atan2(relative.x, relative.w);
      } else joint.orientationDrive.target.copy(relative);
    }
    placePart(placement, pose, "pelvis", targetPosition, targetQuaternion);
    this.carrier.setTarget(targetPosition, targetQuaternion, placement.velocity);
  }
  /** Puts every part straight into `pose` at `placement`, moving with it, and starts walking. */
  standUp(placement, pose) {
    for (const [name, body] of this.parts) {
      placePart(placement, pose, name, targetPosition, targetQuaternion);
      body.setPose(targetPosition, targetQuaternion);
      body.velocity.copy(placement.velocity);
      body.angularVelocity.set(0, 0, 0);
    }
    this.walking = true;
    this.followPose(placement, pose);
  }
}
const xAxis = new Vector3(1, 0, 0);
function inertiaAboutJoint(layout) {
  const limb = RAGDOLL_PARTS.find((part) => part.name === layout.child);
  const reach = layout.position.distanceTo(limb.center);
  const span = limb.length + 2 * limb.radius;
  return limb.mass * (reach * reach + span * span / 12);
}
function jointFor(layout, parent, child, turn) {
  const parentCenter = RAGDOLL_PARTS.find((part) => part.name === layout.parent).center;
  const childCenter = RAGDOLL_PARTS.find((part) => part.name === layout.child).center;
  const settings = layout.joint;
  const frameA = { position: layout.position.clone().sub(parentCenter), quaternion: turn };
  const frameB = { position: layout.position.clone().sub(childCenter), quaternion: turn };
  const friction = JOINT_FRICTION_PER_KILOGRAM * RAGDOLL_PARTS.find((part) => part.name === layout.child).mass;
  const common = { bodyA: parent, bodyB: child, frameA, frameB, friction, collideConnected: "unlessOverlapping" };
  if (settings.kind === "hinge") return new HingeJoint({ ...common, limits: { lower: settings.lower, upper: settings.upper } });
  return new ConeTwistJoint({ ...common, swingLimit: settings.swingLimit, twistLimits: { lower: -settings.twistLimit, upper: settings.twistLimit } });
}
export {
  Pedestrian
};
