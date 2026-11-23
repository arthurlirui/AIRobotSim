"""
GPS / GNSS receiver with sky-occlusion-driven multipath degradation.

The receiver samples a constellation of satellite directions above the sky
mask and casts one ray per satellite against the city geometry (building
prisms + 3DGS).  Every blocked satellite inflates the dilution of precision;
in a deep urban canyon the fix degrades or drops out entirely — the effect
the digital twin needs to reproduce GNSS-denied navigation research.

Environments must provide ``ray_cast_batch`` (preferred) or the scalar
``ray_cast`` contract.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np


@dataclass
class GpsSpec:
    rate_hz: float = 10.0
    horizontal_std: float = 2.0          # metres, open sky
    vertical_std: float = 4.0
    mode: str = "standard"               # standard | rtk
    sky_mask_deg: float = 15.0           # satellites below this elevation ignored
    n_satellites: int = 12               # simulated constellation size
    n_visible_open_sky: int = 9          # expected visible count without buildings
    min_sat_for_fix: int = 4


@dataclass
class GpsFix:
    t: float = 0.0
    pos_enu: np.ndarray = field(default_factory=lambda: np.zeros(3))
    n_sat: int = 0
    hdop: float = 1.0
    rtk: bool = False


class GpsSensor:
    """Stateful GNSS receiver."""

    def __init__(self, spec: GpsSpec | None = None, env=None, seed: int = 0):
        self.spec = spec or GpsSpec()
        self.env = env
        self.rng = np.random.default_rng(seed)
        if self.spec.mode not in ("standard", "rtk"):
            raise ValueError(f"unknown GPS mode {self.spec.mode!r}")

    # ------------------------------------------------------------------

    def _constellation(self) -> np.ndarray:
        """(n_satellites, 3) unit directions toward satellites.

        Directions are drawn above the sky mask, roughly uniform over the
        visible cap; deterministic per receiver seed stream.
        """
        s = self.spec
        mask = np.deg2rad(s.sky_mask_deg)
        # uniform on the spherical cap z >= sin(mask)
        z = self.rng.uniform(np.sin(mask), 1.0, s.n_satellites)
        phi = self.rng.uniform(0.0, 2.0 * np.pi, s.n_satellites)
        r = np.sqrt(np.maximum(0.0, 1.0 - z * z))
        return np.stack([r * np.cos(phi), r * np.sin(phi), z], axis=1)

    def fix(self, t: float, pos_enu: np.ndarray) -> Optional[GpsFix]:
        """
        One measurement from the true ENU position.

        Returns ``None`` (no fix) when fewer than ``min_sat_for_fix``
        satellites are visible.
        """
        s = self.spec
        p = np.asarray(pos_enu, dtype=float)

        dirs = self._constellation()
        n_sat = int(dirs.shape[0])
        if self.env is not None:
            origins = np.broadcast_to(p, dirs.shape)
            blocked = self._visible(origin=p, dirs=dirs, env=self.env)
            visible = int(blocked.sum())
        else:
            visible = s.n_visible_open_sky

        if visible < s.min_sat_for_fix:
            return None

        # DOP model: degrades as visible satellites drop below the open-sky
        # expectation, floor at 1.0
        ratio = visible / max(s.n_visible_open_sky, 1)
        hdop = float(np.clip(1.0 / max(ratio, 0.05) ** 2, 1.0, 20.0))

        if s.mode == "rtk":
            h_std = s.horizontal_std / 100.0
            v_std = s.vertical_std / 50.0
        else:
            h_std = s.horizontal_std
            v_std = s.vertical_std

        # multipath bonus: half the blocked satellites add a small bias
        n_blocked = n_sat - visible
        bias = self.rng.normal(0.0, 1.0, 2) * 0.2 * min(n_blocked, 6) / 6.0

        noisy = p.copy()
        noisy[0] += self.rng.normal(0, h_std * hdop) + bias[0]
        noisy[1] += self.rng.normal(0, h_std * hdop) + bias[1]
        noisy[2] += self.rng.normal(0, v_std * hdop)

        return GpsFix(t=float(t), pos_enu=noisy, n_sat=visible,
                      hdop=hdop, rtk=(s.mode == "rtk"))

    # ------------------------------------------------------------------

    @staticmethod
    def _visible(origin: np.ndarray, dirs: np.ndarray, env) -> np.ndarray:
        """Boolean mask: satellite direction not blocked by geometry."""
        batch = getattr(env, "ray_cast_batch", None)
        if callable(batch):
            dist = np.asarray(batch(
                np.broadcast_to(origin, dirs.shape), dirs, 500.0))
            return ~np.isfinite(dist)
        visible = np.ones(dirs.shape[0], dtype=bool)
        for i, d in enumerate(dirs):
            hit = env.ray_cast(origin, d, 500.0)
            if hit is not None:
                visible[i] = False
        return visible
