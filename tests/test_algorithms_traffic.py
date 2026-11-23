"""
Tests for the traffic-planning algorithm family (kind="traffic").

Run:  python -m tests.test_algorithms_traffic
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from algorithms.traffic import (  # noqa: E402
    IntersectionState, DijkstraRouter, FixedCycleSignal, AdaptiveSignal,
    CorridorAllocator, V2XCoordinator,
)
from citymap import CityMap  # noqa: E402
from citymap.semantics import Zone, ZoneSet  # noqa: E402
from simlab.registry import registry  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _city() -> CityMap:
    return CityMap.from_osm(MINI_CITY)


def test_registry_and_routing():
    kinds = [n for _, n in registry.list("traffic")]
    for name in ("dijkstra_router", "fixed_signal", "adaptive_signal",
                 "corridor_allocator", "v2x_coordinator"):
        assert name in kinds, f"{name} not registered"

    cm = _city()
    router = DijkstraRouter()
    obs = {
        "road_network": cm.roads,
        "vehicle_positions": {"car0": [-200.0, -150.0, 0.0]},
        "vehicle_goals": {"car0": [200.0, 150.0, 0.0]},
    }
    out = router.step(None, obs)
    route = out.data["routes"]["car0"]
    assert len(route) >= 5
    assert 650 < out.data["route_lengths"]["car0"] < 750
    print("  [1] registry + DijkstraRouter: cross-city route OK")


def test_signal_controllers():
    fixed = FixedCycleSignal()
    adaptive = AdaptiveSignal()

    # fixed: rounds the clock after green_time
    inter = IntersectionState(id="i0", queues=[1, 1, 1, 1], phase=0,
                              elapsed=20.0)
    out = fixed.step(None, {"intersections": [inter.__dict__]})
    assert out.data["phase"]["i0"] == 1 and out.data["switch"]["i0"]
    inter2 = IntersectionState(id="i0", queues=[1, 1, 1, 1], phase=0,
                               elapsed=5.0)
    out = fixed.step(None, {"intersections": [inter2.__dict__]})
    assert out.data["phase"]["i0"] == 0 and not out.data["switch"]["i0"]

    # adaptive: before min_green elapses it keeps the current phase …
    inter3 = IntersectionState(id="i1", queues=[0, 9, 0, 9], phase=0,
                               elapsed=3.0, min_green=8.0)
    out = adaptive.step(None, {"intersections": [inter3.__dict__]})
    assert out.data["phase"]["i1"] == 0
    # … afterwards it serves the heaviest (opposing) pair
    inter3.elapsed = 20.0
    out = adaptive.step(None, {"intersections": [inter3.__dict__]})
    assert out.data["phase"]["i1"] == 1
    print("  [2] FixedCycleSignal / AdaptiveSignal phase decisions OK")


def _simulate_intersection(controller, demand, horizon_s=600.0, dt=1.0,
                           green_time=20.0, seed=0):
    """
    Toy signalised junction: 4 approaches, Poisson arrivals per ``demand``
    (veh/s), one vehicle discharged per second of green.  Returns
    (mean delay [s], served vehicles).
    """
    rng = np.random.default_rng(seed)
    queues = np.zeros(4)
    waited = {i: [] for i in range(4)}        # arrival-indexed wait times
    phase, elapsed = 0, 0.0
    total_delay, served = 0.0, 0
    t = 0.0
    while t < horizon_s:
        # arrivals
        for i in range(4):
            n = rng.poisson(demand[i] * dt)
            for k in range(n):
                queues[i] += 1
                waited[i].append(t)
        # signal decision
        inter = IntersectionState(id="i0", queues=queues.tolist(),
                                  phase=phase, elapsed=elapsed,
                                  green_time=green_time)
        out = controller.step(None, {"intersections": [inter.__dict__]})
        new_phase = out.data["phase"].get("i0", phase)
        if new_phase != phase:
            phase, elapsed = new_phase, 0.0
        else:
            elapsed += dt
        # discharge the green approach (+ opposing pair)
        for p in (phase, (phase + 2) % 4):
            if queues[p] > 0:
                queues[p] -= 1
                served += 1
                arrive_t = waited[p].pop(0)
                total_delay += t - arrive_t
        t += dt
    return total_delay / max(served, 1), served


def test_adaptive_beats_fixed():
    # asymmetric demand: the north-south arms carry 4× the east-west load
    demand = [0.30, 0.06, 0.30, 0.06]
    fixed_delay, n_f = _simulate_intersection(
        FixedCycleSignal(), demand, seed=0)
    # adaptive needs a shorter effective cycle to react to queues
    adaptive_delay, n_a = _simulate_intersection(
        AdaptiveSignal(), demand, green_time=10.0, seed=0)
    assert adaptive_delay < fixed_delay * 0.8, \
        (f"adaptive {adaptive_delay:.1f}s should clearly beat "
         f"fixed {fixed_delay:.1f}s")
    assert n_a >= n_f * 0.95, "adaptive must not starve throughput"
    print(f"  [3] mean delay: fixed {fixed_delay:.1f}s vs adaptive "
          f"{adaptive_delay:.1f}s  ({1 - adaptive_delay / fixed_delay:.0%} "
          "better under asymmetric demand)")


def test_corridor_allocator():
    zs = ZoneSet()
    zs.add_rectangle("nofly", -50, -50, 50, 50, min_alt=0, max_alt=80)
    alloc = CorridorAllocator()
    obs = {
        "uav_flights": [
            {"id": "u0", "start": [-100, 0, 30], "end": [100, 0, 30]},
            {"id": "u1", "start": [-100, 100, 30], "end": [100, 100, 30]},
        ],
        "zones": zs,
    }
    out = alloc.step(None, obs)
    # u0 crosses the zone at 30 m → lifted above the 80 m ceiling
    assert out.actions["u0"]["alt"] > 80.0
    assert out.actions["u0"]["corridor"][0][2] > 80.0
    # u1 flies outside the zone → untouched
    assert abs(out.actions["u1"]["alt"] - 30.0) < 1e-9
    assert out.data["nofly_conflicts"] > 0
    print("  [4] CorridorAllocator: no-fly overfly lift OK")


class _Link:
    def __init__(self, tx, rx, up):
        self.tx_id, self.rx_id, self.up = tx, rx, up


class _Snap:
    def __init__(self, links):
        self.links = links


def test_v2x_coordinator():
    coord = V2XCoordinator()
    obs = {
        "vehicles": [
            {"id": "v0", "pos": [30.0, 0.0], "speed": 8.0},
            {"id": "v1", "pos": [5.0, 0.0], "speed": 8.0},
            {"id": "v2", "pos": [15.0, 0.0], "speed": 8.0},
        ],
        "comm_snapshot": _Snap([_Link("v1", "bs", True),
                                _Link("v2", "bs", True)]),
    }
    out = coord.step(None, obs)
    # online vehicles ordered by distance: v1 (5m) then v2 (15m)
    assert out.actions["v1"]["pass_order"] == 0
    assert out.actions["v2"]["pass_order"] == 1
    # offline v0 demoted behind both, with a hold penalty
    assert out.actions["v0"]["pass_order"] == 2
    assert out.actions["v0"]["v2x"] is False
    assert out.actions["v0"]["hold_s"] > 0.0
    assert out.data["n_online"] == 2 and out.data["n_offline"] == 1
    print("  [5] V2XCoordinator: distance order + offline demotion OK")


def run():
    test_registry_and_routing()
    test_signal_controllers()
    test_adaptive_beats_fixed()
    test_corridor_allocator()
    test_v2x_coordinator()
    print("[OK] traffic algorithms: routing / signals / corridor / v2x")


if __name__ == "__main__":
    run()
