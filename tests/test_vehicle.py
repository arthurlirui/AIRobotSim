"""
Tests for the autonomous-driving vehicle (kinematic bicycle model) and the
driving-stack reference implementations (lane keeping / pure pursuit).

Run:  python -m tests.test_vehicle
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from robots import BicycleVehicle  # noqa: E402
from simlab.world import World, WorldConfig  # noqa: E402
from simlab.registry import registry  # noqa: E402
from algorithms.driving import LaneKeepStack, AStarFrenetStack  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _city_world() -> tuple[CityMap, World]:
    cm = CityMap.from_osm(MINI_CITY)
    world = World(cm, config=WorldConfig(dt=0.1, seed=0,
                                         lidar_rays=8, lidar_range=5.0))
    return cm, world


def test_bicycle_model():
    # straight line: constant heading, distance = v·t (approached at max_accel)
    v = BicycleVehicle(base_position=np.zeros(3), max_accel=100.0)
    for _ in range(20):
        v.step(0.1, speed=5.0, steer_deg=0.0)
    assert np.allclose(v.position[:2], [5.0 * 2.0, 0.0], atol=1e-6)
    assert abs(v.yaw) < 1e-9

    # steering produces exactly the bicycle-model heading rate
    v2 = BicycleVehicle(base_position=np.zeros(3), max_accel=100.0)
    for _ in range(10):
        v2.step(0.1, speed=4.0, steer_deg=10.0)
    expected_yaw = 10 * 0.1 * 4.0 / 2.7 * np.tan(np.deg2rad(10.0))
    assert abs(v2.yaw - expected_yaw) < 1e-6, (v2.yaw, expected_yaw)
    assert v2.position[1] > 0.1            # turned left (positive steer)

    # clamps: speed/steer/accel
    v3 = BicycleVehicle(base_position=np.zeros(3))
    v3.step(0.1, speed=99.0, steer_deg=99.0)
    assert v3.speed <= v3.max_accel * 0.1 + 1e-9   # accel-limited
    assert abs(v3.steer) <= v3.max_steer + 1e-9
    for _ in range(100):
        v3.step(0.1, speed=99.0, steer_deg=0.0)
    assert v3.speed == v3.max_speed

    # helpers
    v4 = BicycleVehicle(base_position=np.array([0.0, 2.0, 0.0]))
    assert np.isclose(v4.lateral_offset([0, 0], [10, 0]), 2.0)  # left of line
    assert abs(v4.heading_error([0, 0], [10, 0]) - 0.0) < 1e-9  # default yaw 0
    # 非零航向也要真实覆盖（此前 "or True" 把断言短路成永真）
    v4.state.base_orientation[2] = np.pi / 2
    assert np.isclose(v4.heading_error([0, 0], [10, 0]), -np.pi / 2)
    print("  [1] BicycleVehicle: straight line / heading rate / clamps OK")


def test_lane_keep_on_city():
    cm, world = _city_world()
    net = cm.roads
    # drive the eastbound primary street from the west edge to the east edge
    src = net.nearest_node((-200.0, 0.0))
    dst = net.nearest_node((200.0, 0.0))
    route = net.shortest_path(src, dst)
    assert route is not None

    start = net.node_pos[route[0]].copy()
    vehicle = BicycleVehicle(name="ego", base_position=np.array(
        [start[0], start[1], 0.0]))
    world.add_robot(vehicle)
    stack = registry.create("driving", "lane_keep")
    world.add_algorithm(stack)
    stack.setup(world, {"robot_id": "ego", "route": route,
                        "cruise_speed": 9.0})

    trajectory = []
    for _ in range(600):                      # 60 s of driving
        outputs = world.step()
        trajectory.append(vehicle.position[:2].copy())
        if outputs and outputs[0].data.get("done"):
            break
    traj = np.array(trajectory)
    assert outputs and outputs[0].data.get("done"), \
        "vehicle did not finish the route"
    assert np.linalg.norm(traj[-1] - net.node_pos[route[-1]]) < 6.0, \
        f"route end miss: {np.linalg.norm(traj[-1] - net.node_pos[route[-1]]):.1f} m"

    # lane keeping: mean lateral error to the street centreline small
    m = stack.metrics()
    assert m["drive.mean_lateral_error"] < 3.0, m
    assert m["drive.max_lateral_error"] < 8.0, m
    assert m["drive.progress"] > 0.99
    # no building collision along the way
    assert not any(cm.check_point_collision(
        np.array([p[0], p[1], 1.0]), radius=1.5) for p in traj[::10]), \
        "vehicle drove through a building"
    print(f"  [2] LaneKeepStack: route {net.path_length(route):.0f} m "
          f"completed, mean lateral error "
          f"{m['drive.mean_lateral_error']:.2f} m")


def test_astar_frenet_routing_and_braking():
    # ---- scenario A: clear route — plan + follow across the city -------
    cm, world = _city_world()
    vehicle = BicycleVehicle(name="ego",
                             base_position=np.array([-200.0, -150.0, 0.0]))
    world.add_robot(vehicle)
    stack = registry.create("driving", "astar_frenet")
    world.add_algorithm(stack)
    stack.setup(world, {
        "robot_id": "ego",
        "origin": [-200.0, -150.0, 0.0],
        "destination": [200.0, 150.0, 0.0],
        "cruise_speed": 9.0,
    })
    assert len(stack.route) >= 5, "expected a multi-hop route across the grid"

    for _ in range(2000):
        outputs = world.step()
        if outputs and outputs[0].data.get("done"):
            break
    m = stack.metrics()
    assert outputs and outputs[0].data.get("done"), "route not completed"
    assert np.linalg.norm(vehicle.position[:2]
                          - cm.roads.node_pos[stack.route[-1]]) < 8.0
    assert m["drive.mean_lateral_error"] < 1.0, m
    assert m["drive.max_lateral_error"] < 6.0, m
    print(f"  [3] AStarFrenetStack: {len(stack.route)}-hop 700 m route "
          f"completed, mean lateral error "
          f"{m['drive.mean_lateral_error']:.2f} m")

    # ---- scenario B: stationary obstacle ON the route — brake to a stop -
    cm2, world2 = _city_world()
    vehicle2 = BicycleVehicle(name="ego",
                              base_position=np.array([-200.0, 0.0, 0.0]))
    world2.add_robot(vehicle2)
    stack2 = registry.create("driving", "astar_frenet")
    world2.add_algorithm(stack2)
    # the eastbound primary street passes (149, 0); drop an obstacle on it
    stack2.setup(world2, {
        "robot_id": "ego",
        "origin": [-200.0, 0.0, 0.0],
        "destination": [200.0, 0.0, 0.0],
        "cruise_speed": 9.0,
        "obstacles": [[149.0, 0.0]],
    })
    for _ in range(2000):
        outputs = world2.step()
        if vehicle2.speed < 0.05:
            break
    m2 = stack2.metrics()
    assert vehicle2.speed < 0.5, \
        f"vehicle should stop behind the obstacle (v={vehicle2.speed:.2f})"
    clearance = m2["drive.min_obstacle_clearance"]
    assert 3.0 <= clearance <= 9.0, \
        f"braking distance wrong: min clearance {clearance:.1f} m"
    print(f"  [4] AStarFrenetStack: braked to a stop {clearance:.1f} m "
          "before the on-route obstacle")


def run():
    test_bicycle_model()
    test_lane_keep_on_city()
    test_astar_frenet_routing_and_braking()
    print("[OK] vehicle: bicycle model / lane keeping / routing + braking")


if __name__ == "__main__":
    run()
