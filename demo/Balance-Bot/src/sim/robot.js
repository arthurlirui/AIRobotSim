// Procedurally-built articulated humanoid for the push-recovery demo.
//
// Architecture (v3): every joint is a DIRECT parent<->child revolute hinge
// (sagittal pitch) with an implicit AccelerationBased position motor.
// No intermediate bodies — the motor's authority scales with the real
// child limb's inertia (verified by the free-hang servo calibration).
// Lateral balance is covered by the sticky-foot anchors + stepping.
//
// Sticky feet: a grounded foot is anchored to the ground with a temporary
// fixed joint (high-grip rubber sole model); stepping or an oversized
// shove releases it (slip). This keeps standing a pure servo problem.
//
// Pure Rapier — no rendering. Total mass ~58 kg, COM height ~0.95 m.

import * as R from "./rapier.js";
import { V, Q, clamp } from "./mathx.js";

// Interaction groups: (membership << 16) | filter.
const G_GROUND = 0x0001;
const G_ROBOT = 0x0002;
const G_PROP = 0x0004;
export const GROUPS = {
  ground: (G_GROUND << 16) | 0xffff,
  robot: (G_ROBOT << 16) | (G_GROUND | G_PROP),
  prop: (G_PROP << 16) | 0xffff,
};

export const NEUTRAL = {
  knee: 0.18,
  hipPitch: -0.09,
  anklePitch: -0.09,
  armPitch: 0.08,
  elbow: -0.15, // flexion (forearm forward) is negative about +x
};

const Q_ID = { x: 0, y: 0, z: 0, w: 1 };
const XAXIS = { x: 1, y: 0, z: 0 };

export function buildRobot(world, origin = { x: 0, y: 0, z: 0 }) {
  const bodies = {};
  const joints = {};
  const colliders = {};
  const massOf = {};
  let totalMass = 0;

  const at = (x, y, z) => ({ x: x + origin.x, y: y + origin.y, z: z + origin.z });

  const mk = (name, kind, params, pos, mass, friction = 0.6, quat = null) => {
    const rb = R.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setLinearDamping(0.06)
      .setAngularDamping(0.2)
      .setCcdEnabled(true);
    if (quat) rb.setRotation(quat);
    const body = world.createRigidBody(rb);
    let cd;
    if (kind === "box") cd = R.ColliderDesc.cuboid(params.x, params.y, params.z);
    else if (kind === "capsule") cd = R.ColliderDesc.capsule(params.hh, params.r);
    else cd = R.ColliderDesc.ball(params.r);
    cd.setMass(mass)
      .setFriction(friction)
      .setRestitution(0)
      .setCollisionGroups(GROUPS.robot);
    colliders[name] = world.createCollider(cd, body);
    bodies[name] = body;
    massOf[name] = mass;
    totalMass += mass;
    return body;
  };

  /** Direct parent<->child revolute with limits + implicit position motor. */
  const rev = (name, parent, child, a1, a2, min, max) => {
    const params = R.JointData.revolute(a1, a2, XAXIS);
    const j = world.createImpulseJoint(params, bodies[parent], bodies[child], true);
    j.setLimits(min, max);
    j.configureMotorModel(R.MotorModel.AccelerationBased);
    j.configureMotorPosition(0, 12000, 250);
    joints[name] = j;
  };

  // ---- torso chain --------------------------------------------------------
  mk("pelvis", "box", { x: 0.12, y: 0.06, z: 0.075 }, at(0, 0.96, 0), 8.5);
  mk("torso", "box", { x: 0.14, y: 0.2, z: 0.08 }, at(0, 1.27, 0), 15.5);
  mk("head", "ball", { r: 0.095 }, at(0, 1.645, 0), 3.5);
  rev("waistPitch", "pelvis", "torso",
    { x: 0, y: 0.1, z: 0 }, { x: 0, y: -0.21, z: 0 }, -0.6, 0.6);
  rev("neckPitch", "torso", "head",
    { x: 0, y: 0.27, z: 0 }, { x: 0, y: -0.105, z: 0 }, -0.5, 0.5);

  // ---- legs（按 NEUTRAL 预摆，出生零初始脉冲） -------------------------------
  const LEG1 = 0.42; // 髋 -> 膝
  const LEG2 = 0.4; // 膝 -> 踝
  const qX = (ang) => Q.fromAxisAngle(V.set(1, 0, 0), ang);
  for (const s of [-1, 1]) {
    const L = s < 0 ? "L" : "R";
    const x = s * 0.1;
    const a = -NEUTRAL.hipPitch; // 大腿前倾角
    const shinA = NEUTRAL.hipPitch + NEUTRAL.knee; // 小腿后倾角
    const hipP = { x, y: 0.9, z: 0 };
    const kneeP = { x, y: hipP.y - LEG1 * Math.cos(a), z: hipP.z + LEG1 * Math.sin(a) };
    const ankleP = {
      x,
      y: kneeP.y - LEG2 * Math.cos(shinA),
      z: kneeP.z - LEG2 * Math.sin(shinA),
    };
    mk(
      `upperLeg${L}`, "capsule", { hh: 0.15, r: 0.06 },
      at((hipP.x + kneeP.x) / 2, (hipP.y + kneeP.y) / 2, (hipP.z + kneeP.z) / 2),
      6, 0.6, qX(NEUTRAL.hipPitch)
    );
    mk(
      `lowerLeg${L}`, "capsule", { hh: 0.15, r: 0.05 },
      at((kneeP.x + ankleP.x) / 2, (kneeP.y + ankleP.y) / 2, (kneeP.z + ankleP.z) / 2),
      3.5, 0.6, qX(shinA)
    );
    mk(`foot${L}`, "box", { x: 0.055, y: 0.03, z: 0.13 },
      at(ankleP.x, ankleP.y - 0.05, ankleP.z + 0.04), 1.2, 1.8);

    rev(`hipPitch${L}`, "pelvis", `upperLeg${L}`,
      { x: s * 0.1, y: -0.06, z: 0 }, { x: 0, y: 0.21, z: 0 },
      NEUTRAL.hipPitch - 1.2, NEUTRAL.hipPitch + 1.2);
    rev(`knee${L}`, `upperLeg${L}`, `lowerLeg${L}`,
      { x: 0, y: -0.21, z: 0 }, { x: 0, y: 0.2, z: 0 },
      NEUTRAL.knee - 0.23, NEUTRAL.knee + 2.0);
    rev(`anklePitch${L}`, `lowerLeg${L}`, `foot${L}`,
      { x: 0, y: -0.2, z: 0 }, { x: 0, y: 0.05, z: -0.04 },
      NEUTRAL.anklePitch - 0.5, NEUTRAL.anklePitch + 0.5);
  }

  // ---- arms（自然下垂） ------------------------------------------------------
  for (const s of [-1, 1]) {
    const L = s < 0 ? "L" : "R";
    const x = s * 0.2;
    mk(`upperArm${L}`, "capsule", { hh: 0.06, r: 0.045 }, at(x, 1.31, 0), 2.2);
    mk(`forearm${L}`, "capsule", { hh: 0.06, r: 0.04 }, at(x, 1.1, 0), 1.2);
    rev(`shoulderPitch${L}`, "torso", `upperArm${L}`,
      { x: s * 0.17, y: 0.15, z: 0 }, { x: -s * 0.03, y: 0.11, z: 0 }, -1.2, 1.2);
    rev(`elbow${L}`, `upperArm${L}`, `forearm${L}`,
      { x: 0, y: -0.11, z: 0 }, { x: 0, y: 0.1, z: 0 }, -2.6, 0);
  }

  const segNames = Object.keys(bodies);

  // ---- 粘性脚底 ----
  // 着地的脚直接切换为 Fixed 刚体类型（高摩擦橡胶脚垫模型）：
  // 零关节、绝对刚性；释放时切回 Dynamic。
  // impulse/multibody joint 锚定都不可行：前者是软约束会被拉开，
  // 后者与腿上的 impulse 关节不兼容（wasm 断言）。
  const footAnchors = {};
  const anchorFoot = (L) => {
    if (footAnchors[L]) return;
    bodies[`foot${L}`].setBodyType(R.RigidBodyType.Fixed, true);
    footAnchors[L] = true;
  };
  const releaseFoot = (L) => {
    if (!footAnchors[L]) return;
    bodies[`foot${L}`].setBodyType(R.RigidBodyType.Dynamic, true);
    delete footAnchors[L];
  };

  return {
    world,
    bodies,
    joints,
    colliders,
    massOf,
    totalMass,
    segNames,
    origin,
    anchorFoot,
    releaseFoot,
    footAnchored: (L) => !!footAnchors[L],

    com() {
      let c = V.set(0, 0, 0);
      for (const n of segNames) {
        const p = bodies[n].translation();
        c = V.addScaled(c, p, massOf[n]);
      }
      return V.scale(c, 1 / totalMass);
    },
    comVel() {
      let v = V.set(0, 0, 0);
      for (const n of segNames) {
        const lv = bodies[n].linvel();
        v = V.addScaled(v, lv, massOf[n]);
      }
      return V.scale(v, 1 / totalMass);
    },
    footGrounded(L) {
      return colliders[`foot${L}`].translation().y < 0.04;
    },
    footCenter(L) {
      return colliders[`foot${L}`].translation();
    },
    anklePos(L) {
      const f = colliders[`foot${L}`].translation();
      return { x: f.x, y: f.y + 0.05, z: f.z - 0.04 };
    },
    isFallen() {
      return bodies.pelvis.translation().y < origin.y + 0.5;
    },
  };
}
