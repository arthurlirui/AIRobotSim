"""
One live WebSocket simulation session: a :class:`~simlab.world.World` (or,
in twin mode, a :class:`~citylab.twin_world.TwinWorld`) built from a
scenario config dict, kept alive so the client can step it frame by frame.

The env/robot/comm/algorithm construction mirrors
:meth:`simlab.scenario.Scenario.run` but stops short of running the
episode, exposing the ``World`` for interactive stepping.

Twin mode (``config["twin"] = {"edges": {edge_id: {speed, free_flow}}}``):
the session wraps the world in a TwinWorld — active-tile scheduling,
TwinSync edge calibration from the injected real-world speeds, and a
CityKPI snapshot attached to every frame.
"""

from __future__ import annotations

from typing import Any

from simlab.world import World, WorldConfig
from simlab.scenario import Scenario


class SimSession:
    """A build-once, step-many simulation world."""

    def __init__(self, config: dict):
        self.config = config
        sc = Scenario("live", config)
        self.env = sc._build_env()
        self.comm = sc._build_comm(self.env)
        wc = config.get("world", {})
        self.traffic = self._build_traffic()

        twin_cfg = config.get("twin") or None
        self.is_twin = twin_cfg is not None and self.traffic is not None
        if self.is_twin:
            from citylab import TwinWorld
            self.world = TwinWorld(
                self.env,
                config=WorldConfig(
                    dt=wc.get("dt", 0.1),
                    seed=wc.get("seed", 0),
                    lidar_rays=wc.get("lidar_rays", 36),
                    lidar_range=wc.get("lidar_range", 5.0)),
                comm=self.comm, traffic=self.traffic)
            self._inject_twin_sync(twin_cfg)
        else:
            self.world = World(self.env, config=WorldConfig(
                dt=wc.get("dt", 0.1),
                seed=wc.get("seed", 0),
                lidar_rays=wc.get("lidar_rays", 36),
                lidar_range=wc.get("lidar_range", 5.0),
            ), comm=self.comm)
        for name, robot in sc._build_robots().items():
            self.world.add_robot(robot)
        for alg, cfg in sc._build_algorithms():
            self.world.add_algorithm(alg)
            alg.setup(self.world, cfg)
        self.step_index = 0

    # ------------------------------------------------------------------
    # Twin mode helpers
    # ------------------------------------------------------------------

    def _build_traffic(self):
        """Layer-0 traffic flow when the env is a city with roads."""
        from server.payloads import is_city
        from citylab import BuiltinFlowCoupler

        cfg = self.config.get("traffic") or {}
        if not cfg or not is_city(self.env):
            return None
        if not self.env.roads.n_nodes:
            return None
        coupler = BuiltinFlowCoupler(
            desired_speed=float(cfg.get("desired_speed", 8.0)))
        coupler.setup(self.env.roads,
                      n_agents=int(cfg.get("n", 12)),
                      seed=int(cfg.get("seed", 0)))
        return coupler

    def _inject_twin_sync(self, twin_cfg: dict) -> None:
        """Seed TwinSync with the client's real-world edge observations."""
        for edge_id, obs in (twin_cfg.get("edges") or {}).items():
            if isinstance(obs, dict):
                self.world.sync.update_traffic_state(
                    str(edge_id),
                    speed=float(obs.get("speed", 4.0)),
                    free_flow_speed=float(obs.get("free_flow", 8.0)))
            else:                       # shorthand: speed only
                self.world.sync.update_traffic_state(str(edge_id),
                                                     speed=float(obs))

    def step_traffic(self) -> list[dict]:
        """Advance the traffic flow one world tick; JSON-ready states.

        In twin mode the TwinWorld.step() call has already advanced the
        (tile-scheduled) flow, so this only snapshots.
        """
        if self.traffic is None:
            return []
        if not self.is_twin:
            self.traffic.step(self.world.cfg.dt)
        return self.traffic.snapshot()

    def kpi_payload(self) -> dict:
        """Latest CityKPI snapshot for the `kpi` frame field."""
        if not self.is_twin:
            return {}
        k = self.world.kpi_report()
        return {
            "latest": k["latest"],
            "steps": k["steps"],
        }

    def twin_sync_payload(self) -> dict:
        """Real-vs-twin deviation (sent on create in twin mode)."""
        if not self.is_twin:
            return {}
        return self.world.sync_diff()

    # ------------------------------------------------------------------

    def describe(self) -> dict[str, Any]:
        """Static world description sent to the client right after create."""
        return {
            "robots": [
                {
                    "id": rid,
                    "kind": type(robot).__name__,
                    "position": [float(x) for x in robot.position],
                }
                for rid, robot in self.world.robots.items()
            ],
            "algorithms": [repr(a) for a in self.world.algorithms],
            "dt": self.world.cfg.dt,
            "has_comm": self.comm is not None,
            "has_traffic": self.traffic is not None,
            "is_twin": self.is_twin,
        }
