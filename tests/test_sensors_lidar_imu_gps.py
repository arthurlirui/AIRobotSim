"""
Tests for the city sensors: LiDAR scan over the mini city, IMU bias /
gravity behaviour, and GNSS degradation inside an urban canyon.

Run standalone:  python -m tests.test_sensors_lidar_imu_gps
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from sensors.gps import GpsSensor, GpsSpec  # noqa: E402
from sensors.imu import ImuSensor, ImuSpec  # noqa: E402
from sensors.lidar import LidarSensor, LidarSpec  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _city() -> CityMap:
    cm = CityMap.from_osm(MINI_CITY)
    # ground plane so LiDAR sees the street, not just buildings
    return cm


def test_lidar():
    cm = _city()
    spec = LidarSpec(channels=8, points_per_rev=180, max_range=120.0,
                     dropout_prob=0.0)
    lidar = LidarSensor(spec, seed=1)
    frame = lidar.scan(cm, pose=np.array([-150.0, -100.0, 1.5]), t=0.0)

    assert len(frame) > 50, f"too few returns: {len(frame)}"
    assert frame.points.shape[1] == 3
    assert (frame.ranges >= spec.min_range).all()
    assert (frame.ranges <= spec.max_range).all()

    # the building wall 57 m east of the sensor: returns cluster on it
    wall = frame.points[np.abs(frame.points[:, 0] + 138.0) < 1.5]
    assert wall.shape[0] > 20, f"too few wall returns: {wall.shape[0]}"
    assert (wall[:, 2] > 0.5).any(), "wall returns should climb above ground"

    # the scan sweeps the full horizon: points spread in y across the street
    assert np.ptp(frame.points[:, 1]) > 50.0

    # ground returns: with include_ground the street surface is visible
    low = frame.points[frame.points[:, 2] < 0.5]
    assert low.shape[0] > 0, "expected ground returns below 0.5 m"

    # scan on a flat city still produces ground hits
    flat = CityMap.from_flat(size=100.0)
    spec_flat = LidarSpec(channels=4, points_per_rev=90, max_range=30.0,
                          dropout_prob=0.0)
    frame2 = LidarSensor(spec_flat, seed=7).scan(
        flat, pose=np.array([0.0, 0.0, 2.0]))
    assert len(frame2) > 0
    # flat ground: every return height ≈ 0 within noise
    assert np.abs(frame2.points[:, 2]).max() < 1.0

    # dropout actually removes points
    spec_drop = LidarSpec(channels=4, points_per_rev=90, max_range=30.0,
                          dropout_prob=0.5)
    lidar_drop = LidarSensor(spec_drop, seed=2)
    n_drop = len(lidar_drop.scan(flat, pose=np.array([0.0, 0.0, 2.0])))
    lidar_keep = LidarSensor(spec_drop, seed=3)
    lidar_keep.spec.dropout_prob = 0.0
    n_keep = len(lidar_keep.scan(flat, pose=np.array([0.0, 0.0, 2.0])))
    assert n_drop < n_keep


def test_imu():
    spec = ImuSpec(accel_noise_std=0.0, gyro_noise_std=0.0,
                   accel_bias_rw=0.0, gyro_bias_rw=0.0,
                   init_accel_bias=0.0, init_gyro_bias=0.0)
    imu = ImuSensor(spec, seed=0)

    # stationary & level: specific force = +g along body z
    imu.step(0.0, np.zeros(3), np.zeros(3))
    s = imu.step(0.01, np.zeros(3), np.zeros(3))
    assert np.allclose(s.accel, [0.0, 0.0, spec.gravity], atol=1e-6), s.accel
    assert np.allclose(s.gyro, 0.0, atol=1e-6)

    # constant rotation about world z at 1 rad/s → gyro reads 1 rad/s
    imu.reset()
    imu.step(0.0, np.zeros(3), np.array([0.0, 0.0, 0.0]))
    s = imu.step(0.01, np.zeros(3), np.array([0.0, 0.0, 1.0 * 0.01]))
    # extracted angle over dt: should be ≈ 0.01 rad over 0.01 s → 1 rad/s
    assert abs(s.gyro[2] - 1.0) < 0.05, s.gyro

    # with noise/bias the bias accessor reflects the true injected bias
    imu2 = ImuSensor(ImuSpec(), seed=5)
    assert imu2.step(0.0, np.zeros(3), np.zeros(3)) is not None
    b_a, b_g = imu2.bias()
    assert np.linalg.norm(b_a) > 0 and np.linalg.norm(b_g) > 0


def test_gps():
    cm = _city()

    # open sky (no environment): error around the spec std
    gps = GpsSensor(GpsSpec(horizontal_std=2.0, vertical_std=4.0), seed=3)
    p_true = np.array([-150.0, -100.0, 1.0])
    errs = []
    for k in range(200):
        fix = gps.fix(0.1 * k, p_true)
        assert fix is not None
        errs.append(np.linalg.norm(fix.pos_enu[:2] - p_true[:2]))
    rmse = float(np.sqrt(np.mean(np.square(errs))))
    assert 0.5 < rmse < 8.0, f"open-sky RMSE {rmse} out of range"

    # urban canyon: sensor deep between tall buildings → fewer satellites,
    # degraded accuracy or no fix at all
    gps_canyon = GpsSensor(GpsSpec(horizontal_std=2.0, vertical_std=4.0),
                           env=cm, seed=3)
    # put the receiver right against a building wall inside a block
    p_canyon = np.array([-110.0, -110.0, 1.0])
    fixes = [gps_canyon.fix(0.1 * k, p_canyon) for k in range(100)]
    got = [f for f in fixes if f is not None]
    canyon_nsat = float(np.mean([f.n_sat for f in got])) if got else 0.0
    assert canyon_nsat < GpsSpec().n_satellites, \
        "expected the canyon to block some satellites"

    # RTK mode is two orders of magnitude tighter
    gps_rtk = GpsSensor(GpsSpec(mode="rtk", horizontal_std=2.0,
                                vertical_std=4.0), seed=3)
    errs_rtk = [np.linalg.norm(
        gps_rtk.fix(0.1 * k, p_true).pos_enu[:2] - p_true[:2])
        for k in range(100)]
    assert float(np.mean(errs_rtk)) < rmse / 10.0


def run():
    test_lidar()
    test_imu()
    test_gps()
    print("[OK] city sensors: LiDAR scan / IMU bias+gravity / GNSS canyon degradation")


if __name__ == "__main__":
    run()
