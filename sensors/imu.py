"""
IMU: tri-axial accelerometer + gyroscope with bias random walk and white
noise, driven by the difference between two consecutive true robot poses.

Signals are produced in the body frame, gravity folded into the accelerometer
(specific force): a perfectly level, stationary IMU reads ≈ (0, 0, +g).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from core.math_utils import euler_to_matrix


@dataclass
class ImuSpec:
    rate_hz: float = 200.0
    accel_noise_std: float = 0.01          # m/s²  (white)
    gyro_noise_std: float = 0.0015         # rad/s (white)
    accel_bias_rw: float = 1e-4            # bias random walk per √s
    gyro_bias_rw: float = 1e-5
    init_accel_bias: float = 0.05          # m/s²  initial bias magnitude
    init_gyro_bias: float = 0.001          # rad/s
    gravity: float = 9.81


@dataclass
class ImuSample:
    t: float = 0.0
    accel: np.ndarray = field(default_factory=lambda: np.zeros(3))
    gyro: np.ndarray = field(default_factory=lambda: np.zeros(3))


class ImuSensor:
    """Stateful IMU: call :meth:`step` once per true-pose update."""

    def __init__(self, spec: ImuSpec | None = None, seed: int = 0):
        self.spec = spec or ImuSpec()
        self.rng = np.random.default_rng(seed)
        # random initial biases (fixed per instance, like a real sensor)
        self._b_a = self.rng.normal(0.0, 1.0, 3)
        self._b_a = self._b_a / (np.linalg.norm(self._b_a) + 1e-12) \
            * self.spec.init_accel_bias
        self._b_g = self.rng.normal(0.0, 1.0, 3)
        self._b_g = self._b_g / (np.linalg.norm(self._b_g) + 1e-12) \
            * self.spec.init_gyro_bias
        self._last: tuple[float, np.ndarray, np.ndarray] | None = None
        self._v_prev: np.ndarray | None = None

    def reset(self) -> None:
        self._last = None
        self._v_prev = None

    # ------------------------------------------------------------------

    def step(self, t: float, position: np.ndarray,
             orientation_euler: np.ndarray) -> ImuSample:
        """
        Advance from the previous true pose to (position, orientation).

        ``orientation_euler`` are ZYX Euler angles of the body frame.  The
        first call after (re)initialisation only records the state and
        returns a zero-rotation, gravity-only sample.
        """
        p = np.asarray(position, dtype=float)
        R = euler_to_matrix(*np.asarray(orientation_euler, dtype=float))

        if self._last is None:
            self._last = (float(t), p.copy(), R.copy())
            return ImuSample(t=t, accel=R.T @ np.array([0, 0, self.spec.gravity]),
                             gyro=np.zeros(3))

        t0, p0, R0 = self._last
        dt = max(float(t) - t0, 1e-6)
        self._last = (float(t), p.copy(), R.copy())

        # --- angular velocity (body frame) from relative rotation ---
        dR = R0.T @ R                        # body-frame rotation increment
        # small-angle axis extraction
        angle = np.arccos(np.clip((np.trace(dR) - 1.0) / 2.0, -1.0, 1.0))
        if angle > 1e-9:
            axis = np.array([dR[2, 1] - dR[1, 2],
                             dR[0, 2] - dR[2, 0],
                             dR[1, 0] - dR[0, 1]])
            axis = axis / (np.linalg.norm(axis) + 1e-12)
            omega = axis * angle / dt
        else:
            omega = np.zeros(3)

        # --- specific force (body frame): a_world + gravity, rotated ---
        v_body = (p - p0) / dt               # world-frame velocity estimate
        # remove the previous body-frame velocity for the acceleration
        v_body_prev = self._v_prev if self._v_prev is not None \
            else np.zeros(3)
        a_world = (v_body - v_body_prev) / dt
        self._v_prev = v_body
        f_body = R.T @ (a_world + np.array([0, 0, self.spec.gravity]))

        # --- bias random walk + white noise ---
        self._b_a += self.rng.normal(0.0, 1.0, 3) * self.spec.accel_bias_rw \
            * np.sqrt(dt)
        self._b_g += self.rng.normal(0.0, 1.0, 3) * self.spec.gyro_bias_rw \
            * np.sqrt(dt)

        accel = f_body + self._b_a \
            + self.rng.normal(0.0, 1.0, 3) * self.spec.accel_noise_std
        gyro = omega + self._b_g \
            + self.rng.normal(0.0, 1.0, 3) * self.spec.gyro_noise_std
        return ImuSample(t=t, accel=accel, gyro=gyro)

    # -- ground truth accessors for algorithm evaluation ------------------

    def bias(self) -> tuple[np.ndarray, np.ndarray]:
        """Current true (accel_bias, gyro_bias) for VIO/SLAM evaluation."""
        return self._b_a.copy(), self._b_g.copy()
