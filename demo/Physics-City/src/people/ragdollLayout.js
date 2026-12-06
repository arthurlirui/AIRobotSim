import { Vector3 } from "three";
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const spine = { kind: "ball", axis: UP, swingLimit: 0.5, twistLimit: 0.4 };
const neck = { kind: "ball", axis: UP, swingLimit: 0.7, twistLimit: 0.9 };
const shoulder = { kind: "ball", axis: DOWN, swingLimit: 1.6, twistLimit: 1 };
const hip = { kind: "ball", axis: DOWN, swingLimit: 1.3, twistLimit: 0.5 };
const elbow = { kind: "hinge", lower: -2.5, upper: 0 };
const knee = { kind: "hinge", lower: 0, upper: 2.4 };
const part = (name, radius, length, mass, center, clothing) => ({
  name,
  radius,
  length,
  mass,
  center,
  clothing
});
const RAGDOLL_PARTS = [
  part("pelvis", 0.13, 0.1, 11, new Vector3(0, 0.95, 0), "trousers"),
  part("chest", 0.15, 0.22, 24, new Vector3(0, 1.27, 0), "shirt"),
  part("head", 0.11, 0.04, 5, new Vector3(0, 1.62, 0), "skin"),
  part("upperArmLeft", 0.05, 0.2, 2.1, new Vector3(0.25, 1.27, 0), "shirt"),
  part("upperArmRight", 0.05, 0.2, 2.1, new Vector3(-0.25, 1.27, 0), "shirt"),
  part("forearmLeft", 0.045, 0.2, 1.6, new Vector3(0.25, 0.98, 0), "skin"),
  part("forearmRight", 0.045, 0.2, 1.6, new Vector3(-0.25, 0.98, 0), "skin"),
  part("thighLeft", 0.075, 0.3, 8.5, new Vector3(0.1, 0.65, 0), "trousers"),
  part("thighRight", 0.075, 0.3, 8.5, new Vector3(-0.1, 0.65, 0), "trousers"),
  // the bottom of each shin's capsule is the sole of the foot, on the ground
  part("shinLeft", 0.06, 0.36, 4, new Vector3(0.1, 0.24, 0), "trousers"),
  part("shinRight", 0.06, 0.36, 4, new Vector3(-0.1, 0.24, 0), "trousers")
];
const RAGDOLL_JOINTS = [
  { parent: "pelvis", child: "chest", position: new Vector3(0, 1.09, 0), joint: spine },
  { parent: "chest", child: "head", position: new Vector3(0, 1.5, 0), joint: neck },
  { parent: "chest", child: "upperArmLeft", position: new Vector3(0.25, 1.4, 0), joint: shoulder },
  { parent: "chest", child: "upperArmRight", position: new Vector3(-0.25, 1.4, 0), joint: shoulder },
  { parent: "upperArmLeft", child: "forearmLeft", position: new Vector3(0.25, 1.13, 0), joint: elbow },
  { parent: "upperArmRight", child: "forearmRight", position: new Vector3(-0.25, 1.13, 0), joint: elbow },
  { parent: "pelvis", child: "thighLeft", position: new Vector3(0.1, 0.84, 0), joint: hip },
  { parent: "pelvis", child: "thighRight", position: new Vector3(-0.1, 0.84, 0), joint: hip },
  { parent: "thighLeft", child: "shinLeft", position: new Vector3(0.1, 0.45, 0), joint: knee },
  { parent: "thighRight", child: "shinRight", position: new Vector3(-0.1, 0.45, 0), joint: knee }
];
export {
  RAGDOLL_JOINTS,
  RAGDOLL_PARTS
};
