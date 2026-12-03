"""
TwinWorld: the city-scale digital-twin world (functional design §7.1).

Extends :class:`simlab.world.World` with the twin-specific mechanics:

* **tile scheduling** — the world is partitioned into ``tile_size`` tiles;
  a tile is *active* when it (or a neighbour) contains a robot or
  observer.  Traffic agents outside the active set are frozen, so a
  10⁴-agent city costs only what happens near the action — the
  complexity contract of the design (10⁴ traffic + 10² robots on one
  process).
* **clock modes** — ``faster`` (batched headless runs, default),
  ``realtime`` (steps pace themselves against the wall clock, the twin
  form) and ``step`` (external pacing, e.g. the console).
* **traffic + KPI hooks** — the world owns the traffic coupler and the
  :class:`~citylab.kpi.CityKPI` aggregator, so one :meth:`step` advances
  the whole twin and one :meth:`kpi_report` snapshots it.
"""

from __future__ import annotations

import time
from typing import Optional

import numpy as np

from simlab.world import World, WorldConfig
from citylab.traffic_coupler import TrafficCoupler, BuiltinFlowCoupler
from citylab.twin_sync import TwinSync
from citylab.kpi import CityKPI


class TwinWorld(World):
    """City-scale twin world with active-tile scheduling."""

    def __init__(self, citymap, *, config: Optional[WorldConfig] = None,
                 clock_mode: str = "faster", tile_size: float = 100.0,
                 comm=None, traffic: Optional[TrafficCoupler] = None):
        super().__init__(citymap, config=config or WorldConfig(), comm=comm)
        if clock_mode not in ("faster", "realtime", "step"):
            raise ValueError(f"unknown clock mode {clock_mode!r}")
        self.citymap = citymap
        self.clock_mode = clock_mode
        self.tile_size = float(tile_size)
        self.traffic = traffic
        self.sync = TwinSync()
        self.kpi = CityKPI()
        self._wall_last: Optional[float] = None

    # ------------------------------------------------------------------
    # Active-tile scheduling
    # ------------------------------------------------------------------

    def tile_of(self, pos) -> tuple[int, int]:
        p = np.asarray(pos, dtype=float)
        return (int(np.floor(p[0] / self.tile_size)),
                int(np.floor(p[1] / self.tile_size)))

    def active_tiles(self, margin: int = 1) -> set[tuple[int, int]]:
        """Tiles containing a robot plus their Moore neighbourhood."""
        active: set[tuple[int, int]] = set()
        for robot in self.robots.values():
            i, j = self.tile_of(robot.position)
            for di in range(-margin, margin + 1):
                for dj in range(-margin, margin + 1):
                    active.add((i + di, j + dj))
        return active

    def _agent_active(self, pos, active: set) -> bool:
        return self.tile_of(pos) in active

    # ------------------------------------------------------------------
    # Stepping
    # ------------------------------------------------------------------

    def step(self) -> list:
        """
        One twin tick: robots + algorithms (as in World), then the
        traffic flow — but only for agents inside the active tile set.
        In ``realtime`` mode the tick is paced against the wall clock.
        """
        t0 = time.perf_counter()
        outputs = super().step()

        if self.traffic is not None:
            # TwinSync traffic calibration: real-world per-edge speeds
            # scale the agents currently driving on that edge
            if self.sync.has_traffic_state():
                self._apply_traffic_calibration()
            active = self.active_tiles()
            self.traffic.step(self.cfg.dt, active_tiles=active,
                              tile_size=self.tile_size)

        self.kpi.update(self)
        self._pace(t0)
        return outputs

    def _apply_traffic_calibration(self) -> None:
        """Scale agent speeds by the real-vs-twin edge speed ratio.

        Idempotent per tick: the ratio multiplies the agent's **cruise**
        speed (its uncalibrated desired speed recorded at setup), never the
        already-calibrated value — otherwise the ratio compounds
        exponentially and the flow collapses to the clip floor.
        """
        net = self.citymap.roads
        for edge_id, state in self.sync.traffic_state.items():
            try:
                speed_ratio = float(state["speed_ratio"])
            except (KeyError, TypeError, ValueError):
                continue
            for a in getattr(self.traffic, "agents", []):
                e = net.nearest_edge(a.pos)
                if e is not None and f"{e.u}-{e.v}" == edge_id:
                    base = getattr(a, "cruise_speed", a.desired_speed)
                    a.desired_speed = float(
                        np.clip(base * speed_ratio, 0.5, 20.0))

    def _pace(self, t0: float) -> None:
        if self.clock_mode != "realtime":
            return
        now = time.perf_counter()
        budget = self.cfg.dt - (now - t0)
        if self._wall_last is None:
            self._wall_last = now
        if budget > 0:
            time.sleep(budget)

    # ------------------------------------------------------------------
    # Twin-level reporting
    # ------------------------------------------------------------------

    def traffic_snapshot(self) -> list[dict]:
        return self.traffic.snapshot() if self.traffic else []

    def kpi_report(self) -> dict:
        return self.kpi.report()

    def sync_diff(self) -> dict:
        """Real-vs-twin deviation on the calibrated edges."""
        if self.traffic is None:
            return self.sync.export_diff({})
        net = self.citymap.roads
        twin_speeds: dict[str, float] = {}
        for a in getattr(self.traffic, "agents", []):
            e = net.nearest_edge(a.pos)
            if e is None:
                continue
            key = f"{e.u}-{e.v}"
            twin_speeds.setdefault(key, []).append(a.speed)
        return self.sync.export_diff(
            {k: float(np.mean(v)) for k, v in twin_speeds.items()})
