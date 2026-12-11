// Headless verification: runs the exact shipped controller + robot in Node
// (same vendored Rapier build) and checks push-recovery behavior.
//
//   node src/test/headless.mjs          # run all scenarios
//
// Scenarios: settle from spawn, then impulses of increasing magnitude in
// the four horizontal directions applied at chest height. PASS when the
// robot is standing again (pelvis height, small tilt, small COM velocity)
// within the recovery window.

import * as R from "../sim/rapier.js";
import { buildRobot } from "../sim/robot.js";
import { BalanceController } from "../sim/controller.js";

const DT = 1 / 120;

async function runScenario(name, impulses, { settle = 1.5, window = 4.0 } = {}) {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.numSolverIterations = 16;
  const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
  world.createCollider(
    R.ColliderDesc.cuboid(8, 0.1, 8)
      .setTranslation(0, -0.1, 0)
      .setFriction(1.2),
    ground
  );
  const robot = buildRobot(world);
  const ctrl = new BalanceController(robot);

  const step = (n) => {
    for (let i = 0; i < n; i++) {
      ctrl.step(DT);
      world.step();
      if (ctrl.needsReset) return false;
    }
    return true;
  };

  // settle into the neutral pose
  if (!step(Math.round(settle / DT))) return { name, ok: false, why: "fell during settle" };

  for (const [label, Jx, Jz] of impulses) {
    const torso = robot.bodies.torso;
    const p = torso.translation();
    torso.applyImpulse({ x: Jx, y: 0, z: Jz }, true);
    const steps = Math.round(window / DT);
    let recoveredAt = -1;
    for (let i = 0; i < steps; i++) {
      ctrl.step(DT);
      world.step();
      if (ctrl.needsReset) return { name, ok: false, why: `fell (${label})` };
      const pelvisY = robot.bodies.pelvis.translation().y;
      const comV = robot.comVel();
      const tilt = ctrl.tilt;
      if (
        i > 30 &&
        pelvisY > 0.82 &&
        tilt < 0.22 &&
        Math.hypot(comV.x, comV.z) < 0.25
      ) {
        recoveredAt = i * DT;
        break;
      }
    }
    if (recoveredAt < 0) {
      return { name, ok: false, why: `no recovery within ${window}s (${label})` };
    }
  }

  const finalY = robot.bodies.pelvis.translation().y;
  return { name, ok: finalY > 0.85, why: `final pelvis y=${finalY.toFixed(2)}` };
}

// 规范：静止站立必须稳；≤120 N·s 各方向推搡必须恢复（踝/髋策略 + 捕获点跨步）；
// ≥200 N·s 超出脚底握力极限（SLIP_VEL ≈ 2.5 m/s ≈ 145 N·s），允许被推倒（诚实建模）。
const scenarios = [
  ["settle only", []],
  ["light push 60N·s (±x)", [["+x", 60, 0], ["-x", -60, 0]]],
  ["light push 60N·s (±z)", [["+z", 0, 60], ["-z", 0, -60]]],
  ["medium 120N·s (±x)", [["+x", 120, 0], ["-x", -120, 0]]],
  ["medium 120N·s (±z)", [["+z", 0, 120], ["-z", 0, -120]]],
];

const fallScenarios = [
  ["hard 200N·s (fall allowed)", [["+x", 200, 0], ["+z", 0, 200]]],
  ["shove 300N·s (fall allowed)", [["+x", 300, 0], ["+z", 0, 300]]],
];

let pass = 0;
let total = scenarios.length + fallScenarios.length;
for (const [name, impulses] of scenarios) {
  const r = await runScenario(name, impulses);
  if (r.ok) pass++;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${name.padEnd(30)} ${r.why}`);
}
// 大推搡：超过握力极限 → 预期倒下（诚实建模）
for (const [name, impulses] of fallScenarios) {
  const r = await runScenario(name, impulses, { window: 5.0 });
  const fellAsExpected = !r.ok;
  if (fellAsExpected) pass++;
  console.log(
    `${fellAsExpected ? "PASS" : "FAIL"}  ${name.padEnd(30)} ${r.why} (expected fall)`
  );
}
console.log(`\n${pass}/${total} scenarios passed`);
process.exit(pass === total ? 0 : 1);
