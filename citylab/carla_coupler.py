"""
TrafficCoupler Layer 2: CARLA adapter (functional design §7.2).

Role split per the design: CARLA owns high-fidelity vehicle dynamics
and sensor simulation for the traffic participants; AIRobotSim keeps
the city foundation (citymap geometry, comm, robots, twin).  This
coupler spawns autopilot vehicles in a running CARLA world and mirrors
their poses into the platform's :class:`~citylab.traffic_coupler.
TrafficAgent` snapshot every step, exactly like the SUMO layer — the
twin cannot tell which fidelity level feeds it.

Coordinate bridge: the CARLA Python API reports metres in a
left-handed frame; the coupler maps to the platform's right-handed ENU
(``x``, ``-y``) and flips the heading sign to match.

``carla`` (the Python client package) and a running CARLA server are
optional dependencies — :meth:`CarlaCoupler.available` probes both and
:meth:`citylab.sumo_coupler.create_traffic_coupler`-style callers fall
back to the lower layers when they are absent.
"""

from __future__ import annotations

import shutil
import time
from typing import Optional

import numpy as np

from citylab.traffic_coupler import (
    TrafficAgent, TrafficCoupler, BuiltinFlowCoupler,
)


class CarlaCoupler(TrafficCoupler):
    """Live CARLA traffic backend (Layer 2)."""

    def __init__(self, host: str = "127.0.0.1", port: int = 2000,
                 map_name: Optional[str] = None,
                 sync: bool = False, timeout_s: float = 10.0,
                 tm_port: int = 8100):
        self.host, self.port = host, port
        self.map_name = map_name
        self.sync = sync
        self.timeout_s = timeout_s
        # TrafficManager RPC port: distinct from the default 8000 so
        # several clients (or a leftover session) can coexist
        self.tm_port = tm_port
        self._client = None
        self._world = None
        self._tm = None
        self._vehicles: list = []
        self.agents: list[TrafficAgent] = []
        self._settings_backup = None

    # ------------------------------------------------------------------

    @staticmethod
    def package_available() -> bool:
        try:
            import carla  # noqa: F401
            return True
        except ImportError:
            return False

    @classmethod
    def available(cls, host: str = "127.0.0.1", port: int = 2000,
                  timeout_s: float = 4.0) -> bool:
        """True when the client package AND a reachable server exist."""
        if not cls.package_available():
            return False
        try:
            import carla
            client = carla.Client(host, port)
            client.set_timeout(timeout_s)
            client.get_server_version()
            return True
        except Exception:
            return False

    # ------------------------------------------------------------------

    def setup(self, road_network=None, n_agents: int = 8,
              seed: int = 0) -> None:
        """
        Connect to the running CARLA server and spawn ``n_agents``
        TrafficManager autopilot vehicles on random road spawn points.

        ``road_network`` is accepted for interface parity and ignored —
        the network lives inside the CARLA map (the platform's own
        road graph is not pushed to the server in this layer).
        """
        import carla

        self._client = carla.Client(self.host, self.port)
        self._client.set_timeout(self.timeout_s)
        self._world = self._client.get_world()
        if self.map_name and self.map_name not in str(self._world.get_map().name):
            self._world = self._client.load_world(self.map_name)

        if self.sync:
            self._settings_backup = self._world.get_settings()
            self._world.apply_settings(
                type(self._settings_backup)(synchronous_mode=True,
                                            fixed_delta_seconds=0.05))

        # hold a client-side TrafficManager reference — set_autopilot
        # alone leaves the TM unpumped on some server builds
        self._tm = self._client.get_trafficmanager(self.tm_port)
        self._tm.set_synchronous_mode(self.sync)

        bp_lib = self._world.get_blueprint_library()
        vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                       if int(bp.get_attribute("number_of_wheels")) == 4]
        spawn_points = self._world.get_map().get_spawn_points()
        rng = np.random.default_rng(seed)
        order = rng.permutation(len(spawn_points))
        for i in range(min(n_agents, len(spawn_points))):
            bp = vehicle_bps[int(rng.integers(len(vehicle_bps)))]
            sp = spawn_points[order[i]]
            v = self._world.try_spawn_actor(bp, sp)
            if v is None:
                continue
            v.set_autopilot(True, self.tm_port)
            self._vehicles.append(v)
            self.agents.append(TrafficAgent(
                id=f"carla_{v.id}", route=[0], desired_speed=8.0))
        if not self._vehicles:
            raise RuntimeError("CARLA: no vehicle could be spawned")

    # ------------------------------------------------------------------

    def step(self, dt: float, active_tiles=None, tile_size: float = 100.0
             ) -> list[TrafficAgent]:
        """Advance the CARLA world one tick and mirror vehicle poses."""
        if self._world is None:
            return self.agents
        if self.sync:
            self._world.tick()
        else:
            self._world.wait_for_tick()
        live = {v.id: v for v in self._vehicles
                if v.is_alive}
        for a in self.agents:
            vid = int(a.id.replace("carla_", ""))
            v = live.get(vid)
            if v is None:
                continue
            tf = v.get_transform()
            # CARLA API metres, left-handed → platform ENU, right-handed
            a.pos = np.array([tf.location.x, -tf.location.y])
            # CARLA yaw is degrees CCW in the left-handed frame
            a.heading = -np.deg2rad(tf.rotation.yaw)
            a.speed = float(np.linalg.norm(
                np.array([v.get_velocity().x, v.get_velocity().y])))
        return self.agents

    # ------------------------------------------------------------------

    def close(self) -> None:
        """Destroy the spawned vehicles and restore world settings."""
        for v in self._vehicles:
            try:
                if v.is_alive:
                    v.destroy()
            except Exception:
                pass
        self._vehicles.clear()
        if self._settings_backup is not None and self._world is not None:
            try:
                self._world.apply_settings(self._settings_backup)
            except Exception:
                pass
        self._client = None
        self._world = None


def create_layered_coupler(prefer: str = "auto", **kwargs) -> TrafficCoupler:
    """
    Backend chain: CARLA (L2) → SUMO (L1) → built-in flow (L0).
    Picks the highest layer whose dependencies actually exist.
    """
    if prefer in ("auto", "carla") and \
            CarlaCoupler.available(host=kwargs.get("host", "127.0.0.1"),
                                   port=kwargs.get("port", 2000)):
        return CarlaCoupler(**{k: v for k, v in kwargs.items()
                               if k in ("host", "port", "map_name",
                                        "sync", "timeout_s")})
    from citylab.sumo_coupler import SumoCoupler
    if prefer in ("auto", "sumo") and SumoCoupler.available():
        return SumoCoupler()
    return BuiltinFlowCoupler(
        desired_speed=kwargs.get("desired_speed", 8.0))
