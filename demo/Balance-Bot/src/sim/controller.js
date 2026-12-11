// Whole-body balance controller for the push-recovery humanoid.
//
// Actuation: every DoF is a direct parent<->child revolute hinge with an
// implicit AccelerationBased position motor (see robot.js). The controller
// writes joint-space motor targets (relative to the pre-posed spawn).
//
// Sticky feet: grounded feet are anchored to the ground (rubber-sole
// model); a step or an oversized shove (slip) releases them. Lateral
// balance is covered by the two anchored feet + capture-point stepping;
// the sagittal plane is the actively controlled one:
//
//   1. Neutral-pose joint servos (always on).
//   2. Ankle strategy: COP shift by pitching the feet (clamped).
//   3. Sagittal hip assist: both legs pitch together to translate the
//      pelvis back over the ankles (the strongest horizontal actuator).
//   4. Hip strategy: torso counter-lean + crouch for medium pushes.
//   5. Capture-point stepping: when the DCM leaves the support polygon,
//      take a step to it (foot placement, Coros et al. / SIMBICON style).
//   6. Cat reflex: when destabilized, arms raise and elbows bend; the
//      reflex blend decays slowly.
//
// Pure physics-side code: no three.js, runs headless in Node.

import { V, Q, clamp, lerp, damp } from "./mathx.js";
import { NEUTRAL } from "./robot.js";

const G = 9.81;

// Motor gains (stiffness, damping) in AccelerationBased units (rad/s^2 per rad).
// 电机权威 = k × 子体惯量，直连关节下子体是真实肢体。
const MOTOR = {
  stance: [12000, 250],
  swing: [2500, 90],
  kneeStance: [15000, 300],
  kneeSwing: [2500, 85],
  ankleStance: [12000, 240],
  ankleSwing: [800, 35],
  waist: [10000, 220],
  neck: [1500, 50],
  shoulder: [2500, 75],
  elbow: [1200, 45],
  limp: [25, 10],
};

const LEG = { l1: 0.42, l2: 0.4 };
const STEP_TIME = 0.38;
const FOOT_HALF = { x: 0.055, z: 0.13 };
const SLIP_VEL = 2.5; // ≈145 N·s 的把握极限；超过则脚底打滑（诚实建模）

export class BalanceController {
  constructor(robot, opts = {}) {
    this.robot = robot;
    this.enabled = opts.enabled !== false;
    this.mode = "stand"; // stand | step | fallen | off
    this.armBlend = 0;
    this.stepPhase = 0;
    this.stepLeg = "R";
    this.stepTarget = V.set(0, 0, 0);
    this.stepCooldown = 0;
    this.fallTimer = 0;
    this.tilt = 0;
    this.comVelMag = 0;
    this.needsReset = false;
    this.debug = { com: null, dcm: null, support: [], stepTarget: null };
    this._t = 0;
    this._slipUntil = 0;
    this._cmd = {}; // 各关节当前已下发目标（斜率限制器状态）
  }

  // ---- actuation -----------------------------------------------------------

  /**
   * Rate-limited target: 伺服不允许接收阶跃指令（一次 0.5 rad 的目标跳变
   * 会被高刚度电机砸下去，把自身晃倒）。所有姿态目标经此斜率限制。
   */
  _slew(name, target, rate, dt) {
    const cur = this._cmd[name];
    if (cur === undefined) {
      this._cmd[name] = target;
      return target;
    }
    const d = clamp(target - cur, -rate * dt, rate * dt);
    this._cmd[name] = cur + d;
    return this._cmd[name];
  }

  _motor(name, target, [kp, kd]) {
    this.robot.joints[name].configureMotorPosition(target, kp, kd);
  }

  /** Body sagittal tilt from its up-vector (positive = tips toward +z). */
  _pitchOf(name) {
    const q = this.robot.bodies[name].rotation();
    const up = Q.rotate(q, V.set(0, 1, 0));
    return Math.atan2(up.z, up.y);
  }

  // ---- leg geometry ----------------------------------------------------------

  _legTargets(hipPitch, knee) {
    return { hipPitch, knee, anklePitch: -(hipPitch + knee) };
  }

  /** 2-link leg IK in the pelvis frame for stepping foot placement (sagittal). */
  _legIK(footWorldTarget) {
    const b = this.robot.bodies;
    const pP = b.pelvis.translation();
    const qP = b.pelvis.rotation();
    const rel = Q.invRotate(qP, V.sub(footWorldTarget, pP));
    const hipLocal = V.set(0, -0.06, 0);
    const d = V.sub(rel, hipLocal); // hip -> ankle
    d.y += 0.05;
    const l1 = LEG.l1;
    const l2 = LEG.l2;
    const L = clamp(Math.hypot(d.x, d.y, d.z), 0.22, l1 + l2 - 0.015);
    const Lr = Math.max(0.05, Math.abs(d.y));
    const alpha = Math.atan2(-d.z, -d.y);
    const beta = Math.acos(clamp((l1 * l1 + Lr * Lr - l2 * l2) / (2 * l1 * Lr), -1, 1));
    const gamma = Math.acos(clamp((l1 * l1 + l2 * l2 - Lr * Lr) / (2 * l1 * l2), -1, 1));
    return this._legTargets(alpha - beta, Math.PI - gamma);
  }

  _supportPolygon() {
    const polys = [];
    for (const L of ["L", "R"]) {
      if (!this.robot.footGrounded(L)) continue;
      const c = this.robot.footCenter(L);
      polys.push([
        { x: c.x - FOOT_HALF.x, z: c.z - FOOT_HALF.z },
        { x: c.x + FOOT_HALF.x, z: c.z - FOOT_HALF.z },
        { x: c.x + FOOT_HALF.x, z: c.z + FOOT_HALF.z },
        { x: c.x - FOOT_HALF.x, z: c.z + FOOT_HALF.z },
      ]);
    }
    return polys;
  }

  static _inPolys(p, polys, margin) {
    for (const poly of polys) {
      let inside = true;
      for (let i = 0; i < poly.length && inside; i++) {
        const a = poly[i];
        const bq = poly[(i + 1) % poly.length];
        const nx = bq.z - a.z;
        const nz = -(bq.x - a.x);
        if (nx * (p.x - a.x) + nz * (p.z - a.z) < -margin) inside = false;
      }
      if (inside) return true;
    }
    return false;
  }

  // ---- main tick ---------------------------------------------------------------

  step(dt) {
    const b = this.robot.bodies;
    const com = this.robot.com();
    const comVel = this.robot.comVel();
    const pelvisY = b.pelvis.translation().y;
    this.comVelMag = Math.hypot(comVel.x, comVel.z);
    this._t += dt;

    this.tilt = Math.abs(this._pitchOf("torso"));

    if (!this.enabled) {
      this.mode = "off";
      return;
    }

    // 倒地判定：骨盆低 且 躯干折叠（深蹲恢复时骨盆也可能探到 0.5 附近）
    if (pelvisY < this.robot.origin.y + 0.5 && this.tilt > 0.9) {
      this.mode = "fallen";
      this.fallTimer += dt;
      if (this.fallTimer > 2.2) this.needsReset = true;
      this.robot.releaseFoot("L");
      this.robot.releaseFoot("R");
      this._applyLimp();
      return;
    }

    const feetY = (this.robot.footCenter("L").y + this.robot.footCenter("R").y) / 2;
    const hCom = Math.max(0.4, com.y - feetY);
    const omega = Math.sqrt(G / hCom);
    const dcm = V.set(com.x + comVel.x / omega, com.y, com.z + comVel.z / omega);
    this.debug.com = com;
    this.debug.dcm = dcm;
    this.debug.support = this._supportPolygon();

    // destabilization -> cat reflex blend (rises fast, decays slow)
    const destabil = clamp(this.comVelMag / 1.0 + this.tilt / 0.35, 0, 1);
    this.armBlend = damp(this.armBlend, destabil, destabil > this.armBlend ? 14 : 2.2, dt);

    // ---- strategy selection --------------------------------------------------
    const polys = this.debug.support;
    if (this.mode === "step") {
      // 前向跨步更快落地（0.3s），让摆动脚在骨盆深折叠前接住身体
      this.stepPhase += dt / (this.stepBack ? STEP_TIME : 0.3);
      if (this.stepPhase >= 1) {
        if (this.robot.footGrounded(this.stepLeg) || this.stepPhase > 1.6) {
          this.mode = "stand";
          this.stepCooldown = 0.6; // 落地后锁定跨步，让锚定+策略收敛，断开振荡级联
          this.stepPhase = 0;
        }
      }
    } else {
      this.stepCooldown = Math.max(0, this.stepCooldown - dt);
      const warm = this._t > 0.4; // 落地热身期不跨步
      const dcmOutside = polys.length > 0 && !BalanceController._inPolys(dcm, polys, 0.05);
      // 策略分工：矢状扰动由双脚锚定 + 伺服柔顺吸收（单支撑期前向折叠
      // 无法及时制止）；跨步留给侧向扰动——单脚锚定的侧向链是刚性的，
      // 宽步落点能可靠接住。打滑范围（>SLIP_VEL）内任何方向都可跨步。
      const lateralDominant =
        Math.abs(comVel.x) > Math.abs(comVel.z) * 1.2 || this.comVelMag > SLIP_VEL;
      if (warm && dcmOutside && this.comVelMag > 0.35 && lateralDominant && this.stepCooldown === 0) {
        this.mode = "step";
        this.stepPhase = 0;
        this.stepLeg = comVel.x >= 0 ? "L" : "R"; // 迎着倾倒方向选摆动腿
        this.stepBack = comVel.z < -0.2; // 触发时锁定方向（恢复中 comVel 会摆动）
        const stance = this.robot.footCenter(this.stepLeg === "L" ? "R" : "L");
        // 欠冲落点（0.75×DCM 偏移）：锚定接住残余动量，吸收能量、减少回弹
        const tx = clamp(stance.x + (dcm.x - stance.x) * 0.75, stance.x - 0.3, stance.x + 0.3);
        const tz = clamp(stance.z + (dcm.z - stance.z) * 0.75, stance.z - 0.42, stance.z + 0.42);
        this.stepTarget = V.set(tx, this.robot.origin.y + 0.03, tz);
        this.debug.stepTarget = this.stepTarget;
      }
    }

    const stepping = this.mode === "step";
    const swingL = stepping && this.stepLeg === "L";
    const swingR = stepping && this.stepLeg === "R";

    // 粘性脚底：着地即锚定；摆动腿释放；跨步期间不释放支撑脚锚。
    // 平站时速度超过握力极限（SLIP_VEL）才整体打滑释放。
    if (this.mode !== "step" && this.comVelMag > SLIP_VEL && this._t > this._slipUntil) {
      this.robot.releaseFoot("L");
      this.robot.releaseFoot("R");
      this._slipUntil = this._t + 0.35;
    }
    for (const L of ["L", "R"]) {
      const swing = L === "L" ? swingL : swingR;
      if (swing) {
        this.robot.releaseFoot(L);
      } else if (this._t > this._slipUntil && this.robot.footGrounded(L)) {
        this.robot.anchorFoot(L);
      }
    }

    // ---- posture targets -------------------------------------------------------
    // 髋策略下蹲：只在较大扰动时启用
    const crouch = clamp((this.comVelMag - 0.35) * 0.8, 0, 0.5) * (stepping ? 0.4 : 1);
    const baseKnee = NEUTRAL.knee + crouch * 1.15;
    const baseHipPitch = NEUTRAL.hipPitch - crouch * 0.55;

    // 踝策略：参考点是踝关节中点（脚盒中心因脚趾朝前而偏前）
    const ankL = this.robot.anklePos("L");
    const ankR = this.robot.anklePos("R");
    const midAnk = V.scale(V.add(ankL, ankR), 0.5);
    const copPitch = clamp(2.2 * (com.z - midAnk.z) + 0.85 * comVel.z, -0.24, 0.24);
    // 矢状面髋辅助：com 偏前 → 双腿后倾 → 骨盆被拉回（最强的水平执行器）
    const sagAssist = clamp(1.3 * (com.z - midAnk.z) + 0.6 * comVel.z, -0.22, 0.22);

    for (const L of ["L", "R"]) {
      const swing = L === "L" ? swingL : swingR;
      const planted = !swing && this.robot.footAnchored(L);

      let t;
      if (swing) {
        const ph = clamp(this.stepPhase, 0, 1);
        const lift = 0.09 * Math.sin(Math.PI * Math.min(ph, 1));
        const target = V.set(
          lerp(this.robot.footCenter(L).x, this.stepTarget.x, Math.min(1, ph * 2)),
          this.robot.origin.y + 0.03 + lift,
          lerp(this.robot.footCenter(L).z, this.stepTarget.z, Math.min(1, ph * 2))
        );
        t = this._legIK(target);
        t.knee = Math.max(t.knee, 0.45); // 摆动腿始终离地
      } else {
        // 跨步中支撑膝目标钳制在浅弯：crouch 主动命令的深折叠会把骨盆
        // 压到倒地线附近；动量吸收交给伺服的被动柔顺。
        const stanceKnee = stepping
          ? clamp(baseKnee, this.stepBack ? 0.08 : 0.1, 0.25)
          : baseKnee;
        t = this._legTargets(baseHipPitch + sagAssist, stanceKnee);
        if (planted) {
          t.anklePitch = clamp(t.anklePitch + copPitch, -0.5, 0.5);
        }
      }

      // 电机目标 = 绝对角度 - 出生预摆角（经斜率限制；摆动腿允许更快）
      const rate = swing ? 12 : 4;
      this._motor(
        `hipPitch${L}`,
        this._slew(`hipPitch${L}`, t.hipPitch - NEUTRAL.hipPitch, rate, dt),
        planted ? MOTOR.stance : MOTOR.swing
      );
      this._motor(
        `knee${L}`,
        this._slew(`knee${L}`, t.knee - NEUTRAL.knee, rate, dt),
        planted ? MOTOR.kneeStance : MOTOR.kneeSwing
      );
      this._motor(
        `anklePitch${L}`,
        this._slew(`anklePitch${L}`, t.anklePitch - NEUTRAL.anklePitch, rate, dt),
        planted ? MOTOR.ankleStance : MOTOR.ankleSwing
      );
    }

    // ---- 腰 / 颈：躯干保持水平（补偿骨盆俯仰） ------------------------------
    const pelvisPitch = this._pitchOf("pelvis");
    const torsoLean = clamp(comVel.z * 0.22, -0.3, 0.3); // 逆速度后仰
    this._motor(
      "waistPitch",
      this._slew("waistPitch", clamp(-torsoLean - pelvisPitch, -0.55, 0.55), 3.5, dt),
      MOTOR.waist
    );
    this._motor(
      "neckPitch",
      this._slew("neckPitch", clamp(-this._pitchOf("torso"), -0.45, 0.45), 4, dt),
      MOTOR.neck
    );

    // ---- 手臂：neutral 姿态混合猫式反射（前举 + 屈肘） -----------------------
    for (const L of ["L", "R"]) {
      const ab = this.armBlend;
      this._motor(
        `shoulderPitch${L}`,
        this._slew(`shoulderPitch${L}`, NEUTRAL.armPitch + ab * 0.9, 8, dt),
        MOTOR.shoulder
      );
      this._motor(
        `elbow${L}`,
        this._slew(`elbow${L}`, NEUTRAL.elbow - ab * 0.75, 8, dt),
        MOTOR.elbow
      );
    }
  }

  /** Motors released after a fall (gentle so the ragdoll settles). */
  _applyLimp() {
    const loose = (name, target) => this._motor(name, target, MOTOR.limp);
    for (const L of ["L", "R"]) {
      loose(`hipPitch${L}`, 0.1);
      loose(`knee${L}`, 0.3);
      loose(`anklePitch${L}`, 0);
      loose(`shoulderPitch${L}`, 0.2);
      loose(`elbow${L}`, -0.3);
    }
    loose("waistPitch", 0);
    loose("neckPitch", 0);
  }
}
