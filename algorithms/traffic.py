"""
Traffic-planning algorithm family (functional design §4.1), registered
under ``kind="traffic"``.

The family deliberately decouples **planning** (these algorithms, which
emit routes / signal phases / corridor allocations / pass orders) from
**traffic-flow simulation** (:mod:`citylab.traffic_coupler`, which evolves
vehicle states) — the same planner can drive the built-in flow, a SUMO
coupling, or a benchmark harness.

* :class:`DijkstraRouter`      — vehicle routing on the road network.
* :class:`FixedCycleSignal`    — round-robin fixed-time signal baseline.
* :class:`AdaptiveSignal`      — queue-weighted adaptive signal control.
* :class:`CorridorAllocator`   — UAV low-altitude corridor allocation that
                                  respects no-fly zones.
* :class:`V2XCoordinator`      — intersection passing order under comm
                                  constraints.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Optional

import numpy as np

from algorithms.base import AlgorithmBase, AlgorithmOutput
from simlab.registry import register

if TYPE_CHECKING:
    from simlab.world import World


# ---------------------------------------------------------------------------
# Intersection model shared by the signal controllers and V2X
# ---------------------------------------------------------------------------

@dataclass
class IntersectionState:
    """
    One signalised intersection: one approach per road arm, each with the
    current queue length.  ``phase`` indexes the approach that currently
    has green.
    """
    id: str
    queues: list[float]          # vehicles waiting per approach
    phase: int = 0               # current green approach index
    elapsed: float = 0.0         # seconds the current phase has run
    green_time: float = 20.0     # base green duration [s]
    min_green: float = 8.0       # minimum green before a switch is allowed

    @classmethod
    def from_dict(cls, d: dict) -> "IntersectionState":
        return cls(id=str(d.get("id", "i0")),
                   queues=[float(q) for q in d.get("queues", [])],
                   phase=int(d.get("phase", 0)),
                   elapsed=float(d.get("elapsed", 0.0)),
                   green_time=float(d.get("green_time", 20.0)),
                   min_green=float(d.get("min_green", 8.0)))

    @property
    def n_approaches(self) -> int:
        return len(self.queues)


def _intersections_from(obs: dict) -> list[IntersectionState]:
    return [IntersectionState.from_dict(d)
            for d in obs.get("intersections", [])
            if isinstance(d, dict)]


def _opposing(phase: int, n: int) -> int:
    """Index of the opposing approach (green pair) for 4-arm junctions."""
    return (phase + n // 2) % n if n >= 2 else phase


# ---------------------------------------------------------------------------
# Routing
# ---------------------------------------------------------------------------

@register("traffic", "dijkstra_router")
class DijkstraRouter(AlgorithmBase):
    """
    Global vehicle routing on the road network.

    Observation contract:
        ``road_network``  — :class:`citymap.road_network.RoadNetwork`.
        ``vehicle_goals`` — {vehicle_id: destination ENU position}.

    Output: ``data["routes"] = {vehicle_id: [node ids]}``.
    """
    kind = "traffic"
    name = "dijkstra_router"

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        net = observations.get("road_network")
        goals = observations.get("vehicle_goals", {})
        if net is None or not goals:
            return AlgorithmOutput()
        routes: dict[str, list[int]] = {}
        lengths: dict[str, float] = {}
        for vid, dest in goals.items():
            pos = observations.get("vehicle_positions", {}).get(vid, dest)
            src = net.nearest_node(np.asarray(pos, dtype=float))
            dst = net.nearest_node(np.asarray(dest, dtype=float))
            path = net.shortest_path(src, dst)
            if path is not None:
                routes[vid] = path
                lengths[vid] = net.path_length(path)
        return AlgorithmOutput(data={"routes": routes, "route_lengths": lengths})

    def metrics(self) -> dict:
        return {}


# ---------------------------------------------------------------------------
# Signal control
# ---------------------------------------------------------------------------

class SignalControllerBase(AlgorithmBase):
    """Common contract for intersection signal controllers.

    Observation contract: ``intersections`` — list of intersection dicts
    (see :class:`IntersectionState`).

    Output: ``data["phase"] = {intersection_id: green approach index}``,
    ``data["switch"] = {intersection_id: bool}``.
    """
    kind = "traffic"

    def __init__(self):
        self._switches = 0

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)

    def _decide(self, inter: IntersectionState) -> int:
        raise NotImplementedError

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        phases: dict[str, int] = {}
        switch: dict[str, bool] = {}
        for inter in _intersections_from(observations):
            new_phase = self._decide(inter)
            phases[inter.id] = new_phase
            sw = new_phase != inter.phase
            switch[inter.id] = sw
            if sw:
                self._switches += 1
        return AlgorithmOutput(data={"phase": phases, "switch": switch})

    def metrics(self) -> dict:
        return {"signal.switches": float(self._switches)}


@register("traffic", "fixed_signal")
class FixedCycleSignal(SignalControllerBase):
    """
    Round-robin fixed-time control: every approach gets the same green
    window (``green_time`` per phase), regardless of demand — the classic
    baseline adaptive controllers are measured against.
    """
    name = "fixed_signal"

    def _decide(self, inter: IntersectionState) -> int:
        if inter.elapsed >= inter.green_time:
            return (inter.phase + 1) % max(inter.n_approaches, 1)
        return inter.phase


@register("traffic", "adaptive_signal")
class AdaptiveSignal(SignalControllerBase):
    """
    Queue-weighted adaptive control: serve the longest total queue among
    green-compatible approach pairs (opposing arms move together on a
    4-arm junction), honouring a minimum green time to avoid starving
    the current phase.
    """
    name = "adaptive_signal"

    def _decide(self, inter: IntersectionState) -> int:
        n = max(inter.n_approaches, 1)
        if not inter.queues:
            # 尚无任何排队数据（如刚建好的路口）：保持当前相位，
            # 否则下面的 inter.queues[p] 直接 IndexError
            return inter.phase
        if inter.elapsed < inter.min_green:
            return inter.phase
        # total demand per candidate phase (approach + opposing arm)
        demand = []
        for p in range(n):
            q = inter.queues[p] + inter.queues[_opposing(p, n)]
            demand.append(q)
        best = int(np.argmax(demand))
        # keep the current phase when it is already the demand winner
        return best


# ---------------------------------------------------------------------------
# UAV low-altitude corridor allocation
# ---------------------------------------------------------------------------

@register("traffic", "corridor_allocator")
class CorridorAllocator(AlgorithmBase):
    """
    Allocate low-altitude flight corridors for UAVs, respecting no-fly
    zones: a straight corridor is issued at the requested altitude; any
    leg crossing a no-fly zone below its ceiling is lifted above it
    (simple, conservative, corridor-free airspace).

    Observation contract:
        ``uav_flights`` — [{id, start (3,), end (3,)}].
        ``zones``       — :class:`citymap.semantics.ZoneSet`.

    Output: ``actions[uav_id] = {"corridor": [[x,y,z], ...], "alt": h}``.
    """
    kind = "traffic"
    name = "corridor_allocator"

    #: altitude margin when flying over a no-fly zone ceiling [m]
    OVERFLY_MARGIN = 10.0

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        flights = observations.get("uav_flights", [])
        zones = observations.get("zones")
        actions: dict[str, dict] = {}
        n_nofly = 0
        for f in flights:
            start = np.asarray(f["start"], dtype=float)
            end = np.asarray(f["end"], dtype=float)
            alt = float(np.mean([start[2], end[2]]))
            corridor = [start.tolist(), end.tolist()]
            if zones is not None:
                # sample the leg; lift above any no-fly ceiling it crosses
                ts = np.linspace(0.0, 1.0, 24)
                points = start[None, :] + ts[:, None] * (end - start)[None, :]
                max_ceiling = -np.inf
                for p in points:
                    for z in zones.zones_at(p):
                        if z.kind == "nofly" and z.max_alt >= p[2]:
                            max_ceiling = max(max_ceiling, z.max_alt)
                            n_nofly += 1
                if np.isfinite(max_ceiling):
                    alt = max(alt, max_ceiling + self.OVERFLY_MARGIN)
                    corridor = [[start[0], start[1], alt],
                                [end[0], end[1], alt]]
            actions[str(f.get("id"))] = {"corridor": corridor, "alt": alt}
        return AlgorithmOutput(actions=actions,
                               data={"nofly_conflicts": n_nofly})

    def metrics(self) -> dict:
        return {}


# ---------------------------------------------------------------------------
# V2X intersection coordination
# ---------------------------------------------------------------------------

@register("traffic", "v2x_coordinator")
class V2XCoordinator(AlgorithmBase):
    """
    Intersection passing order under communication constraints: vehicles
    with an up V2X link to the coordinator are ordered by distance to the
    junction (closest first); vehicles whose link is down are demoted to
    the back of the queue with a conservative extra gap — the behaviour
    gap the twin is meant to expose.

    Observation contract:
        ``vehicles``       — [{id, pos (2,), speed, intersection}].
        ``comm_snapshot``  — latest :class:`~comm.network.network_simulator.
                             CommSnapshot` (or None).

    Output: ``actions[vehicle_id] = {"pass_order": int, "v2x": bool}``.
    """
    kind = "traffic"
    name = "v2x_coordinator"

    #: seconds of extra hold per offline vehicle ahead of you
    OFFLINE_PENALTY = 2.0

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        vehicles = observations.get("vehicles", [])
        if not vehicles:
            return AlgorithmOutput()
        snap = observations.get("comm_snapshot")
        up = set()
        if snap is not None:
            for link in getattr(snap, "links", []):
                if link.up:
                    up.add(link.tx_id)
                    up.add(link.rx_id)

        # order: online vehicles by distance to the junction, offline last
        junction = np.asarray(
            vehicles[0].get("intersection", [0.0, 0.0]), dtype=float) \
            if vehicles else np.zeros(2)
        online = sorted(
            [v for v in vehicles if str(v.get("id")) in up],
            key=lambda v: float(np.linalg.norm(
                np.asarray(v["pos"], dtype=float)[:2] - junction)))
        offline = [v for v in vehicles if str(v.get("id")) not in up]
        actions: dict[str, dict] = {}
        for order, v in enumerate(online + offline):
            vid = str(v.get("id"))
            actions[vid] = {
                "pass_order": order,
                "v2x": vid in up,
                "hold_s": 0.0 if vid in up
                else self.OFFLINE_PENALTY * (order + 1),
            }
        return AlgorithmOutput(
            actions=actions,
            data={"n_online": len(online), "n_offline": len(offline)})

    def metrics(self) -> dict:
        return {}
