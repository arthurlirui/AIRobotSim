"""
Run all tests in sequence.
"""

import sys
import os
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def main():
    from tests import test_math_utils, test_env, test_robots, test_gait, test_simulation
    from tests import test_terrain_urdf
    from tests import test_comm_channel, test_comm_network
    from tests import test_comm_geometric, test_comm_material
    from tests import test_mobile_robots, test_sensors, test_rl
    from tests import test_comm_sionna
    from tests import test_design
    from tests import test_algorithm_platform
    from tests import test_server_api
    from tests import test_gs_ply
    from tests import test_agent
    from tests import test_agent_skills
    from tests import test_citymap
    from tests import test_sensors_lidar_imu_gps
    from tests import test_vehicle
    from tests import test_algorithms_traffic
    from tests import test_sensors_rig
    from tests import test_citylab
    from tests import test_twin
    from tests import test_phase4
    from tests import test_bridge_proto

    print("=" * 60)
    print("  AIRobotSim — 3D Gaussian Splatting Robot Simulation")
    print("  Running all tests...")
    print("=" * 60)
    print()

    start = time.time()

    # Each test module runs in its own try/except so that a pre-existing
    # failure in one module (e.g. a numpy-2 incompatibility in test_robots)
    # does not block the rest of the suite from running.
    modules = [
        ("Math Utilities", test_math_utils.run),
        ("3DGS Environment", test_env.run),
        ("3DGS PLY Loader (real reconstructions)", test_gs_ply.run),
        ("Robot Kinematics", test_robots.run),
        ("Gait Planning", test_gait.run),
        ("Full Simulation", test_simulation.run),
        ("Terrain & URDF", test_terrain_urdf.run_all),
        ("Comm Channel (Layer 0+)", test_comm_channel.run),
        ("Comm Network Simulator", test_comm_network.run),
        ("Comm Geometric LOS (Layer 1)", test_comm_geometric.run),
        ("Comm Materials (DB/Calibration)", test_comm_material.run),
        ("Mobile Robots (Wheeled + UAV)", test_mobile_robots.run),
        ("Camera Optical Models", test_sensors.run),
        ("RL / Imitation Learning", test_rl.run),
        ("Comm Sionna RT (Layer 2)", test_comm_sionna.run),
        ("Morphology Design Module", test_design.run),
        ("Algorithm Platform (SLAM/Nav/Swarm/Det)", test_algorithm_platform.run),
        ("Server API (REST + WebSocket)", test_server_api.run),
        ("Agent Orchestration (dialog/spec/run)", test_agent.run),
        ("Agent Skills + Context (M5+M6)", test_agent_skills.run),
        ("City Map (OSM/Roads/Buildings/Zones)", test_citymap.run),
        ("City Sensors (LiDAR/IMU/GNSS)", test_sensors_lidar_imu_gps.run),
        ("Vehicle (Bicycle Model + Driving Stack)", test_vehicle.run),
        ("Traffic Algorithms (Router/Signal/Corridor/V2X)",
         test_algorithms_traffic.run),
        ("Sensor Rig (Sync Capture)", test_sensors_rig.run),
        ("Citylab Traffic (Layer 0 + SUMO Export)", test_citylab.run),
        ("Digital Twin (TwinWorld/Sync/KPI + Sensorplan/Vision)",
         test_twin.run),
        ("Phase 4 (Map Processing + City RL + CARLA Fallback)",
         test_phase4.run),
        ("Desktop Bridge Proto (AIRBridge D0)", test_bridge_proto.run),
    ]
    failed = []
    for label, fn in modules:
        try:
            fn()
        except Exception as exc:  # noqa: BLE001
            failed.append((label, exc))
            print(f"  [FAIL] {label}: {type(exc).__name__}: {exc}")
            print()

    elapsed = time.time() - start
    print()
    print("=" * 60)
    print(f"  All tests completed in {elapsed:.2f}s"
          + (f"  ({len(failed)} module(s) failed)" if failed else ""))
    print("=" * 60)
    if failed:
        for label, exc in failed:
            print(f"  FAILED: {label} -> {type(exc).__name__}: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
