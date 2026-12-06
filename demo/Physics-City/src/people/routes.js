import { Vector3 } from "three";
import { WALKWAY_LANES } from "../city/createCity.js";
import { STRIDE_LENGTH } from "./walkCycle.js";
const LANE_SPEEDS = [1.3, 1.45];
const STARTING_GAP = 1.2;
const LOOK_AHEAD = 1.5;
const ahead = new Vector3();
function startingRoutes(count, blocks, random) {
  const routes = [];
  while (routes.length < count) {
    const lane = random() < 0.5 ? 0 : 1;
    const block = blocks[Math.floor(random() * blocks.length)];
    const distance = random() * loopLength(lane);
    const crowded = routes.some((route) => route.block === block && route.lane === lane && distanceRound(route.distance, distance, loopLength(lane)) < STARTING_GAP);
    if (!crowded) routes.push({ block, lane, speed: LANE_SPEEDS[lane], direction: lane === 0 ? 1 : -1, distance, phase: random() * 2 * Math.PI });
  }
  return routes;
}
function advanceRoute(route, timestep) {
  route.distance += route.speed * timestep * route.direction;
  route.phase += 2 * Math.PI * route.speed / STRIDE_LENGTH * timestep;
}
function placeOnRoute(route, placement) {
  const halfSize = WALKWAY_LANES[route.lane];
  pointOnLoop(route.block, halfSize, route.distance, placement.position);
  pointOnLoop(route.block, halfSize, route.distance + LOOK_AHEAD * route.direction, ahead);
  ahead.sub(placement.position).setY(0);
  placement.heading = Math.atan2(ahead.x, ahead.z);
  placement.velocity.copy(ahead).normalize().multiplyScalar(route.speed);
}
function newPlacement() {
  return { position: new Vector3(), heading: 0, velocity: new Vector3() };
}
function distanceRound(first, second, length) {
  const apart = ((first - second) % length + length) % length;
  return Math.min(apart, length - apart);
}
function loopLength(lane) {
  return 8 * WALKWAY_LANES[lane];
}
function pointOnLoop(center, halfSize, distance, target) {
  const side = 2 * halfSize;
  const length = 4 * side;
  const along = (distance % length + length) % length;
  const edge = Math.floor(along / side);
  const into = along - edge * side - halfSize;
  const corners = [
    [halfSize, into],
    [-into, halfSize],
    [-halfSize, -into],
    [into, -halfSize]
  ];
  const [east, north] = corners[edge];
  return target.set(center.x + east, 0, center.z + north);
}
export {
  advanceRoute,
  newPlacement,
  placeOnRoute,
  startingRoutes
};
