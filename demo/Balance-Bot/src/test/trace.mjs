// Trace one push scenario: print state over time to diagnose recovery.
import * as R from "../sim/rapier.js";
import { buildRobot } from "../sim/robot.js";
import { BalanceController } from "../sim/controller.js";

const DT = 1 / 120;

await R.init();
const world = new R.World({ x: 0, y: -9.81, z: 0 });
world.numSolverIterations = 8;
const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
world.createCollider(
  R.ColliderDesc.cuboid(8, 0.1, 8).setTranslation(0, -0.1, 0).setFriction(1.2),
  ground
);
const robot = buildRobot(world);
const ctrl = new BalanceController(robot);

const step = (n) => {
  for (let i = 0; i < n; i++) {
    ctrl.step(DT);
    world.step();
  }
};

step(180); // settle 1.5s
const J = Number(process.argv[2] || 60);
const axis = process.argv[3] || "x";
robot.bodies.torso.applyImpulse({ x: axis === "x" ? J : 0, y: 0, z: axis === "z" ? J : 0 }, true);

for (let i = 0; i < 480; i++) {
  step(1);
  if (i % 12 === 0) {
    const t = (i * DT).toFixed(2);
    const p = robot.bodies.pelvis.translation();
    const com = robot.com();
    const cv = robot.comVel();
    const fL = robot.footGrounded("L") ? 1 : 0;
    const fR = robot.footGrounded("R") ? 1 : 0;
    console.log(
      `t=${t} mode=${ctrl.mode.padEnd(5)} pelvisY=${p.y.toFixed(2)} com(${com.x.toFixed(2)},${com.z.toFixed(2)}) vel(${cv.x.toFixed(2)},${cv.z.toFixed(2)}) tilt=${ctrl.tilt.toFixed(2)} feet=${fL}${fR} stepLeg=${ctrl.stepLeg} tgt=(${ctrl.stepTarget.x.toFixed(2)},${ctrl.stepTarget.z.toFixed(2)}) arm=${ctrl.armBlend.toFixed(2)}`
    );
  }
  if (ctrl.needsReset) {
    console.log("RESET NEEDED");
    break;
  }
}
