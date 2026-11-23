"""
Driving-stack reference implementations for the :class:`~robots.vehicle.
BicycleVehicle` (functional design §6.1).

* :class:`DrivingStackBase` — the perception→planning→control contract,
  ``kind="driving"``.  Observations are the usual per-robot dict plus the
  world-injected ``lane_map`` (a :class:`citymap.citymap_api.CityMap`
  road network) and the stack's ``route`` (node-id path on that network).
* :class:`LaneKeepStack` — lane keeping on the current route segment with
  a Pure Pursuit lateral controller and a look-ahead speed profile.
* :class:`AStarFrenetStack` — A* routing over the road network (Dijkstra
  by length) + the same Pure Pursuit follower, with a stationary-obstacle
  slow-down along the route (a one-dimensional stand-in for a full Frenet
  local planner).
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Optional

import numpy as np

from algorithms.base import AlgorithmBase, AlgorithmOutput
from simlab.registry import register

if TYPE_CHECKING:
    from simlab.world import World


class DrivingStackBase(AlgorithmBase):
    """
    Autonomous-driving stack contract (``kind="driving"``).

    Config:
        ``robot_id`` (str) — the ego vehicle's id in the world.
        ``route``    (list[int]) — road-network node path to follow.
        ``cruise_speed`` (float, m/s, default 8.0).

    Output ``actions[robot_id]`` convention: ``(speed, steer_deg)`` for
    :class:`~robots.vehicle.BicycleVehicle`.
    """
    kind = "driving"

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.robot_id = self.cfg.get("robot_id",
                                     next(iter(world.robots), None))
        self.route = list(self.cfg.get("route", []))
        self.cruise_speed = float(self.cfg.get("cruise_speed", 8.0))
        self.seg_idx = 0
        self._progress = 0.0

    # ------------------------------------------------------------------

    def _segment(self, world: "World"):
        """Current (a, b) route segment as 2-D arrays, or None when done."""
        if self.seg_idx >= len(self.route) - 1:
            return None
        net = world.env.roads
        return (net.node_pos[self.route[self.seg_idx]],
                net.node_pos[self.route[self.seg_idx + 1]])

    def _advance_segment(self, world: "World") -> bool:
        """Hop to the next segment once the vehicle passes its end."""
        seg = self._segment(world)
        if seg is None:
            return False
        a, b = seg
        robot = world.robots.get(self.robot_id)
        if robot is None:
            return False
        ab = b - a
        s = float((robot.position[:2] - a) @ ab / (np.linalg.norm(ab) + 1e-12))
        if s >= np.linalg.norm(ab):
            self.seg_idx += 1
            return self._segment(world) is not None
        return True

    def route_remaining(self, world: "World") -> float:
        """Remaining route length [m] (progress metric)."""
        seg = self._segment(world)
        if seg is None:
            return 0.0
        net = world.env.roads
        a, b = seg
        robot = world.robots.get(self.robot_id)
        s = float((robot.position[:2] - a) @ (b - a)) \
            / (np.linalg.norm(b - a) + 1e-12)
        rest = float(np.linalg.norm(b - a) - max(s, 0.0))
        for k in range(self.seg_idx + 1, len(self.route) - 1):
            rest += float(np.linalg.norm(
                net.node_pos[self.route[k + 1]]
                - net.node_pos[self.route[k]]))
        return rest


@register("driving", "lane_keep")
class LaneKeepStack(DrivingStackBase):
    """
    Lane keeping with a Pure Pursuit lateral controller.

    Pure Pursuit: aim at a point on the route ``L_d`` metres ahead of the
    closest route point and steer with

        δ = atan(2 · L · sin(α) / L_d)

    where α is the angle between the vehicle heading and the look-ahead
    direction and L the wheelbase — the classic curvature-continuous
    lane-keeping law.
    """
    name = "lane_keep"

    #: Pure Pursuit look-ahead distance [m]
    LOOKAHEAD = 6.0

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self._lateral_errors: list[float] = []

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        if not self._advance_segment(world):
            # route finished: stop
            return AlgorithmOutput(actions={self.robot_id: (0.0, 0.0)},
                                   data={"done": True})
        seg = self._segment(world)
        robot = world.robots.get(self.robot_id)
        if seg is None or robot is None:
            return AlgorithmOutput()
        a, b = seg

        # ---- look-ahead point on the (current + next) route polyline ----
        net = world.env.roads
        pts = [a, b]
        if self.seg_idx + 2 < len(self.route):
            pts.append(net.node_pos[self.route[self.seg_idx + 2]])
        poly = np.vstack(pts)
        segs = np.diff(poly, axis=0)
        seg_len = np.linalg.norm(segs, axis=1) + 1e-12
        s = np.concatenate([[0.0], np.cumsum(seg_len)])
        # closest point by per-segment projection (NOT nearest vertex:
        # once the vehicle moves past a vertex the nearest-vertex rule
        # puts the target behind it and the controller chases its tail)
        pos2 = robot.position[:2]
        best_d, best_s = np.inf, 0.0
        for k in range(len(poly) - 1):
            d = segs[k]
            u = float(np.clip((pos2 - poly[k]) @ d
                              / (seg_len[k] ** 2), 0.0, 1.0))
            proj = poly[k] + u * d
            dist = float(np.linalg.norm(proj - pos2))
            if dist < best_d:
                best_d, best_s = dist, s[k] + u * seg_len[k]
        target_s = min(best_s + self.LOOKAHEAD, s[-1] - 1e-6)
        k = int(np.searchsorted(s, target_s) - 1)
        k = max(0, min(k, len(poly) - 2))
        target = poly[k] + segs[k] * ((target_s - s[k]) / seg_len[k])

        # ---- Pure Pursuit steering --------------------------------------
        to_target = target - robot.position[:2]
        alpha = np.arctan2(to_target[1], to_target[0]) - robot.yaw
        steer_rad = np.arctan(2.0 * robot.wheelbase * np.sin(alpha)
                              / self.LOOKAHEAD)
        steer_deg = float(np.rad2deg(steer_rad))

        # slow down while turning (curvature-aware speed profile)
        speed = self.cruise_speed * float(
            np.clip(1.0 - abs(steer_rad) / (np.deg2rad(30.0) + 1e-9)
                    * 0.6, 0.35, 1.0))

        # bookkeeping
        self._lateral_errors.append(abs(robot.lateral_offset(a, b)))
        self._progress = 1.0 - self.route_remaining(world) / max(
            self.route_initial_length(world), 1e-9)

        return AlgorithmOutput(
            actions={self.robot_id: (speed, steer_deg)},
            data={"lateral_error": self._lateral_errors[-1],
                  "progress": self._progress,
                  "speed": speed})

    def route_initial_length(self, world: "World") -> float:
        if not hasattr(self, "_route_len"):
            net = world.env.roads
            self._route_len = float(sum(
                np.linalg.norm(net.node_pos[self.route[k + 1]]
                               - net.node_pos[self.route[k]])
                for k in range(len(self.route) - 1)))
        return self._route_len

    def metrics(self) -> dict:
        if not self._lateral_errors:
            return {"drive.mean_lateral_error": 0.0}
        err = np.array(self._lateral_errors)
        return {
            "drive.mean_lateral_error": float(err.mean()),
            "drive.max_lateral_error": float(err.max()),
            "drive.progress": float(getattr(self, "_progress", 0.0)),
        }


@register("driving", "astar_frenet")
class AStarFrenetStack(LaneKeepStack):
    """
    A* (Dijkstra-by-length) global routing + Pure Pursuit following with a
    longitudinal slow-down for stationary obstacles near the route — a
    1-D stand-in for the full Frenet local planner.

    Config additionally accepts:
        ``origin`` / ``destination`` — ENU positions; the route is planned
        on the world's road network when ``route`` is not given.
        ``obstacles`` — (N, 2) stationary obstacle positions to brake for.
    """
    name = "astar_frenet"

    #: standstill gap kept in front of obstacles [m]; slightly larger
    #: than the strict minimum because the one-step command lag of the
    #: discrete controller eats into the sqrt-braking curve's margin
    STOP_GAP = 5.0

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        cfg = dict(cfg or {})
        if not cfg.get("route"):
            net = world.env.roads
            src = net.nearest_node(np.asarray(cfg.get(
                "origin", [0.0, 0.0, 0.0]), dtype=float))
            dst = net.nearest_node(np.asarray(cfg.get(
                "destination", [0.0, 0.0, 0.0]), dtype=float))
            route = net.shortest_path(src, dst)
            if route is None:
                raise ValueError("no route from origin to destination")
            cfg["route"] = route
        super().setup(world, cfg)
        self.obstacles = np.asarray(self.cfg.get("obstacles", np.zeros((0, 2))),
                                    dtype=float).reshape(-1, 2)
        self._min_clearance = np.inf

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        out = super().step(world, observations)
        if not out.actions.get(self.robot_id):
            return out
        robot = world.robots.get(self.robot_id)
        if robot is None or self.obstacles.shape[0] == 0:
            return out
        # longitudinal brake for the closest obstacle ahead: kinematic
        # stopping curve v = sqrt(2·a·(clearance − d_stop)) so the command
        # always respects the vehicle's own deceleration limit
        d = np.linalg.norm(self.obstacles - robot.position[:2], axis=1)
        ahead = [(di, o) for di, o in zip(d, self.obstacles)
                 if (o - robot.position[:2]) @ np.array(
                     [np.cos(robot.yaw), np.sin(robot.yaw)]) > 0]
        clearance = min((di for di, _ in ahead), default=np.inf)
        self._min_clearance = min(self._min_clearance, clearance)
        if clearance < 60.0:
            speed, steer = out.actions[self.robot_id]
            brake_speed = float(np.sqrt(
                2.0 * robot.max_accel * max(clearance - self.STOP_GAP, 0.0)))
            out.actions[self.robot_id] = (min(speed, brake_speed), steer)
        return out

    def metrics(self) -> dict:
        m = super().metrics()
        m["drive.min_obstacle_clearance"] = float(self._min_clearance) \
            if np.isfinite(self._min_clearance) else -1.0
        return m
