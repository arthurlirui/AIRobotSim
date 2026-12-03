"""
Layer-0 traffic flow: lightweight street agents following road-network
routes with a simplified Krauss-style car-following rule.

Design contract (functional design §7.2): traffic is the **largest**
dynamic population in a city twin (10³–10⁴ agents), so it never goes
through robot dynamics — each agent is a point mass sliding along its
route polyline with a desired speed, decelerating behind leaders and at
segment ends.  The :class:`TrafficCoupler` abstract base is the seam
where the SUMO (Layer 1) and CARLA (Layer 2) adapters will plug in with
the same interface.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from citymap.road_network import RoadNetwork


@dataclass
class TrafficAgent:
    """One traffic participant (car / van), a point on a route."""
    id: str
    route: list[int]                      # road-network node ids
    seg: int = 0                          # current segment index
    s: float = 0.0                        # metres along the segment
    speed: float = 5.0
    desired_speed: float = 8.0
    # uncalibrated cruise speed — the base TwinSync ratios multiply, so
    # calibration stays idempotent instead of compounding per tick
    cruise_speed: float = 8.0
    length: float = 4.5
    pos: np.ndarray = field(default_factory=lambda: np.zeros(2))
    heading: float = 0.0

    def segment(self, net: RoadNetwork):
        """(a, b, |ab|) of the current segment, or None when finished."""
        if self.seg >= len(self.route) - 1:
            return None
        a = net.node_pos[self.route[self.seg]]
        b = net.node_pos[self.route[self.seg + 1]]
        return a, b, float(np.linalg.norm(b - a))


class TrafficCoupler(ABC):
    """Common interface for the layered traffic backends."""

    @abstractmethod
    def setup(self, road_network: RoadNetwork, n_agents: int,
              seed: int = 0) -> None: ...

    @abstractmethod
    def step(self, dt: float, active_tiles: Optional[set] = None,
             tile_size: float = 100.0) -> list[TrafficAgent]: ...


class BuiltinFlowCoupler(TrafficCoupler):
    """
    Zero-dependency microscopic flow.

    Agents are spawned on random source→destination routes (Dijkstra over
    the road network); at route end they respawn on a fresh route — a
    steady-state flow with no OD modelling (that arrives with SUMO).
    Following rule: accelerate toward the desired speed, brake when a
    leader is inside the comfortable gap, hard-stop at the minimum gap.
    """

    #: comfort deceleration [m/s²] and braking gap factors
    A_MAX = 2.0
    B_COMF = 1.5
    GAP_MIN = 2.0          # metres bumper-to-bumper
    GAP_TIME = 0.8         # seconds headway at speed

    def __init__(self, desired_speed: float = 8.0):
        self.desired_speed = desired_speed
        self.net: Optional[RoadNetwork] = None
        self.agents: list[TrafficAgent] = []
        self._rng = np.random.default_rng(0)

    # ------------------------------------------------------------------

    def setup(self, road_network: RoadNetwork, n_agents: int,
              seed: int = 0) -> None:
        self.net = road_network
        self._rng = np.random.default_rng(seed)
        self.agents = []
        nodes = sorted(road_network.node_pos)
        for i in range(n_agents):
            route = self._random_route(nodes)
            if route is None:
                continue
            a = TrafficAgent(
                id=f"car{i}", route=route,
                desired_speed=self.desired_speed
                * float(self._rng.uniform(0.7, 1.1)))
            a.cruise_speed = a.desired_speed
            # spread agents along the route so the flow starts mid-motion
            total = road_network.path_length(route)
            target = float(self._rng.uniform(0.0, 0.9)) * total
            self._place_agent(a, target)
            self._sync_pos(a)               # pos must be valid pre-step
            a.speed = a.desired_speed
            self.agents.append(a)

    def _random_route(self, nodes: list[int]) -> Optional[list[int]]:
        """Source→destination shortest path between two random nodes."""
        for _ in range(8):                       # a few tries for a pair
            src = nodes[int(self._rng.integers(len(nodes)))]
            dst = nodes[int(self._rng.integers(len(nodes)))]
            if src == dst:
                continue
            route = self.net.shortest_path(src, dst)
            if route and len(route) >= 2:
                return route
        return None

    def _place_agent(self, a: TrafficAgent, dist: float) -> None:
        """Move agent ``dist`` metres along its route."""
        remaining = dist
        while True:
            seg = a.segment(self.net)
            if seg is None:
                return
            _, _, L = seg
            if remaining <= L:
                a.s = remaining
                return
            remaining -= L
            a.seg += 1

    def _sync_pos(self, a: TrafficAgent) -> None:
        """Project (seg, s) onto the network so ``a.pos`` is valid before
        the first step (tile scheduling reads it immediately)."""
        seg = a.segment(self.net)
        if seg is None:
            return
        p, q, L = seg
        u = np.clip(a.s / max(L, 1e-9), 0.0, 1.0)
        a.pos = p + (q - p) * u
        a.heading = float(np.arctan2(q[1] - p[1], q[0] - p[0]))

    # ------------------------------------------------------------------

    def step(self, dt: float, active_tiles: Optional[set] = None,
             tile_size: float = 100.0) -> list[TrafficAgent]:
        """
        Advance every agent one tick; respawn finished routes.

        ``active_tiles`` (tile indices keyed by
        ``(floor(x/tile_size), floor(y/tile_size))``) freezes agents
        outside the active set — TwinWorld's scheduling hook.  Frozen
        agents keep their state but cost no integration, so a large
        city stays cheap while the action region stays live.
        """
        if self.net is None:
            return self.agents
        for a in self.agents:
            if active_tiles is not None and \
                    (int(np.floor(a.pos[0] / tile_size)),
                     int(np.floor(a.pos[1] / tile_size))) not in active_tiles:
                continue        # outside the active twin region: freeze
            # desired acceleration toward cruise speed
            dv = a.desired_speed - a.speed
            acc = np.clip(dv / max(dt, 1e-6), -self.B_COMF, self.A_MAX)

            # leader constraint: nearest agent ahead on the same segment
            lead = self._leader(a)
            if lead is not None:
                gap, v_lead = lead
                safe_gap = self.GAP_MIN + self.GAP_TIME * a.speed
                if gap < safe_gap:
                    # brake proportionally to the gap deficit
                    acc = min(acc, -self.B_COMF
                              * (safe_gap - gap) / max(safe_gap, 1e-6))
                a.speed = max(0.0, a.speed + acc * dt)
                # Krauss discrete safe speed — a hard cap that makes
                # rear-end collision impossible regardless of the
                # comfort-braking curve above
                v_safe = v_lead + (gap - self.GAP_MIN) / max(dt, 1e-6)
                a.speed = min(a.speed, max(0.0, v_safe))
            else:
                a.speed = max(0.0, a.speed + acc * dt)
            a.s += a.speed * dt

            seg = a.segment(self.net)
            if seg is None or seg[2] < 1e-6:
                self._respawn(a)
                continue
            # advance across (short) segments within one tick
            while a.s >= (seg := a.segment(self.net))[2]:
                a.s -= seg[2]
                a.seg += 1
                if a.segment(self.net) is None:
                    self._respawn(a)
                    break

            seg = a.segment(self.net)
            if seg is not None:
                p, q, L = seg
                u = np.clip(a.s / L, 0.0, 1.0)
                a.pos = p + (q - p) * u
                a.heading = float(np.arctan2(q[1] - p[1], q[0] - p[0]))
        return self.agents

    def _leader(self, a: TrafficAgent):
        """(gap, leader_speed) to the closest agent ahead on the same
        segment, or None when the road ahead is clear.

        The segment is identified by its node pair, not the route-local
        index: agents on different routes (or opposite directions of the
        same street) must never see each other as leaders.
        """
        best = None
        my_seg = self._seg_key(a)
        for other in self.agents:
            if other is a or self._seg_key(other) != my_seg:
                continue
            if other.s <= a.s:
                continue
            gap = other.s - a.s - other.length
            if best is None or gap < best[0]:
                best = (gap, other.speed)
        return best

    @staticmethod
    def _seg_key(a: TrafficAgent) -> Optional[tuple[int, int]]:
        """(u, v) node ids of the agent's current segment (directed)."""
        if a.seg >= len(a.route) - 1:
            return None
        return (a.route[a.seg], a.route[a.seg + 1])

    def _respawn(self, a: TrafficAgent) -> None:
        nodes = sorted(self.net.node_pos)
        route = self._random_route(nodes)
        if route is None:
            return
        a.route = route
        a.seg = 0
        a.s = 0.0
        a.speed = 0.0
        self._sync_pos(a)     # pos/heading must be valid pre-next-step

    # ------------------------------------------------------------------

    def snapshot(self) -> list[dict]:
        """JSON-ready agent states for the `traffic` frame type."""
        return [{
            "id": a.id,
            "pos": [float(a.pos[0]), float(a.pos[1])],
            "heading": float(a.heading),
            "speed": float(a.speed),
        } for a in self.agents]
