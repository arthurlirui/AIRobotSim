// Rapier 2D world for the browser port of push-alphabet.
//
// Top-down table plane in metres (the upstream work-surface frame):
//   x  from the arms (-0.525) toward the far side (+0.36); the goal row sits at x = -0.15
//   y  along the row; the left arm's base is at y = +0.19, the right arm's at -0.19
// The letter blocks are the upstream planner's simplified DejaVu Sans polygons, cut
// into convex triangles; each closed 2F-85 hand is a kinematic disc of radius 14.1 mm
// (the closed gripper's half closing-axis width), lifted clear when "up".
//
// Simplifications against the live RoboSimStudio cell (documented in the README):
// no arm dynamics / IK / link collisions (the hand follows its setpoints exactly, as
// in push_alphabet/twin_world.py), table friction as Rapier body damping instead of
// Coulomb contact with a floor, fingertips as a disc instead of a 32.8 x 24 mm box.

import RAPIER from '../../vendor/rapier/rapier.esm.js';
import { LAYOUT } from '../data/letters.js';

export const PHYS = {
  dt: 1 / 120,
  linearDamping: 30.0,
  angularDamping: 18.0,
  blockFriction: 0.05,
  restitution: 0.0,
  ccd: true,
};

let rapierReady = null;

export function initRapier() {
  if (!rapierReady) rapierReady = RAPIER.init().then(() => RAPIER);
  return rapierReady;
}

function addBlocks(R, world, wordInfo) {
  const blocks = [];
  const bounds = LAYOUT.table;
  for (const l of wordInfo.letters) {
    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(0, 0)
      .setLinearDamping(PHYS.linearDamping)
      .setAngularDamping(PHYS.angularDamping)
      .setCanSleep(false)
      .setCcdEnabled(PHYS.ccd);
    const body = world.createRigidBody(bodyDesc);
    const density = l.data.mass / l.data.area; // 2D density: mass per area
    for (const tri of l.data.tris) {
      const pts = new Float32Array([tri[0][0], tri[0][1], tri[1][0], tri[1][1], tri[2][0], tri[2][1]]);
      const cd = R.ColliderDesc.convexHull(pts)
        .setDensity(density)
        .setFriction(PHYS.blockFriction)
        .setRestitution(PHYS.restitution)
        .setFrictionCombineRule(R.CoefficientCombineRule.Min);
      world.createCollider(cd, body);
    }
    blocks.push({ body, letter: l });
  }
  // Soft table edges so a runaway block stops on the table instead of leaving it.
  const wallBody = world.createRigidBody(R.RigidBodyDesc.fixed());
  const t = 0.01;
  const x0 = bounds.x[0] - t, x1 = bounds.x[1] + t;
  const y0 = bounds.y[0] - t, y1 = bounds.y[1] + t;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
  const walls = [
    [cx, y0 - t / 2, hx, t / 2],
    [cx, y1 + t / 2, hx, t / 2],
    [x0 - t / 2, cy, t / 2, hy],
    [x1 + t / 2, cy, t / 2, hy],
  ];
  for (const [wx, wy, whx, why] of walls) {
    world.createCollider(
      R.ColliderDesc.cuboid(whx, why).setTranslation(wx, wy).setFriction(0).setRestitution(0.05),
      wallBody
    );
  }
  return blocks;
}

export class Sim {
  /**
   * @param wordInfo  buildWord() result
   * @param startPoses [{x,y,yaw}] per letter
   * @param opts { arms: ['left','right'] }  which pushers exist (rollout twins use one)
   */
  constructor(R, wordInfo, startPoses, opts = {}) {
    this.R = R;
    this.wordInfo = wordInfo;
    this.arms = opts.arms || ['left', 'right'];
    this.world = new R.World({ x: 0, y: 0 });
    this.world.timestep = PHYS.dt;
    this.blocks = addBlocks(R, this.world, wordInfo);
    this.pushers = {};
    for (const arm of this.arms) {
      const home = LAYOUT.arms[arm].home;
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(home[0], home[1])
      );
      const collider = this.world.createCollider(
        R.ColliderDesc.ball(LAYOUT.pusherRadius).setFriction(0).setRestitution(0),
        body
      );
      collider.setEnabled(false);
      this.pushers[arm] = {
        body, collider,
        x: opts.initial?.[arm]?.x ?? home[0],
        y: opts.initial?.[arm]?.y ?? home[1],
        down: false,
        target: [opts.initial?.[arm]?.x ?? home[0], opts.initial?.[arm]?.y ?? home[1]],
        vmax: 0,
      };
      body.setNextKinematicTranslation({ x: this.pushers[arm].x, y: this.pushers[arm].y });
    }
    this.setPoses(startPoses);
    this.time = 0;
  }

  setPoses(poses) {
    for (let i = 0; i < this.blocks.length; i++) {
      this.setPose(i, poses[i], true);
    }
  }

  setPose(i, pose, wake = true) {
    const b = this.blocks[i].body;
    b.setTranslation({ x: pose.x, y: pose.y }, wake);
    b.setRotation(pose.yaw, wake);
    b.setLinvel({ x: 0, y: 0 }, wake);
    b.setAngvel(0, wake);
  }

  getPose(i) {
    const b = this.blocks[i].body;
    const t = b.translation();
    return { x: t.x, y: t.y, yaw: b.rotation() };
  }

  getPoses() {
    return this.blocks.map((_, i) => this.getPose(i));
  }

  getSpeed(i) {
    const v = this.blocks[i].body.linvel();
    return Math.hypot(v.x, v.y);
  }

  resetKinematics() {
    for (const i of this.blocks.keys()) {
      const b = this.blocks[i].body;
      b.setLinvel({ x: 0, y: 0 }, true);
      b.setAngvel(0, true);
    }
  }

  setPusher(arm, target, down, vmax) {
    const p = this.pushers[arm];
    p.target = target;
    p.vmax = vmax;
    if (down !== p.down) {
      p.down = down;
      p.collider.setEnabled(down);
    }
  }

  placePusher(arm, x, y, down) {
    const p = this.pushers[arm];
    p.x = x; p.y = y;
    p.target = [x, y];
    p.vmax = 0;
    if (down !== p.down) {
      p.down = down;
      p.collider.setEnabled(down);
    }
    p.body.setTranslation({ x, y }, true);
    p.body.setNextKinematicTranslation({ x, y });
  }

  getPusher(arm) {
    const p = this.pushers[arm];
    return { x: p.x, y: p.y, down: p.down };
  }

  // Advance the world by one physics tick, moving each pusher toward its target
  // at its commanded top speed (the same primitive the twin rollouts replay).
  physicsStep() {
    const dt = PHYS.dt;
    for (const arm of this.arms) {
      const p = this.pushers[arm];
      const dx = p.target[0] - p.x, dy = p.target[1] - p.y;
      const d = Math.hypot(dx, dy);
      const step = p.vmax * dt;
      if (d > 1e-9 && step > 1e-9) {
        if (d <= step) { p.x = p.target[0]; p.y = p.target[1]; }
        else { p.x += (dx / d) * step; p.y += (dy / d) * step; }
      }
      p.body.setNextKinematicTranslation({ x: p.x, y: p.y });
    }
    this.world.step();
    this.time += dt;
    return dt;
  }

  dispose() {
    this.world.free();
  }
}

export const { arms: ARM_LAYOUT } = LAYOUT;
export { LAYOUT };
