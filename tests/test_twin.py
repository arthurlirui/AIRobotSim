"""
Tests for Phase 3: the digital-twin layer (TwinWorld / TwinSync /
CityKPI), the sensor-planning family and the vision family.

Run:  python -m tests.test_twin
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from citylab import (  # noqa: E402
    TwinWorld, TwinSync, CityKPI, BuiltinFlowCoupler,
)
from robots import BicycleVehicle, UAV  # noqa: E402
from simlab.world import WorldConfig  # noqa: E402
from simlab.registry import registry  # noqa: E402
from core.gaussian_splat_env import GaussianSplatEnv  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _twin(n_traffic: int = 30, clock: str = "faster") -> TwinWorld:
    cm = CityMap.from_osm(MINI_CITY)
    traffic = BuiltinFlowCoupler(desired_speed=8.0)
    traffic.setup(cm.roads, n_agents=n_traffic, seed=0)
    tw = TwinWorld(cm, config=WorldConfig(dt=0.1, seed=0,
                                          lidar_rays=16, lidar_range=10.0),
                   clock_mode=clock, traffic=traffic)
    v = BicycleVehicle(name="ego", base_position=np.array([-200.0, 0.0, 0.0]))
    tw.add_robot(v)
    stack = registry.create("driving", "astar_frenet")
    tw.add_algorithm(stack)
    stack.setup(tw, {"robot_id": "ego", "origin": [-200.0, 0.0, 0.0],
                     "destination": [200.0, 150.0, 0.0], "cruise_speed": 9.0})
    return tw


def test_twin_world_tiles_and_kpi():
    tw = _twin()
    # active tiles surround the ego vehicle only
    tiles = tw.active_tiles(margin=1)
    assert all(-4 <= i <= -1 for i, _ in tiles), tiles
    assert all(-2 <= j <= 2 for _, j in tiles), tiles

    for _ in range(30):
        tw.step()

    rep = tw.kpi_report()
    k = rep["latest"]
    assert k["traffic"]["n_vehicles"] == 30
    assert k["traffic"]["mean_speed"] > 0.5          # flow is alive
    assert 0.0 <= k["mission"]["mean_progress"] <= 1.0
    assert k["mission"]["mean_progress"] > 0.0        # ego is driving
    assert k["energy"]["kwh"] > 0.0
    assert 0 < k["energy"]["kwh"] < 1.0               # physical scale (30s)
    assert len(rep["series"]["traffic.mean_speed"]) == 30

    # reproducibility: same seeds → identical KPI trajectory
    tw2 = _twin()
    for _ in range(30):
        tw2.step()
    assert np.allclose(tw2.kpi_report()["latest"]["traffic"]["mean_speed"],
                       k["traffic"]["mean_speed"])
    print("  [1] TwinWorld: tiles / KPI groups / reproducibility OK")


def test_twin_sync_calibration():
    tw = _twin(n_traffic=30)
    # inject a congested real-world edge (half the free-flow speed)
    tw.sync.update_traffic_state("1003-1004", speed=4.0,
                                 free_flow_speed=8.0)
    assert tw.sync.has_traffic_state()

    before = [a.desired_speed for a in tw.traffic.agents]
    tw.step()       # applies the calibration to agents on that edge
    changed = sum(1 for a, b in zip(tw.traffic.agents, before)
                  if abs(a.desired_speed - b) > 1e-9)
    assert changed > 0, "no agent was calibrated by the real-world edge"

    diff = tw.sync_diff()
    assert "1003-1004" in diff["edges"]
    assert diff["n_calibrated"] == 1
    # environment + demand channels round-trip
    tw.sync.inject_environment({"rain_attenuation_db_per_km": 7.0})
    tw.sync.calibrate_demand({"home-work": 400})
    assert tw.sync.environment["rain_attenuation_db_per_km"] == 7.0
    assert tw.sync.demand["home-work"] == 400.0
    # mqtt attach degrades gracefully without paho / broker
    assert tw.sync.attach_mqtt("mqtt://127.0.0.1:1883",
                               {"traffic": "city/traffic"}) is False
    print(f"  [2] TwinSync: edge calibration ({changed} agents), diff, "
          "env/demand, mqtt fallback OK")


def test_active_tile_freezing():
    """Traffic outside the active tiles is frozen — the scheduling win."""
    cm = CityMap.from_osm(MINI_CITY)
    traffic = BuiltinFlowCoupler(desired_speed=8.0)
    traffic.setup(cm.roads, n_agents=40, seed=0)
    tw = TwinWorld(cm, config=WorldConfig(dt=0.1, seed=0,
                                          lidar_rays=8, lidar_range=5.0),
                   traffic=traffic)
    v = BicycleVehicle(name="ego", base_position=np.array([-200.0, 0.0, 0.0]))
    tw.add_robot(v)
    # no algorithms: the ego stays put, active set stays in the west
    pos_before = {a.id: a.pos.copy() for a in traffic.agents}
    for _ in range(20):
        tw.step()
    tiles = tw.active_tiles()
    frozen = moved = 0
    for a in traffic.agents:
        in_active = tw.tile_of(a.pos) in tiles
        d = np.linalg.norm(a.pos - pos_before[a.id])
        if in_active:
            moved += 1 if d > 0.1 else 0
        else:
            frozen += 1 if d < 1e-9 else 0
    assert frozen > 10, "far agents must be frozen by tile scheduling"
    assert moved > 0, "active agents must keep moving"
    print(f"  [2b] tile scheduling: {frozen} far agents frozen, "
          f"{moved} near agents moving")


def test_nbv_exploration():
    """NBV beats standing still: coverage grows over the episode."""
    env = GaussianSplatEnv.create_flat_ground(size=40.0, resolution=8)
    world = registry.create if False else None
    from simlab.world import World
    w = World(env, config=WorldConfig(dt=0.2, seed=0,
                                      lidar_rays=24, lidar_range=12.0))
    uav = UAV(name="u0", base_position=np.array([-10.0, -10.0, 5.0]))
    w.add_robot(uav)
    nbv = registry.create("sensorplan", "nbv")
    w.add_algorithm(nbv)
    nbv.setup(w, {"robot_id": "u0", "region_size": 40.0,
                  "region_origin": [-20.0, -20.0], "grid_res": 2.0})

    coverage = []
    for _ in range(120):
        w.step()
        coverage.append(nbv.coverage())
    assert coverage[-1] > coverage[10] + 0.15, \
        f"NBV must grow coverage: {coverage[10]:.2f} → {coverage[-1]:.2f}"
    assert coverage[-1] > 0.5
    # the robot actually moved away from its start
    assert np.linalg.norm(uav.position[:2] - [-10, -10]) > 3.0
    print(f"  [3] NBV: coverage {coverage[10]:.2f} → {coverage[-1]:.2f}")


def test_coverage_and_coop():
    env = GaussianSplatEnv.create_flat_ground(size=50.0, resolution=8)
    from simlab.world import World
    w = World(env, config=WorldConfig(dt=0.2, seed=0,
                                      lidar_rays=8, lidar_range=5.0))
    for k in range(3):
        w.add_robot(UAV(name=f"u{k}",
                        base_position=np.array([-10.0 + 10 * k, -10.0, 5.0])))
    cov = registry.create("sensorplan", "coverage")
    w.add_algorithm(cov)
    cov.setup(w, {"robot_id": "u0", "region": (-10, -10, 10, 10),
                  "lane_width": 4.0, "speed": 3.0})
    for _ in range(400):
        w.step()
        if cov.progress() >= 1.0:
            break
    assert cov.progress() >= 1.0, \
        f"single-robot coverage incomplete: {cov.progress():.2f}"

    # cooperative: three robots partition the same region in slabs
    w2 = World(env, config=WorldConfig(dt=0.2, seed=0,
                                       lidar_rays=8, lidar_range=5.0))
    for k in range(3):
        w2.add_robot(UAV(name=f"u{k}",
                         base_position=np.array([-10.0 + 10 * k, -10.0, 5.0])))
    coop = registry.create("sensorplan", "coop_sensing")
    w2.add_algorithm(coop)
    coop.setup(w2, {"region": (-15, -15, 15, 15), "speed": 3.0})
    for _ in range(600):
        w2.step()
        if coop.progress() >= 0.99:
            break
    assert coop.progress() > 0.9, f"coop coverage: {coop.progress():.2f}"
    print(f"  [4] coverage complete ({cov.progress():.0%}); "
          f"cooperative {coop.progress():.0%} with 3 robots")


def test_vision_detector_and_vo():
    # a wall ~57 m east of the robot must be detected as one component
    cm = CityMap.from_osm(MINI_CITY)
    from simlab.world import World
    w = World(cm, config=WorldConfig(dt=0.1, seed=0,
                                     lidar_rays=24, lidar_range=60.0))
    v = BicycleVehicle(name="ego", base_position=np.array([-195.0, -100.0, 0.0]))
    w.add_robot(v)
    det = registry.create("vision", "projection_detector")
    vo = registry.create("vision", "vo")
    w.add_algorithm(det)
    w.add_algorithm(vo)
    det.setup(w, {"robot_id": "ego"})
    vo.setup(w, {"robot_id": "ego"})

    for k in range(40):
        w.step()
        # drive east slowly so the scan overlap stays high for ICP
        v.step(0.1, speed=1.0, steer_deg=0.0, env=cm)

    outs = w.last_outputs
    dets = [o.data["detections"] for o in outs
            if "detections" in o.data][-1]
    assert len(dets) >= 1, "expected at least one detection against the wall"
    wall = min(dets, key=lambda d: d["median_depth"])
    # 57 m at start minus 4 m of driving, monocular depth noise aside
    assert 45.0 < wall["median_depth"] < 60.0, \
        f"wall depth {wall['median_depth']:.1f} m (expect ~53 m)"
    # world position back-projects onto the wall plane (x ≈ -138)
    assert -145.0 < wall["world_pos"][0] < -130.0, wall["world_pos"]

    # VO: 40 × 0.1 s at 1.0 m/s ≈ 4 m travelled; drift must stay well
    # below the travelled distance (scan matching is working)
    m = vo.metrics()
    assert m["vision.vo_drift_max"] < 4.0, m
    print(f"  [5] vision: wall detected at {wall['median_depth']:.1f} m; "
          f"VO max drift {m['vision.vo_drift_max']:.2f} m over 4 m")


def run():
    test_twin_world_tiles_and_kpi()
    test_twin_sync_calibration()
    test_active_tile_freezing()
    test_nbv_exploration()
    test_coverage_and_coop()
    test_vision_detector_and_vo()
    print("[OK] twin: TwinWorld / TwinSync / KPI / sensorplan / vision")


if __name__ == "__main__":
    run()
