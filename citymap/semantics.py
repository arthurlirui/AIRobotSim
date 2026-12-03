"""
Semantic zones over the city: no-fly areas, low-altitude corridors, robot
work areas and weak-coverage regions.

Zones are 2-D polygons (ENU) with an altitude band.  They are consumed by
UAV planners (respect / exploit corridors), comm analysis (weak coverage)
and mission generation (work areas).
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

ZONE_KINDS = ("nofly", "corridor", "work", "comm_weak")

#: Zone resolution priority when a point falls in several zones:
#: nofly > work > corridor > comm_weak.  (Explicit list — do not rely on
#: ZONE_KINDS' declaration order, which historically disagreed with this.)
ZONE_PRIORITY = ("nofly", "work", "corridor", "comm_weak")


@dataclass
class Zone:
    kind: str                          # one of ZONE_KINDS
    polygon: np.ndarray                # (N, 2) ENU
    min_alt: float = 0.0               # metres above ground
    max_alt: float = 500.0
    name: str = ""
    tags: dict = field(default_factory=dict)

    def __post_init__(self):
        if self.kind not in ZONE_KINDS:
            raise ValueError(f"unknown zone kind {self.kind!r}")
        self.polygon = np.asarray(self.polygon, dtype=float)

    def contains(self, pos) -> bool:
        p = np.asarray(pos, dtype=float)
        if not (self.min_alt <= p[2] <= self.max_alt):
            return False
        return ZoneSet._point_in_poly(p[:2], self.polygon)

    def bounds(self) -> tuple[float, float, float, float]:
        return (float(self.polygon[:, 0].min()), float(self.polygon[:, 1].min()),
                float(self.polygon[:, 0].max()), float(self.polygon[:, 1].max()))


class ZoneSet:
    """Collection of zones with point / altitude queries."""

    def __init__(self):
        self.zones: list[Zone] = []

    def add(self, zone: Zone) -> None:
        self.zones.append(zone)

    def add_rectangle(self, kind: str, xmin: float, ymin: float,
                      xmax: float, ymax: float, *, min_alt: float = 0.0,
                      max_alt: float = 500.0, name: str = "") -> Zone:
        z = Zone(kind, np.array([[xmin, ymin], [xmax, ymin],
                                 [xmax, ymax], [xmin, ymax]]),
                 min_alt, max_alt, name)
        self.add(z)
        return z

    def zones_at(self, pos) -> list[Zone]:
        return [z for z in self.zones if z.contains(pos)]

    def zone_of(self, pos, default: str = "ground") -> str:
        """Kind of the first (highest-priority) zone containing pos."""
        hits = self.zones_at(pos)
        if not hits:
            return default
        # priority: nofly > work > corridor > comm_weak
        order = {k: i for i, k in enumerate(ZONE_PRIORITY)}
        hits.sort(key=lambda z: order[z.kind])
        return hits[0].kind

    @staticmethod
    def _point_in_poly(pt: np.ndarray, poly: np.ndarray) -> bool:
        x, y = float(pt[0]), float(pt[1])
        inside = False
        n = poly.shape[0]
        for k in range(n):
            x0, y0 = poly[k]
            x1, y1 = poly[(k + 1) % n]
            if (y0 > y) != (y1 > y):
                xin = (x1 - x0) * (y - y0) / (y1 - y0) + x0
                if x < xin:
                    inside = not inside
        return inside
