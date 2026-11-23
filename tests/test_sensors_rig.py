"""
Tests for the sensor rig: synchronised multi-sensor capture with shared
timestamps and calibration bookkeeping.

Run:  python -m tests.test_sensors_rig
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from sensors import (  # noqa: E402
    CameraExtrinsics, MonocularCamera, LidarSensor, LidarSpec,
    ImuSensor, ImuSpec, GpsSensor, GpsSpec, SensorRig,
)

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _rig(seed: int = 0) -> SensorRig:
    rig = SensorRig(name="ego")
    rig.add("cam_rgb", MonocularCamera(
        width=64, height=48, fov_deg=90.0,
        extrinsics=CameraExtrinsics(translation=np.array([0.5, 0.0, 0.6]),
                                    euler=np.array([0.0, 0.0, 0.0]))))
    rig.add("lidar", LidarSensor(LidarSpec(channels=4, points_per_rev=72,
                                           max_range=40.0),
                                 seed=seed))
    rig.add("imu", ImuSensor(ImuSpec(), seed=seed))
    rig.add("gps", GpsSensor(GpsSpec(), env=None, seed=seed))
    return rig


def test_mounting_and_calibration():
    rig = _rig()
    assert len(rig) == 4 and set(rig.sensor_names) == \
        {"cam_rgb", "lidar", "imu", "gps"}

    calib = rig.calibration()
    # camera extrinsics carried into the calibration summary
    assert np.allclose(calib["cam_rgb"]["translation"], [0.5, 0.0, 0.6])
    # unmounted sensors default to identity
    assert calib["imu"]["translation"] == [0.0, 0.0, 0.0]

    # duplicate mount rejected
    import pytest  # noqa: F401  (kept out — use explicit try)
    try:
        rig.add("imu", ImuSensor())
        raised = False
    except ValueError:
        raised = True
    assert raised, "duplicate mount must raise ValueError"
    print("  [1] mounting + calibration summary OK")


def test_synchronised_capture():
    cm = CityMap.from_osm(MINI_CITY)
    rig = _rig()

    # first call initialises the IMU (records the pose)
    pose = np.array([-150.0, -100.0, 1.2])
    rig.capture(cm, pose, t=0.0)
    frame = rig.capture(cm, pose, t=0.1)

    # every sensor produced a frame under the shared timestamp
    assert frame.t == 0.1
    for name in ("cam_rgb", "lidar", "imu", "gps"):
        assert name in frame, f"{name} missing from capture"
    assert isinstance(frame["lidar"].points, np.ndarray)
    assert frame["imu"].t == 0.1
    assert frame["gps"].t == 0.1

    # stationary + level: IMU reads gravity along body z
    assert np.allclose(frame["imu"].accel, [0.0, 0.0, 9.81], atol=0.2)
    # camera frame has the expected image shape
    assert frame["cam_rgb"].rgb.shape == (48, 64, 3)
    # GNSS fix close to the true position (open-sky model, no env)
    assert np.linalg.norm(frame["gps"].pos_enu - pose) < 15.0

    # LiDAR sees city geometry: returns exist and are at the sensor height
    # band or on buildings/ground
    assert len(frame["lidar"]) > 20
    print(f"  [2] synchronised capture OK ({len(frame['lidar'])} lidar pts)")


def test_capture_follows_moving_body():
    cm = CityMap.from_osm(MINI_CITY)
    rig = _rig()
    frames = []
    x, yaw = -195.0, 0.0
    for k in range(20):
        x += 1.0                       # 10 m/s eastbound along the street
        frames.append(rig.capture(
            cm, np.array([x, -100.0, 1.2]),
            orientation=np.array([0.0, 0.0, yaw]), t=0.1 * k))
    # IMU should read a forward acceleration impulse at the start and
    # ~zero (plus gravity) once at steady speed
    steady = [f["imu"].accel for f in frames[10:]]
    acc_z = np.mean([a[2] for a in steady])
    acc_x = np.mean([a[0] for a in steady])
    assert abs(acc_z - 9.81) < 0.5, acc_z
    assert abs(acc_x) < 0.5, acc_x
    # GPS track drifts around the driven straight line
    track = np.array([f["gps"].pos_enu[:2] for f in frames])
    y_err = np.abs(track[:, 1] + 100.0)
    assert y_err.max() < 20.0
    print("  [3] moving-body capture: IMU steady-state + GPS track OK")


def test_determinism():
    cm = CityMap.from_osm(MINI_CITY)
    a, b = _rig(seed=7), _rig(seed=7)
    pose = np.array([-150.0, 0.0, 1.2])
    fa = a.capture(cm, pose, t=0.1)
    fb = b.capture(cm, pose, t=0.1)
    assert np.allclose(fa["lidar"].points, fb["lidar"].points)
    assert np.allclose(fa["imu"].accel, fb["imu"].accel)
    assert np.allclose(fa["gps"].pos_enu, fb["gps"].pos_enu)
    print("  [4] same seed → identical rig capture OK")


def run():
    test_mounting_and_calibration()
    test_synchronised_capture()
    test_capture_follows_moving_body()
    test_determinism()
    print("[OK] sensors rig: mounting / sync capture / moving body / determinism")


if __name__ == "__main__":
    run()
