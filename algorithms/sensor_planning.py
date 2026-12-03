"""
Sensor-planning algorithm family (functional design §5.2),
``kind="sensorplan"``.

* :class:`NextBestViewPlanner` — information-greedy viewpoint selection
  for exploration / reconstruction: a local occupancy/coverage grid is
  built from the robot's lidar; candidate viewpoints are scored by how
  much *new* ground they would observe, and the winner becomes the goal.
* :class:`CoveragePlanner` — boustrophedon (lawnmower) coverage of a
  rectangular work area, with per-waypoint progress tracking.
* :class:`CooperativeSensingSwarm` — nearest-centroid region partition
  (a light Voronoi): every robot owns its cell and sweeps the cell's
  waypoints, giving partition-of-unity coverage without overlap.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Optional

import numpy as np

from algorithms.base import AlgorithmBase, AlgorithmOutput
from simlab.registry import register

if TYPE_CHECKING:
    from simlab.world import World


class _CoverageGrid:
    """Coarse 2-D grid remembering which cells have been observed."""

    def __init__(self, origin, size: float, resolution: float):
        self.origin = np.asarray(origin, dtype=float)[:2]
        self.size = float(size)
        self.res = float(resolution)
        self.n = int(np.ceil(size / self.res))
        self.cells = np.zeros((self.n, self.n), dtype=bool)

    def mark_ray(self, origin2, hit2):
        """Mark cells along a 2-D lidar ray (including the hit cell)."""
        a = np.asarray(origin2, dtype=float)
        b = np.asarray(hit2, dtype=float)
        length = float(np.linalg.norm(b - a))
        steps = max(int(length / (self.res * 0.5)), 1)
        for s in range(steps + 1):
            p = a + (b - a) * (s / steps)
            self.mark_point(p)

    def mark_point(self, p) -> None:
        i, j = self.cell_index(p)
        if 0 <= i < self.n and 0 <= j < self.n:
            self.cells[i, j] = True

    def cell_index(self, p) -> tuple[int, int]:
        p = np.asarray(p, dtype=float)
        return (int(np.floor((p[0] - self.origin[0]) / self.res)),
                int(np.floor((p[1] - self.origin[1]) / self.res)))

    def observed_fraction(self, region=None) -> float:
        if region is None:
            return float(self.cells.mean())
        i0, j0, i1, j1 = region
        sub = self.cells[max(i0, 0):min(i1, self.n),
                         max(j0, 0):min(j1, self.n)]
        return float(sub.mean()) if sub.size else 0.0

    def count_new(self, points) -> int:
        """How many of ``points`` fall into never-observed cells."""
        n = 0
        for p in np.atleast_2d(points):
            i, j = self.cell_index(p)
            if 0 <= i < self.n and 0 <= j < self.n and not self.cells[i, j]:
                n += 1
        return n


@register("sensorplan", "nbv")
class NextBestViewPlanner(AlgorithmBase):
    """
    Next-best-view exploration: drive toward the candidate viewpoint
    that observes the most unseen cells.

    Observation contract: the usual per-robot dict (``pose_truth``,
    ``lidar`` as (n,2) angle/range pairs).

    Output ``actions[robot_id]``: world-frame velocity toward the chosen
    viewpoint (the world integrates it for any robot type).
    """
    kind = "sensorplan"
    name = "nbv"

    #: candidate viewpoint ring radius / angular samples
    RADIUS = 8.0
    ANGLES = 12
    SPEED = 2.0

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.robot_id = self.cfg.get("robot_id",
                                     next(iter(world.robots), None))
        size = float(self.cfg.get("region_size", 60.0))
        self.grid = _CoverageGrid(self.cfg.get("region_origin",
                                               [-size / 2, -size / 2]),
                                  size, float(self.cfg.get("grid_res", 2.0)))
        self._steps = 0
        self._goal: Optional[np.ndarray] = None

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        obs = observations.get(self.robot_id, {})
        robot = world.robots.get(self.robot_id)
        if robot is None or "lidar" not in obs:
            return AlgorithmOutput()

        # 1) absorb the current scan into the coverage grid
        pos = robot.position[:2]
        yaw = float(getattr(robot, "yaw", 0.0))
        # lidar bearings are body-frame (World._lidar contract) — rotate
        # into the world frame or the coverage grid shears by yaw
        cy, sy = np.cos(yaw), np.sin(yaw)
        for ang, rng in obs["lidar"]:
            bx, by = np.cos(ang), np.sin(ang)
            d = np.array([cy * bx - sy * by, sy * bx + cy * by])
            hit = pos + d * float(rng)
            self.grid.mark_ray(pos, hit)
        self._steps += 1

        # 2) score candidate viewpoints by unseen-cell gain
        best_goal, best_gain = None, 0
        for k in range(self.ANGLES):
            theta = 2 * np.pi * k / self.ANGLES
            cand = pos + self.RADIUS * np.array([np.cos(theta),
                                                 np.sin(theta)])
            # the sweep the candidate would see: ring samples around it
            probe = cand + 4.0 * np.stack(
                [np.cos(np.linspace(0, 2 * np.pi, 16, endpoint=False)),
                 np.sin(np.linspace(0, 2 * np.pi, 16, endpoint=False))],
                axis=1)
            gain = self.grid.count_new(np.vstack([cand, probe]))
            if gain > best_gain:
                best_gain, best_goal = gain, cand

        # 3) drive toward the best viewpoint (or keep the current goal)
        if best_goal is not None and (
                self._goal is None or best_gain > 0):
            self._goal = best_goal
        if self._goal is None:
            return AlgorithmOutput(data={"coverage": self.coverage()})

        to_goal = self._goal - pos
        dist = float(np.linalg.norm(to_goal))
        vel = np.zeros(3)
        if dist > 0.5:
            vel[:2] = to_goal / dist * self.SPEED
        return AlgorithmOutput(
            actions={self.robot_id: vel},
            data={"coverage": self.coverage(), "nbv_gain": int(best_gain)})

    def coverage(self) -> float:
        return self.grid.observed_fraction()

    def metrics(self) -> dict:
        return {"sensorplan.coverage": self.coverage(),
                "sensorplan.steps": float(self._steps)}


@register("sensorplan", "coverage")
class CoveragePlanner(AlgorithmBase):
    """
    Boustrophedon coverage of a rectangular region: a lawnmower waypoint
    list the robot follows in order, tracking swept progress.

    Config: ``robot_id``, ``region`` (xmin, ymin, xmax, ymax),
    ``lane_width`` (default 4 m), ``speed``.
    """
    kind = "sensorplan"
    name = "coverage"

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.robot_id = self.cfg.get("robot_id",
                                     next(iter(world.robots), None))
        x0, y0, x1, y1 = self.cfg.get("region", (-10, -10, 10, 10))
        self.lane = float(self.cfg.get("lane_width", 4.0))
        self.speed = float(self.cfg.get("speed", 2.0))
        self.waypoints = self._lawnmower(x0, y0, x1, y1, self.lane)
        self._wp_idx = 0
        self._visited = 0

    @staticmethod
    def _lawnmower(x0, y0, x1, y1, lane) -> np.ndarray:
        ys = np.arange(y0, y1 + 1e-9, lane)
        pts = []
        for i, y in enumerate(ys):
            if i % 2 == 0:
                pts.append((x0, y))
                pts.append((x1, y))
            else:
                pts.append((x1, y))
                pts.append((x0, y))
        return np.array(pts) if pts else np.zeros((0, 2))

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        robot = world.robots.get(self.robot_id)
        if robot is None or self._wp_idx >= len(self.waypoints):
            return AlgorithmOutput(data={"progress": self.progress()})
        wp = self.waypoints[self._wp_idx]
        pos = robot.position[:2]
        d = wp - pos
        dist = float(np.linalg.norm(d))
        if dist < 0.5:
            self._wp_idx += 1
            self._visited += 1
            return self.step(world, observations)
        vel = np.zeros(3)
        vel[:2] = d / dist * self.speed
        return AlgorithmOutput(
            actions={self.robot_id: vel},
            data={"progress": self.progress()})

    def progress(self) -> float:
        return self._wp_idx / max(len(self.waypoints), 1)

    def metrics(self) -> dict:
        return {"sensorplan.coverage_progress": self.progress()}


@register("sensorplan", "coop_sensing")
class CooperativeSensingSwarm(AlgorithmBase):
    """
    Cooperative multi-robot sensing: nearest-centroid partition of the
    work region (a light Voronoi over the robots' current positions);
    each robot lawnmowers its own cell so coverage is complete and
    non-overlapping.  Re-partitions lazily every ``repartition_every``
    steps.
    """
    kind = "sensorplan"
    name = "coop_sensing"

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        x0, y0, x1, y1 = self.cfg.get("region", (-20, -20, 20, 20))
        self.region = (x0, y0, x1, y1)
        self.speed = float(self.cfg.get("speed", 2.0))
        self.repartition_every = int(self.cfg.get("repartition_every", 25))
        self._plans: dict[str, np.ndarray] = {}
        self._wp_idx: dict[str, int] = {}
        self._step_count = 0

    def _partition(self, world: "World") -> None:
        """Assign each robot a horizontal slab of the region (centroid
        nearest is overkill for 1-D splits; slabs scale with robot
        count and stay deterministic)."""
        ids = sorted(world.robots)
        x0, y0, x1, y1 = self.region
        n = max(len(ids), 1)
        for k, rid in enumerate(ids):
            ya = y0 + (y1 - y0) * k / n
            yb = y0 + (y1 - y0) * (k + 1) / n
            self._plans[rid] = CoveragePlanner._lawnmower(
                x0, ya, x1, yb, 4.0)
            self._wp_idx.setdefault(rid, 0)

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        self._step_count += 1
        if not self._plans or \
                self._step_count % self.repartition_every == 0:
            self._partition(world)

        actions: dict[str, np.ndarray] = {}
        done = 0
        for rid, wps in self._plans.items():
            idx = self._wp_idx.get(rid, 0)
            robot = world.robots.get(rid)
            if robot is None:
                continue
            if idx >= len(wps):
                done += 1
                continue
            wp = wps[idx]
            d = wp - robot.position[:2]
            dist = float(np.linalg.norm(d))
            if dist < 0.5:
                self._wp_idx[rid] = idx + 1
                continue
            vel = np.zeros(3)
            vel[:2] = d / dist * self.speed
            actions[rid] = vel
        return AlgorithmOutput(actions=actions,
                               data={"cells_done": done,
                                     "progress": self.progress()})

    def progress(self) -> float:
        if not self._plans:
            return 0.0
        return float(np.mean([
            self._wp_idx.get(rid, 0) / max(len(wps), 1)
            for rid, wps in self._plans.items()]))

    def metrics(self) -> dict:
        return {"sensorplan.coop_progress": self.progress()}
