import { Pedestrian } from "./Pedestrian.js";
import { advanceRoute, newPlacement, placeOnRoute, startingRoutes } from "./routes.js";
import { standingPose, walkPose } from "./walkCycle.js";
const KNOCK_DOWN_FORCE = 1500;
const KNOCKED_OFF_BALANCE = 0.6;
const RECOVERY_TIME = 8;
class Crowd {
  name = "crowd";
  walkers = [];
  walkerOfPart = /* @__PURE__ */ new Map();
  constructor(world, options) {
    for (const route of startingRoutes(options.count, options.blocks, options.random)) {
      const placement = newPlacement();
      placeOnRoute(route, placement);
      const pose = walkPose(route.phase, standingPose());
      const person = new Pedestrian(world, placement, pose, { scene: options.scene, shirtColor: Math.floor(options.random() * 16777215) });
      const walker = Object.assign(route, { person, downFor: 0, pose, placement });
      this.walkers.push(walker);
      for (const part of person.parts.values()) this.walkerOfPart.set(part, walker);
    }
  }
  get people() {
    return this.walkers.map((walker) => walker.person);
  }
  /** How many people are walking, and how many are lying down. */
  get counts() {
    const walking = this.walkers.filter((walker) => walker.person.walking).length;
    return { walking, down: this.walkers.length - walking };
  }
  applyForces(_world, timestep) {
    for (const walker of this.walkers) {
      if (!walker.person.walking) {
        walker.downFor -= timestep;
        if (walker.downFor <= 0) this.getUp(walker);
        continue;
      }
      advanceRoute(walker, timestep);
      placeOnRoute(walker, walker.placement);
      walkPose(walker.phase, walker.pose);
      walker.person.followPose(walker.placement, walker.pose);
    }
  }
  /** Knocks over anyone hit hard, or pushed off their path. */
  afterStep(world) {
    for (const contact of world.contacts) {
      if (contact.normalImpulse / world.timestep < KNOCK_DOWN_FORCE) continue;
      const walker = this.walkerOfPart.get(contact.bodyA) ?? this.walkerOfPart.get(contact.bodyB);
      const other = this.walkerOfPart.has(contact.bodyA) ? contact.bodyB : contact.bodyA;
      if (walker && other.type !== "static") this.knockDown(walker);
    }
    for (const walker of this.walkers) {
      if (!walker.person.walking) continue;
      const pelvis = walker.person.parts.get("pelvis");
      if (Math.hypot(pelvis.position.x - walker.placement.position.x, pelvis.position.z - walker.placement.position.z) > KNOCKED_OFF_BALANCE) this.knockDown(walker);
    }
  }
  knockDown(walker) {
    if (!walker.person.walking) return;
    walker.person.walking = false;
    walker.downFor = RECOVERY_TIME;
  }
  getUp(walker) {
    placeOnRoute(walker, walker.placement);
    walkPose(walker.phase, walker.pose);
    walker.person.standUp(walker.placement, walker.pose);
  }
}
export {
  Crowd
};
