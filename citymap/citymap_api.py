"""
:class:`CityMap` — the unified city-scale query facade.

Query surface mirrors :class:`core.gaussian_splat_env.GaussianSplatEnv`
(``height_at`` / ``normal_at`` / ``collision`` / ``ray_cast``) so existing
callers — comm Layer-1 LOS, interaction, navigation — upgrade from a single
3DGS scene to a whole city by swapping their env reference.  On top of that
it exposes the city-specific layers: road network, building white model,
semantic zones and WGS84 ↔ ENU conversion.

Geometry priority: buildings (exact prism meshes) are checked before the
block-wise 3DGS ground, so a white-model city works even with no 3DGS
reconstruction at all.
"""

from __future__ import annotations

from typing import Optional

import numpy as np

from citymap.building_model import BuildingModel
from citymap.gs_city import GaussianCity
from citymap.osm_loader import OsmLoader, OsmCity
from citymap.road_network import RoadNetwork
from citymap.semantics import ZoneSet

from dataclasses import dataclass, field


@dataclass
class _ObstaclePoint:
    """
    GaussianSplat-compatible stand-in for :class:`simlab.world.World`'s
    obstacle ground truth and the camera renderers: one building-footprint
    corner at ground level.  ``scale`` / ``opacity`` keep downstream
    consumers (e.g. ``server.payloads.terrain_payload``) working
    unchanged; the tiny, fully transparent scale means nothing is
    double-rendered next to the real white model.  ``color`` gives the
    camera pipeline something to sample (concrete grey).
    """
    position: np.ndarray
    scale: tuple = (0.01, 0.01, 0.01)
    opacity: float = 0.0
    color: "np.ndarray" = field(default_factory=lambda: np.array([0.58, 0.60, 0.66]))


class CityMap:
    """Unified city model over buildings + roads + 3DGS blocks + zones."""

    def __init__(self, *, origin_wgs84: tuple[float, float] = (0.0, 0.0),
                 tile_size: float = 200.0, proj: str = "equirect"):
        self.origin_wgs84 = origin_wgs84
        #: projection the geometry was built with ("utm" when pyproj was
        #: available at load time, else the equirectangular approximation).
        #: ``to_enu`` / ``to_wgs84`` must use the same one or converted
        #: coordinates land metres away from the geometry.
        self.proj = proj
        self.buildings = BuildingModel()
        self.roads = RoadNetwork()
        self.gs_city: Optional[GaussianCity] = None
        self.zones = ZoneSet()
        self.ground_level = 0.0
        self._tile_size = tile_size
        self._splats_cache: Optional[list] = None

    @property
    def splats(self) -> list:
        """
        GaussianSplatEnv-compatible obstacle list for :class:`simlab.world.
        World._obstacle_centers`: building-footprint corners at ground
        level.  Empty list when the city has no buildings.
        """
        expected = sum(fp.shape[0] for fp in self.buildings.footprints)
        if self._splats_cache is None or len(self._splats_cache) != expected:
            pts, ranges = [], []
            for fp in self.buildings.footprints:
                start = len(pts)
                for p in fp:
                    pts.append(_ObstaclePoint(
                        np.array([p[0], p[1], self.ground_level])))
                ranges.append((start, len(pts)))
            self._splats_cache = pts
            self._splat_ranges = ranges
        return self._splats_cache

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    @classmethod
    def from_osm(cls, path_or_bytes, *,
                 tile_size: float = 200.0) -> "CityMap":
        """Build from an ``.osm`` XML export."""
        city = OsmLoader().load(path_or_bytes)
        return cls._from_osm_city(city, tile_size)

    @classmethod
    def from_osm_text(cls, xml_text: str, *,
                      tile_size: float = 200.0) -> "CityMap":
        city = OsmLoader().loads(xml_text)
        return cls._from_osm_city(city, tile_size)

    @classmethod
    def _from_osm_city(cls, city: OsmCity, tile_size: float) -> "CityMap":
        cm = cls(origin_wgs84=city.origin_wgs84, tile_size=tile_size,
                 proj=city.proj)
        cm.buildings = BuildingModel.from_osm(city)
        cm.roads = RoadNetwork.from_osm(city)
        return cm

    @classmethod
    def from_flat(cls, size: float = 100.0,
                  ground_level: float = 0.0) -> "CityMap":
        """
        Degenerate fallback city: flat ground, no buildings / roads.
        Keeps the pipeline runnable with zero data (mirrors
        ``GaussianSplatEnv.create_flat_ground``).
        """
        from core.gaussian_splat_env import GaussianSplatEnv
        cm = cls()
        cm.ground_level = ground_level
        env = GaussianSplatEnv.create_flat_ground(size=size)
        cm.gs_city = GaussianCity.from_env(env, size=max(size, 1.0))
        return cm

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        if self.buildings.n_buildings and self.roads.n_nodes:
            b, r = self.buildings._ensure_bboxes(), None
            rb = self.roads.bounds()
            return (min(b[:, 0].min(), rb[0]), min(b[:, 1].min(), rb[1]),
                    max(b[:, 2].max(), rb[2]), max(b[:, 3].max(), rb[3]))
        if self.buildings.n_buildings:
            b = self.buildings._ensure_bboxes()
            return (float(b[:, 0].min()), float(b[:, 1].min()),
                    float(b[:, 2].max()), float(b[:, 3].max()))
        if self.roads.n_nodes:
            return self.roads.bounds()
        return (0.0, 0.0, 0.0, 0.0)

    # ------------------------------------------------------------------
    # Coordinate conversion
    # ------------------------------------------------------------------

    def _utm_proj(self):
        """The pyproj UTM projection the loader used, if any."""
        if self.proj != "utm":
            return None
        import pyproj  # optional; only reachable when the loader had it
        lat0, lon0 = self.origin_wgs84
        return pyproj.Proj(proj="utm",
                           zone=int((lon0 + 180) // 6) + 1,
                           ellps="WGS84", datum="WGS84")

    def to_enu(self, lat: float, lon: float, alt: float = 0.0) -> np.ndarray:
        lat0, lon0 = self.origin_wgs84
        proj = self._utm_proj()
        if proj is not None:
            e, n = proj(lon, lat)
            e0, n0 = proj(lon0, lat0)
            return np.array([e - e0, n - n0, alt])
        x = (lon - lon0) * 111320.0 * np.cos(np.deg2rad(lat0))
        y = (lat - lat0) * 110540.0
        return np.array([x, y, alt])

    def to_wgs84(self, p_enu: np.ndarray) -> tuple[float, float, float]:
        lat0, lon0 = self.origin_wgs84
        p = np.asarray(p_enu, dtype=float)
        proj = self._utm_proj()
        if proj is not None:
            e0, n0 = proj(lon0, lat0)
            lon, lat = proj(p[0] + e0, p[1] + n0, inverse=True)
            return (float(lat), float(lon), float(p[2]))
        lon = p[0] / (111320.0 * np.cos(np.deg2rad(lat0))) + lon0
        lat = p[1] / 110540.0 + lat0
        return (float(lat), float(lon), float(p[2]))

    # ------------------------------------------------------------------
    # GaussianSplatEnv-compatible spatial queries
    # ------------------------------------------------------------------

    def height_at(self, x: float, y: float) -> float:
        """Ground elevation (buildings are not ground — see roof_height_at)."""
        if self.gs_city is not None:
            return self.gs_city.height_at(x, y)
        return self.ground_level

    def roof_height_at(self, x: float, y: float) -> float:
        """Height of the building roof above (x, y), 0.0 if none."""
        return self.buildings.height_at(x, y)

    def normal_at(self, x: float, y: float) -> np.ndarray:
        if self.gs_city is not None:
            return self.gs_city.normal_at(x, y)
        return np.array([0.0, 0.0, 1.0])

    def collision(self, point: np.ndarray, radius: float = 0.1) -> list:
        """
        GaussianSplatEnv-compatible: indices into :attr:`splats` (the
        building-corner proxies of the building being hit), non-empty
        means collision.  Building prisms first, then 3DGS splats.
        """
        p = np.asarray(point, float)
        boxes = self.buildings._ensure_bboxes()
        if boxes.shape[0]:
            near = (p[0] >= boxes[:, 0] - radius) & (p[0] <= boxes[:, 2] + radius) \
                 & (p[1] >= boxes[:, 1] - radius) & (p[1] <= boxes[:, 3] + radius)
            for i in np.flatnonzero(near):
                if p[2] <= self.buildings.heights[i] + radius \
                        and self.buildings._point_in_poly(
                            p[:2], self.buildings.footprints[i], inflate=radius):
                    self.splats          # build the cache + ranges
                    lo, hi = self._splat_ranges[i]
                    return list(range(lo, hi))
        if self.gs_city is not None:
            return self.gs_city.collision(p, radius)
        return []

    def _nearby_indices(self, point: np.ndarray) -> list:
        """GaussianSplatEnv-compatible spatial hash lookup (camera
        renderers use it as a colour fallback between ray-cast steps)."""
        p = np.asarray(point, float)
        if not self.splats:
            return []
        d = np.linalg.norm(
            np.array([s.position for s in self.splats]) - p, axis=1)
        k = int(np.argmin(d))
        return [k] if d[k] < 5.0 else []

    def check_point_collision(self, point: np.ndarray,
                              radius: float = 0.0) -> bool:
        return len(self.collision(point, radius)) > 0

    def ray_cast(self, origin: np.ndarray, direction: np.ndarray,
                 max_dist: float = 10.0) -> Optional[float]:
        """
        Single-ray cast (GaussianSplatEnv-compatible signature).  Buildings
        take priority; the 3DGS city is consulted only when no building is
        hit first along the same segment.
        """
        o = np.asarray(origin, dtype=float)
        d = np.asarray(direction, dtype=float)
        d = d / (np.linalg.norm(d) + 1e-12)
        hit_b = self.buildings.ray_cast(o, d, max_dist)
        hit_g = None
        if self.gs_city is not None:
            hit_g = self.gs_city.ray_cast(o, d, max_dist)
        cands = [h for h in (hit_b, hit_g) if h is not None]
        return min(cands) if cands else None

    def ray_cast_batch(self, origins: np.ndarray, dirs: np.ndarray,
                       max_range: float = 200.0,
                       include_ground: bool = True) -> np.ndarray:
        """
        Vectorised (N,3)+(N,3) → (N,) first-hit distances (inf = miss).

        ``include_ground`` (default True) adds an infinite ground plane
        (z = ground_level) hit so street-level LiDAR receives ground
        returns in a white-model city.  Upward / horizontal rays are
        unaffected, so GNSS sky visibility and comm LOS behave identically.
        3DGS blocks are handled per-ray via ``ray_cast`` (slower path, only
        used when a block city is attached).
        """
        origins = np.atleast_2d(np.asarray(origins, dtype=float))
        dirs = np.atleast_2d(np.asarray(dirs, dtype=float))
        d = dirs / (np.linalg.norm(dirs, axis=1, keepdims=True) + 1e-12)
        dist = self.buildings.ray_cast_batch(origins, d, max_range)

        if include_ground:
            with np.errstate(divide="ignore", invalid="ignore"):
                t_ground = (self.ground_level - origins[:, 2]) / d[:, 2]
            ok = np.isfinite(t_ground) & (t_ground > 0) & (t_ground <= max_range)
            dist = np.minimum(dist, np.where(ok, t_ground, np.inf))

        if self.gs_city is not None and self.gs_city.blocks:
            # per-ray fallback to the block city (only where buildings miss)
            miss = ~np.isfinite(dist)
            for i in np.flatnonzero(miss):
                hit = self.gs_city.ray_cast(origins[i], d[i], max_range)
                if hit is not None:
                    dist[i] = hit
        return dist

    # ------------------------------------------------------------------
    # City-specific queries
    # ------------------------------------------------------------------

    def zone_of(self, pos, default: str = "ground") -> str:
        return self.zones.zone_of(np.asarray(pos, float), default)

    def road_network(self) -> RoadNetwork:
        return self.roads

    def block_of(self, x: float, y: float):
        return self.gs_city.block_at(x, y) if self.gs_city else None

    def stats(self) -> dict:
        return {
            "buildings": self.buildings.n_buildings,
            "road_nodes": self.roads.n_nodes,
            "road_edges": self.roads.n_edges,
            "zones": len(self.zones.zones),
            "gs_blocks": 0 if self.gs_city is None
            else self.gs_city.stats()["blocks"],
            "origin_wgs84": self.origin_wgs84,
        }
