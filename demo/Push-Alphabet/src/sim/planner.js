// Browser-adapted push planner for push-alphabet.
//
// The upstream registry/skills/push-letters-mpc is a shooting MPC over a MuJoCo twin
// (mpc_letter.py + planner.py + bimanual_rss.py). This module keeps its core ideas
// and drops the heavy stack (pymunk / shapely / MuJoCo / RoboSimStudio):
//
//   * a contact library per glyph (mpc_letter.contact_library),
//   * a cheap quasi-static prescreen of reachable contacts,
//   * rollouts of the push primitive in a Rapier 2D twin of the table,
//   * a two-arm sequencer: goals split by nearer arm, both arms work concurrently,
//     placed letters are re-checked and re-queued if knocked out of place.
//
// All units are metres / radians in the work-surface frame.

import { LAYOUT, LETTERS } from '../data/letters.js';
import { Sim, ARM_LAYOUT } from './sim.js';
import {
  wrapAngle, clamp, rot2, hypot,
} from './mathx.js';
import {
  poseRings, ringsDistance, ringsPointDistance, contactLibrary,
} from './geom.js';
import { reachable, sampleStart, splitArms } from './layout.js';

export const PLAN = {
  r: LAYOUT.pusherRadius,
  clear: 0.003,          // standoff gap: pusher rim to contact point
  lead: 0.008,           // push setpoint lead per planner step [m]
  ctrlDt: 0.05,          // planner step [s]
  physSteps: 6,          // 0.05 s / (1/120 s)
  pushVmax: 0.16,        // m/s: 8 mm per planner step
  transitVmax: 0.55,     // m/s while lifted
  maxTicks: 18,          // longest rollout: 0.9 s, ~144 mm of advance
  nSim: 10,              // rollouts per plan
  kappa: 0.12,           // m per rad in the pose error (upstream 180 mm/rad)
  rotThreshold: 0.28,    // |yaw error| [rad] above which position drag is discounted
  rotAlpha: 0.5,         // position weight while rotating (upstream 0.3)
  placeTol: 0.0075,      // declare a letter placed (below the 10 mm rule)
  giveUpPlans: 36,       // plans before giving up on a letter
  settleTime: 0.8,       // s to hold after the last letter before the verdict
  goalTol: LAYOUT.goalTol,
  restSpeed: 0.02,
};

const CONTACT_CACHE = {};
function contactsFor(ch) {
  if (!CONTACT_CACHE[ch]) CONTACT_CACHE[ch] = contactLibrary(LETTERS[ch]);
  return CONTACT_CACHE[ch];
}

// The shared push primitive: the executor and the twin rollouts both call this.
export function pushSetpoint(agent, pose, c_l, u_l, r, lead) {
  const u_w = rot2(u_l[0], u_l[1], pose.yaw);
  const c_rel = rot2(c_l[0], c_l[1], pose.yaw);
  const c_des = [pose.x + c_rel[0], pose.y + c_rel[1]];
  const approach = (c_des[0] - agent[0]) * u_w[0] + (c_des[1] - agent[1]) * u_w[1] - r;
  const eff = approach > 0.001 ? clamp(approach, lead, 0.009) : lead;
  let cx = c_des[0] - (agent[0] + u_w[0] * r);
  let cy = c_des[1] - (agent[1] + u_w[1] * r);
  const along = cx * u_w[0] + cy * u_w[1];
  cx -= along * u_w[0];
  cy -= along * u_w[1];
  const nn = Math.hypot(cx, cy);
  const cap = 1.2 * eff;
  if (nn > cap) { cx *= cap / nn; cy *= cap / nn; }
  return [agent[0] + u_w[0] * eff + cx, agent[1] + u_w[1] * eff + cy];
}

function foldDelta(letter, goalYaw, theta) {
  let best = wrapAngle(goalYaw - theta);
  let bestCost = Math.abs(best);
  for (const [d, ov] of letter.folds) {
    if (d === 0) continue;
    const e = wrapAngle(goalYaw + d - theta);
    const cost = Math.abs(e) + 6 * (1 - ov);
    if (cost < bestCost) { best = e; bestCost = cost; }
  }
  return best;
}

// Large yaw errors are worked off first: position drag from rotation pushes is
// discounted (alpha), as upstream mpc_letter._E does ("alpha discounts the
// position term while a large rotation is being worked off").
function planMode(policy, pose) {
  const dth = Math.abs(foldDelta(policy.letter, policy.goal.yaw, pose.yaw));
  if (dth > PLAN.rotThreshold) return { alpha: PLAN.rotAlpha, band: 0 };
  return { alpha: 1.0, band: policy.band };
}

// Pose error in metres of "pushing distance": position + angle priced at KAPPA.
function poseError(policy, pose, opts = {}) {
  const alpha = opts.alpha ?? 1.0;
  const band = opts.band ?? policy.band;
  const kap = opts.kappa ?? PLAN.kappa;
  const dp = Math.hypot(policy.goal.x - pose.x, policy.goal.y - pose.y);
  const dth = foldDelta(policy.letter, policy.goal.yaw, pose.yaw);
  let e = alpha * dp + kap * Math.max(0, Math.abs(dth) - band);
  // price approaching the table edge (upstream arena margin)
  const margin = policy.rmax + 0.045;
  const tx = LAYOUT.table.x, ty = LAYOUT.table.y;
  e += 2.2 * Math.max(0, margin - Math.min(pose.x - tx[0], tx[1] - pose.x));
  e += 2.2 * Math.max(0, margin - Math.min(pose.y - ty[0], ty[1] - pose.y));
  return e;
}

function otherPenalty(nowPoses, refPoses, active, placed, goals) {
  let pen = 0;
  for (let j = 0; j < refPoses.length; j++) {
    if (j === active) continue;
    const dpos = hypot(nowPoses[j].x - refPoses[j].x, nowPoses[j].y - refPoses[j].y);
    const drot = Math.abs(wrapAngle(nowPoses[j].yaw - refPoses[j].yaw));
    const d = dpos + 0.03 * drot;
    if (placed.has(j)) {
      const g = goals[j];
      const stillIn = hypot(nowPoses[j].x - g.x, nowPoses[j].y - g.y) <= 0.008;
      if (stillIn) pen += 2 * d;
      else pen += 8 * d + 0.4;
    } else {
      pen += 1.5 * d;
    }
  }
  return pen;
}

function makePolicy(letterInfo) {
  const data = letterInfo.data;
  const contacts = contactsFor(letterInfo.ch);
  const rotCapable = contacts.some((c) => c.lever >= 0.020);
  return {
    letterInfo,
    letter: data,
    goal: letterInfo.goal,
    contacts,
    rmax: data.rmax,
    inertia: data.inertia,
    band: Math.max(data.band, 0.18),
    rotCapable,
    yawTol: Math.max(0.20, data.band),
    plans: 0,
  };
}

function nearGoal(policy, pose) {
  const dp = hypot(policy.goal.x - pose.x, policy.goal.y - pose.y);
  const dth = Math.abs(foldDelta(policy.letter, policy.goal.yaw, pose.yaw));
  const yawOk = dth <= (policy.rotCapable ? policy.yawTol : Math.max(0.20, policy.band + 0.12));
  return dp <= PLAN.placeTol && yawOk;
}

function withinFinal(goal, pose) {
  return Math.hypot(goal.x - pose.x, goal.y - pose.y) <= PLAN.goalTol;
}

export class WordRunner {
  constructor(R, wordInfo, seed, opts = {}) {
    this.R = R;
    this.wordInfo = wordInfo;
    this.seed = seed;
    this.opts = opts;
    this.startPoses = opts.startPoses || sampleStart(wordInfo, seed);
    this.sim = new Sim(R, wordInfo, this.startPoses);
    this.twin = { left: new Sim(R, wordInfo, this.startPoses, { arms: ['left'] }), };
    this.twin.right = new Sim(R, wordInfo, this.startPoses, { arms: ['right'] });
    this.goals = wordInfo.letters.map((l) => l.goal);
    this.time = 0;
    this.ctrlTicks = 0;
    this.plannerSteps = 0;
    this.pushes = 0;
    this.plans = 0;
    this.done = false;
    this.success = false;
    this.verdict = null;
    this.finishing = 0;
    this.nPlaced = 0;
    this.failed = new Set();
    const split = splitArms(wordInfo);
    this.split = split;
    this.runners = {};
    for (const arm of ['left', 'right']) {
      this.runners[arm] = {
        arm,
        queue: [...split[arm]],
        active: null,
        state: 'idle',
        placed: new Set(),
        policy: null,
        plan: null,
        pushTick: 0, eBest: Infinity, eBestTick: 0, noImp: 0,
        homeX: ARM_LAYOUT[arm].home[0], homeY: ARM_LAYOUT[arm].home[1],
      };
    }
  }

  getPoses() { return this.sim.getPoses(); }

  stepOnce() {
    if (this.done) return;
    const posesNow = this.sim.getPoses();
    for (const arm of ['left', 'right']) this.preArm(arm, posesNow);
    for (let k = 0; k < PLAN.physSteps; k++) this.sim.physicsStep();
    this.time += PLAN.ctrlDt;
    this.ctrlTicks++;
    for (const arm of ['left', 'right']) this.postArm(arm);
    this.checkFinished();
  }

  // advance by `seconds` of simulated time (headless tests, fast-forward)
  advance(seconds) {
    const ticks = Math.round(seconds / PLAN.ctrlDt);
    for (let i = 0; i < ticks && !this.done; i++) this.stepOnce();
  }

  preArm(arm, posesNow) {
    const r = this.runners[arm];
    const sim = this.sim;
    const p = sim.getPusher(arm);
    if (r.state === 'idle') {
      if (!r.queue.length) {
        // park lifted at home
        sim.setPusher(arm, [r.homeX, r.homeY], false, PLAN.transitVmax);
        return;
      }
      r.active = r.queue.shift();
      r.policy = makePolicy(this.wordInfo.letters[r.active]);
      r.state = 'plan';
      r.policy.plans = 0;
    }
    if (r.state === 'settle') {
      sim.setPusher(arm, [p.x, p.y], false, 0);
      return;
    }
    if (r.state === 'plan') {
      const pose = posesNow[r.active];
      if (nearGoal(r.policy, pose)) {
        r.state = 'settle';
        r.settleTicks = 0;
        sim.setPusher(arm, [p.x, p.y], false, 0);
        return;
      }
      if (r.policy.plans >= PLAN.giveUpPlans) {
        // give up on this letter (honest failure, like upstream planner_gave_up)
        this.failed.add(r.active);
        r.active = null;
        r.policy = null;
        r.state = 'idle';
        sim.setPusher(arm, [r.homeX, r.homeY], false, PLAN.transitVmax);
        return;
      }
      const plan = this.choosePlan(arm, r, posesNow);
      if (!plan) {
        this.failed.add(r.active);
        r.active = null;
        r.policy = null;
        r.state = 'idle';
        sim.setPusher(arm, [r.homeX, r.homeY], false, PLAN.transitVmax);
        return;
      }
      r.plan = plan;
      r.state = 'goto';
      sim.setPusher(arm, plan.pre, false, PLAN.transitVmax);
      return;
    }
    if (r.state === 'goto') {
      sim.setPusher(arm, r.plan.pre, false, PLAN.transitVmax);
      return;
    }
    if (r.state === 'push') {
      const pose = posesNow[r.active];
      const sp = pushSetpoint([p.x, p.y], pose, r.plan.c, r.plan.u, PLAN.r, PLAN.lead);
      sim.setPusher(arm, sp, true, PLAN.pushVmax);
      return;
    }
  }

  postArm(arm) {
    const r = this.runners[arm];
    const sim = this.sim;
    const p = sim.getPusher(arm);
    if (r.state === 'settle') {
      r.settleTicks++;
      const pose = sim.getPose(r.active);
      const speed = sim.getSpeed(r.active);
      if (!nearGoal(r.policy, pose)) {
        r.state = 'plan';
      } else if (speed <= 0.025 || r.settleTicks >= 24) {
        r.placed.add(r.active);
        const posesNow = sim.getPoses();
        for (const j of [...r.placed]) {
          if (j !== r.active && !withinFinal(this.wordInfo.letters[j].goal, posesNow[j])) {
            r.placed.delete(j);
            r.queue.push(j);
          }
        }
        r.active = null;
        r.policy = null;
        r.state = 'idle';
        sim.setPusher(arm, [r.homeX, r.homeY], false, PLAN.transitVmax);
      }
      return;
    }
    if (r.state === 'goto') {
      const d = hypot(p.x - r.plan.pre[0], p.y - r.plan.pre[1]);
      if (d <= 0.0015) {
        sim.setPusher(arm, [p.x, p.y], true, PLAN.pushVmax);
        r.state = 'push';
        r.pushTick = 0;
        r.pushRef = sim.getPoses();
        r.eBest = Infinity;
        r.eBestTick = 0;
        r.noImp = 0;
      }
    } else if (r.state === 'push') {
      r.pushTick++;
      this.plannerSteps++;
      const pose = sim.getPose(r.active);
      const poses = sim.getPoses();
      const E = poseError(r.policy, pose, r.plan.mode)
        + otherPenalty(poses, r.pushRef, r.active, r.placed, this.goals);
      if (E < r.eBest - 1e-4) {
        r.eBest = E;
        r.eBestTick = r.pushTick;
        r.noImp = 0;
      } else {
        r.noImp++;
      }
      const stop = r.pushTick >= r.plan.ticks || r.pushTick >= PLAN.maxTicks || r.noImp >= 4;
      if (stop) {
        sim.setPusher(arm, [p.x, p.y], false, 0);
        r.state = 'plan';
        r.pushes++;
        this.pushes++;
      }
    } else if (r.active != null) {
      this.plannerSteps++;
    }
  }

  choosePlan(arm, r, posesNow) {
    const policy = r.policy;
    const active = r.active;
    const pose = posesNow[active];
    const agent = this.sim.getPusher(arm);
    const othersRings = [];
    for (let j = 0; j < posesNow.length; j++) {
      if (j === active) continue;
      othersRings.push(poseRings(this.wordInfo.letters[j].data, posesNow[j].x, posesNow[j].y, posesNow[j].yaw));
    }
    const activeRings = poseRings(policy.letter, pose.x, pose.y, pose.yaw);
    const otherArm = arm === 'left' ? 'right' : 'left';
    const op = this.sim.getPusher(otherArm);
    const r0 = PLAN.r;
    const bounds = LAYOUT.table;
    const buildFeas = (tolActive, tolOther) => {
      const out = [];
      for (let i = 0; i < policy.contacts.length; i++) {
        const ct = policy.contacts[i];
        const uw = rot2(ct.u[0], ct.u[1], pose.yaw);
        const cwR = rot2(ct.c[0], ct.c[1], pose.yaw);
        const cw = [pose.x + cwR[0], pose.y + cwR[1]];
        const pre = [cw[0] - uw[0] * (r0 + PLAN.clear), cw[1] - uw[1] * (r0 + PLAN.clear)];
        if (pre[0] < bounds.x[0] + r0 + 0.004 || pre[0] > bounds.x[1] - r0 - 0.004) continue;
        if (pre[1] < bounds.y[0] + r0 + 0.004 || pre[1] > bounds.y[1] - r0 - 0.004) continue;
        if (!reachable('work', arm, pre[0], pre[1])) continue;
        if (ringsPointDistance(activeRings, pre[0], pre[1]) < r0 + tolActive) continue;
        let ok = true;
        for (const rings of othersRings) {
          if (ringsPointDistance(rings, pre[0], pre[1]) < r0 + tolOther) { ok = false; break; }
        }
        if (!ok) continue;
        if (hypot(pre[0] - op.x, pre[1] - op.y) < 2 * r0 + 0.012) continue;
        out.push({ i, c: ct.c, u: ct.u, tsign: ct.tsign, lever: ct.lever, uw, cw, pre });
      }
      return out;
    };
    // strict clearance first; when a narrow gap between letters leaves no standoff,
    // relax the other-block margin a little (the placed neighbour may be nudged a few mm)
    let feas = buildFeas(0.0002, -0.0005);
    if (!feas.length) feas = buildFeas(-0.0015, -0.003);
    if (!feas.length) return null;

    const mode = planMode(policy, pose);
    const E0 = poseError(policy, pose, mode);
    const goal = policy.goal;
    const dp = [goal.x - pose.x, goal.y - pose.y];
    const dth = foldDelta(policy.letter, goal.yaw, pose.yaw);
    const scored = [];
    for (const f of feas) {
      let best = -Infinity;
      for (const s of [0.010, 0.025, 0.050, 0.090, 0.150]) {
        const nd = Math.hypot(dp[0] - f.uw[0] * s, dp[1] - f.uw[1] * s);
        const nth = dth - (f.tsign * f.lever * s) / policy.inertia;
        const gain = E0 - (mode.alpha * nd + PLAN.kappa * Math.max(0, Math.abs(nth) - mode.band)) - 0.10 * s;
        if (gain > best) best = gain;
      }
      best -= 0.12 * hypot(f.pre[0] - agent.x, f.pre[1] - agent.y);
      scored.push({ best, f });
    }
    scored.sort((a, b) => b.best - a.best);
    if (this.onCandidates) this.onCandidates(feas, scored, pose, policy, agent, mode);
    const cands = scored.slice(0, PLAN.nSim).map((s) => s.f);

    const refPoses = posesNow;
    let chosen = null;
    for (const cand of cands) {
      const res = this.rollout(arm, r, cand, posesNow, refPoses, mode);
      if (!chosen || res.bestE < chosen.bestE) chosen = { ...res, cand };
    }
    if (!chosen) return null;
    r.policy.plans++;
    this.plans++;
    return {
      pre: chosen.cand.pre,
      c: chosen.cand.c,
      u: chosen.cand.u,
      ticks: Math.max(1, chosen.ticks),
      score: chosen.bestE,
      e0: E0,
      mode,
      cand: chosen.cand,
    };
  }

  rollout(arm, r, cand, posesNow, refPoses, mode) {
    const twin = this.twin[arm];
    const active = r.active;
    const policy = r.policy;
    twin.setPoses(posesNow);
    twin.placePusher(arm, cand.pre[0], cand.pre[1], true);
    let agent = [cand.pre[0], cand.pre[1]];
    let bestE = Infinity, bestTick = 0, noImp = 0;
    for (let t = 0; t < PLAN.maxTicks; t++) {
      const pose = twin.getPose(active);
      const sp = pushSetpoint(agent, pose, cand.c, cand.u, PLAN.r, PLAN.lead);
      twin.setPusher(arm, sp, true, PLAN.pushVmax);
      for (let k = 0; k < PLAN.physSteps; k++) twin.physicsStep();
      const pp = twin.getPusher(arm);
      agent = [pp.x, pp.y];
      const npose = twin.getPose(active);
      const E = poseError(policy, npose, mode)
        + otherPenalty(twin.getPoses(), refPoses, active, r.placed, this.goals);
      if (this.onRolloutTick) this.onRolloutTick(t, npose, agent, E, cand);
      if (E < bestE - 1e-5) { bestE = E; bestTick = t + 1; noImp = 0; }
      else noImp++;
      if (noImp >= 4) break;
    }
    return { bestE, ticks: bestTick || 1 };
  }

  checkFinished() {
    const allIdle = this.runners.left.state === 'idle' && this.runners.right.state === 'idle'
      && this.runners.left.active == null && this.runners.right.active == null
      && this.runners.left.queue.length === 0 && this.runners.right.queue.length === 0;
    if (!allIdle) { this.finishing = 0; return; }
    this.finishing += PLAN.ctrlDt;
    if (this.finishing < PLAN.settleTime) return;
    // verdict: each letter's centre within +-10 mm of its goal, at rest (upstream rule)
    const poses = this.sim.getPoses();
    let placed = 0;
    for (const l of this.wordInfo.letters) {
      if (withinFinal(l.goal, poses[l.index]) && this.sim.getSpeed(l.index) <= PLAN.restSpeed) placed++;
    }
    this.nPlaced = placed;
    this.success = placed === this.wordInfo.letters.length;
    this.done = true;
    this.verdict = {
      word: this.wordInfo.word,
      seed: this.seed,
      success: this.success,
      nPlaced: placed,
      nLetters: this.wordInfo.letters.length,
      plannerSteps: this.plannerSteps,
      pushes: this.pushes,
      plans: this.plans,
      simTime: Math.round(this.time * 10) / 10,
      split: { left: this.split.left, right: this.split.right },
      letters: this.wordInfo.letters.map((l) => {
        const p = poses[l.index];
        const err = Math.hypot(p.x - l.goal.x, p.y - l.goal.y);
        const dth = Math.abs(foldDelta(l.data, l.goal.yaw, p.yaw));
        return {
          tag: l.tag, letter: l.ch,
          centreErrMm: Math.round(err * 10000) / 10,
          yawErrDeg: Math.round((dth * 180 / Math.PI) * 10) / 10,
          placed: err <= PLAN.goalTol && this.sim.getSpeed(l.index) <= PLAN.restSpeed,
        };
      }),
    };
  }

  dispose() {
    this.sim.dispose();
    this.twin.left.dispose();
    this.twin.right.dispose();
  }
}
