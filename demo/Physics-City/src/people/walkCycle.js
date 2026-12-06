import { Quaternion, Vector3 } from "three";
import { RAGDOLL_JOINTS, RAGDOLL_PARTS } from "./ragdollLayout.js";
const HIP_SWING = 0.4;
const KNEE_BEND = 0.7;
const ARM_SWING = 0.6;
const ELBOW_BEND = 0.25;
const STRIDE_LENGTH = 2 * 2 * 0.84 * Math.sin(HIP_SWING);
const SIDEWAYS = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const centers = new Map(RAGDOLL_PARTS.map((part) => [part.name, part.center]));
const jointOf = new Map(RAGDOLL_JOINTS.map((joint) => [joint.child, joint.position]));
function standingPose() {
  const pose = {};
  for (const part of RAGDOLL_PARTS) pose[part.name] = { position: part.center.clone(), quaternion: new Quaternion() };
  return pose;
}
function walkPose(phase, pose) {
  for (const part of RAGDOLL_PARTS) {
    pose[part.name].position.copy(part.center);
    pose[part.name].quaternion.identity();
  }
  for (const [side, legPhase] of [["Left", phase], ["Right", phase + Math.PI]]) {
    const hipAngle = HIP_SWING * Math.sin(legPhase);
    const kneeAngle = KNEE_BEND * Math.max(0, Math.cos(legPhase));
    swingLimb(pose, `thigh${side}`, `shin${side}`, hipAngle, -kneeAngle);
    swingLimb(pose, `upperArm${side}`, `forearm${side}`, -ARM_SWING * hipAngle, ELBOW_BEND);
  }
  const lowestSole = Math.min(soleHeight(pose, "shinLeft"), soleHeight(pose, "shinRight"));
  for (const part of RAGDOLL_PARTS) pose[part.name].position.y -= lowestSole;
  return pose;
}
const upperRotation = new Quaternion();
const lowerRotation = new Quaternion();
const fromJoint = new Vector3();
const middleJoint = new Vector3();
const down = new Vector3();
function swingLimb(pose, upper, lower, upperAngle, lowerAngle) {
  const topJoint = jointOf.get(upper);
  upperRotation.setFromAxisAngle(SIDEWAYS, -upperAngle);
  pose[upper].quaternion.copy(upperRotation);
  pose[upper].position.copy(fromJoint.subVectors(centers.get(upper), topJoint).applyQuaternion(upperRotation).add(topJoint));
  const restMiddle = jointOf.get(lower);
  middleJoint.subVectors(restMiddle, topJoint).applyQuaternion(upperRotation).add(topJoint);
  lowerRotation.setFromAxisAngle(SIDEWAYS, -lowerAngle).premultiply(upperRotation);
  pose[lower].quaternion.copy(lowerRotation);
  pose[lower].position.copy(fromJoint.subVectors(centers.get(lower), restMiddle).applyQuaternion(lowerRotation).add(middleJoint));
}
function soleHeight(pose, shin) {
  const layout = RAGDOLL_PARTS.find((part) => part.name === shin);
  down.set(0, -(layout.length / 2 + layout.radius), 0).applyQuaternion(pose[shin].quaternion);
  return pose[shin].position.y + down.y;
}
function placePart(placement, pose, name, position, quaternion) {
  const facing = quaternion.setFromAxisAngle(UP, placement.heading);
  position.copy(pose[name].position).applyQuaternion(facing).add(placement.position);
  quaternion.multiply(pose[name].quaternion);
}
export {
  STRIDE_LENGTH,
  placePart,
  standingPose,
  walkPose
};
