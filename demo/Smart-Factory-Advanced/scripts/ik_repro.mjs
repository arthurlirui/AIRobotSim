// IK 启动失败的诊断脚本：复现 armcell.js 离线求解 PICK_APPROACH 关键帧
// 用法: node scripts/ik_repro.mjs
import { createIKSession } from "../src/kinematics/inverse.js";

const DOWNWARD_TOOL_POSE = { roll: 0, pitch: 0, yaw: -Math.PI / 2 };
const APPROACH_CLEARANCE = 0.4;
const GRIP_TCP_OFFSET = 0.19;
const base = { x: 12, y: 0, z: 6.0 };
const pickPoint = { x: 12, y: 0.89 + 0.17, z: 3.2 };

const toLocal = (world) => ({ x: world.x - base.x, y: world.y, z: world.z });
const pickTCP = { x: pickPoint.x, y: pickPoint.y + GRIP_TCP_OFFSET, z: pickPoint.z };

const homeAngles = [0, 34, -58, 0, 30, 0];
const target = toLocal({ ...pickTCP, y: pickTCP.y + APPROACH_CLEARANCE });

const seed = homeAngles.map((deg) => (deg * Math.PI) / 180);
seed[0] = Math.atan2(-target.z, target.x);

for (const maxIterations of [220, 600, 2000]) {
  const session = createIKSession(
    { position: target, orientation: DOWNWARD_TOOL_POSE },
    seed,
    null,
    { maxIterations }
  );
  while (session.step()) {}
  const s = session.state;
  console.log(
    `maxIter=${maxIterations} -> converged=${s.converged} stalled=${s.stalled} ` +
      `posErr=${s.positionError.toFixed(4)} oriErr=${(s.orientationError * 180 / Math.PI).toFixed(2)}° ` +
      `iters=${s.iterations}`
  );
}
