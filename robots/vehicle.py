"""
Autonomous-driving vehicle: kinematic bicycle model.

The bicycle model is the standard motion model for the driving stack
(functional design §6.1): the ego vehicle is a point mass at the rear
axle with front-wheel steering,

    x'   = v · cos(θ)
    y'   = v · sin(θ)
    θ'   = v / L · tan(δ)
    v'   = a          (clamped to ±max_accel, v ∈ [0, max_speed])

It inherits :class:`~robots.mobile_base.MobileRobot` so the world /
interaction / comm layers treat it like any other platform.  The
:class:`DrivingStackBase` contract (implemented by the reference stacks in
:mod:`algorithms.driving`) consumes lane-map + traffic observations and
emits ``(speed, steer_deg)`` actions, which :meth:`World._apply_actions
<simlab.world.World._apply_actions>` feeds into :meth:`BicycleVehicle.step`.
"""

from __future__ import annotations

import numpy as np

from robots.mobile_base import MobileRobot


class BicycleVehicle(MobileRobot):
    """Kinematic bicycle-model ego vehicle."""

    def __init__(self, name: str = "EgoVehicle", mass: float = 1500.0,
                 wheelbase: float = 2.7,
                 max_steer_deg: float = 35.0,
                 max_speed: float = 30.0,
                 max_accel: float = 3.0,
                 base_position: np.ndarray | None = None):
        super().__init__(name, mass, base_position)
        self.wheelbase = float(wheelbase)
        self.max_steer = np.deg2rad(max_steer_deg)
        self.max_speed = float(max_speed)
        self.max_accel = float(max_accel)
        self.speed = 0.0
        self.steer = 0.0            # current steering angle [rad]

    # ------------------------------------------------------------------

    def step(self, dt: float, speed: float = 0.0, steer_deg: float = 0.0,
             env=None):
        """
        Advance one tick toward the requested cruise speed / steering.

        ``speed`` is the desired cruise speed (m/s, clipped to
        [0, max_speed] and approached at ±max_accel); ``steer_deg`` the
        desired front-wheel angle (clipped to ±max_steer_deg).
        """
        target_v = float(np.clip(speed, 0.0, self.max_speed))
        dv = np.clip(target_v - self.speed, -self.max_accel * dt,
                     self.max_accel * dt)
        self.speed = float(np.clip(self.speed + dv, 0.0, self.max_speed))
        self.steer = float(np.clip(np.deg2rad(steer_deg),
                                   -self.max_steer, self.max_steer))

        p = self.state.base_position
        yaw = self.yaw
        p[0] += self.speed * np.cos(yaw) * dt
        p[1] += self.speed * np.sin(yaw) * dt
        # keep the ground-following contract for city scenes
        if env is not None:
            p[2] = env.height_at(p[0], p[1])
        self.state.base_orientation[2] = \
            yaw + self.speed / self.wheelbase * np.tan(self.steer) * dt
        self.state.base_velocity = self.speed * np.array(
            [np.cos(self.yaw), np.sin(self.yaw), 0.0])
        self.state.t += dt

    # ------------------------------------------------------------------
    # Driving-stack helpers
    # ------------------------------------------------------------------

    def lateral_offset(self, a: np.ndarray, b: np.ndarray) -> float:
        """
        Signed lateral offset of the vehicle from the directed line a→b
        (positive = left of the line).  Used by lane-keeping stacks.
        """
        ab = np.asarray(b, dtype=float) - np.asarray(a, dtype=float)
        ap = self.position[:2] - np.asarray(a, dtype=float)
        n = np.array([-ab[1], ab[0]])
        return float(ap @ n / (np.linalg.norm(n) + 1e-12))

    def heading_error(self, a: np.ndarray, b: np.ndarray) -> float:
        """Signed heading error to the directed line a→b [rad]."""
        ab = np.asarray(b, dtype=float) - np.asarray(a, dtype=float)
        return float(np.arctan2(ab[1], ab[0]) - self.yaw)

    def __repr__(self):
        return (f"{self.__class__.__name__}(name={self.name!r}, "
                f"pos={self.position}, v={self.speed:.1f} m/s)")
