"""
Rotating LiDAR: scan-pattern geometry + range noise + dropout + rain
attenuation over the city / 3DGS geometry.

The environment must offer either ``ray_cast_batch(origins, dirs,
max_range) → (N,) distances`` (:class:`citymap.citymap_api.CityMap`, fast
vectorised path) or the scalar ``ray_cast(origin, dir, max_dist)`` contract
(:class:`core.gaussian_splat_env.GaussianSplatEnv`, slow fallback for small
tests).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from sensors.base import CameraExtrinsics


@dataclass
class LidarSpec:
    """Mechanical / solid-state LiDAR parameters."""
    channels: int = 16                   # vertical channels
    points_per_rev: int = 720            # horizontal samples per revolution
    fov_v_deg: tuple[float, float] = (-15.0, 15.0)
    max_range: float = 100.0
    min_range: float = 0.5
    range_noise_std: float = 0.02        # metres, additive Gaussian
    range_noise_std_per_m: float = 0.0   # optional proportional component
    dropout_prob: float = 0.01           # random per-point dropout
    rain_attenuation_db_per_km: float = 0.0   # 0 = clear sky
    revolution_hz: float = 10.0


@dataclass
class LidarFrame:
    """One full revolution, in world (ENU) coordinates."""
    t: float = 0.0
    points: np.ndarray = field(default_factory=lambda: np.zeros((0, 3)))
    ranges: np.ndarray = field(default_factory=lambda: np.zeros(0))
    intensities: np.ndarray = field(default_factory=lambda: np.zeros(0))
    ring: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=int))

    def __len__(self) -> int:
        return int(self.points.shape[0])


class LidarSensor:
    """Scanning LiDAR mounted on a robot base."""

    def __init__(self, spec: LidarSpec, extrinsics: Optional[CameraExtrinsics] = None,
                 seed: int = 0):
        self.spec = spec
        self.extrinsics = extrinsics or CameraExtrinsics()
        self.rng = np.random.default_rng(seed)

    # ------------------------------------------------------------------

    def _scan_dirs(self) -> np.ndarray:
        """(channels × points_per_rev, 3) unit directions, sensor frame.

        Unlike cameras (optical convention, +Z forward), the LiDAR uses the
        body/ENU convention: +X forward, +Y left, +Z up.  Azimuth sweeps a
        full revolution around +Z; channel pitch spans the vertical FoV
        (negative = downwards).  With identity extrinsics and a level base
        the scan is therefore horizontal in world ENU.
        """
        s = self.spec
        yaw = np.linspace(0.0, 2.0 * np.pi, s.points_per_rev,
                          endpoint=False)
        pitch = np.deg2rad(np.linspace(s.fov_v_deg[0], s.fov_v_deg[1],
                                       s.channels))
        ya, pa = np.meshgrid(yaw, pitch)               # (C, P)
        cos_p = np.cos(pa)
        d = np.stack([np.cos(ya) * cos_p, np.sin(ya) * cos_p,
                      np.sin(pa)], axis=-1)            # (C, P, 3)
        return d.reshape(-1, 3)

    def scan(self, env, pose: np.ndarray, orientation=None,
             t: float = 0.0) -> LidarFrame:
        """
        One revolution from the sensor world pose.

        ``pose`` is the robot base position (3,); ``orientation`` the base
        ZYX Euler angles (defaults to level).  Returns hits in world ENU.
        """
        s = self.spec
        base_R = self.extrinsics.rotation()
        R_c2w, t_c2w = self.extrinsics.world_transform(
            np.asarray(pose, dtype=float),
            np.zeros(3) if orientation is None
            else np.asarray(orientation, dtype=float))
        _ = base_R  # (rotation already folded into world_transform)

        dirs_sensor = self._scan_dirs()                # (N, 3)
        origins = np.broadcast_to(t_c2w, dirs_sensor.shape)
        dirs_world = dirs_sensor @ R_c2w.T

        # rain attenuation shrinks the usable range before anything else
        max_range = s.max_range
        if s.rain_attenuation_db_per_km > 0:
            max_range *= 10.0 ** (-s.rain_attenuation_db_per_km * s.max_range
                                  / 1000.0 / 20.0)

        dist = self._ray_cast_env(env, origins, dirs_world, max_range)

        valid = np.isfinite(dist) & (dist >= s.min_range)
        n = int(valid.sum())
        if n == 0:
            return LidarFrame(t=t)

        r = dist[valid]
        dirs_v = dirs_world[valid]
        pts = origins[valid] + dirs_v * r[:, None]

        # range noise: additive + proportional
        noise = s.range_noise_std \
            + s.range_noise_std_per_m * r
        r_noisy = r + self.rng.normal(0.0, 1.0, n) * noise

        # dropout (sensor failures, near-range absorption)
        keep = self.rng.random(n) >= s.dropout_prob
        keep &= r_noisy >= s.min_range

        # crude intensity: grazing angles are dimmer (|cos| of hit normal
        # unknown in the generic path — use hit elevation as a proxy)
        inten = np.clip(1.0 - 0.5 * np.abs(dirs_v[:, 2]), 0.05, 1.0)

        # ring channel: directions are laid out (C, P) → reshape(-1, 3), so
        # point i belongs to channel i // P — np.repeat, not np.tile.
        ring = np.repeat(np.arange(s.channels), s.points_per_rev)[valid]
        return LidarFrame(
            t=t,
            points=pts[keep],
            ranges=r_noisy[keep],
            intensities=inten[keep],
            ring=ring[keep])

    # ------------------------------------------------------------------

    @staticmethod
    def _ray_cast_env(env, origins: np.ndarray, dirs: np.ndarray,
                      max_range: float) -> np.ndarray:
        """Vectorised path when available, scalar fallback otherwise."""
        batch = getattr(env, "ray_cast_batch", None)
        if callable(batch):
            return np.asarray(batch(origins, dirs, max_range))
        out = np.full(origins.shape[0], np.inf)
        for i in range(origins.shape[0]):
            hit = env.ray_cast(origins[i], dirs[i], max_range)
            out[i] = hit if hit is not None else np.inf
        return out
