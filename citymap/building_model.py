"""
Extruded building white-model with vectorised ray / collision queries.

Each OSM footprint becomes a flat-roofed prism: side walls + roof triangles
(no floor — nobody ray-casts a building from below).  Queries are vectorised
Möller–Trumbore ray–triangle intersection with a per-building 2-D bbox
prefilter, fast enough to serve as the geometry backend for LiDAR, GNSS
sky-occlusion and comm-LOS on a mini city (thousands of triangles, millions
of ray tests per second in numpy).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Optional

import numpy as np

_EPS = 1e-9


@dataclass
class _TriMesh:
    """Flat triangle soup plus per-building id for each triangle."""
    tris: np.ndarray          # (T, 3, 3) vertices
    bboxes: np.ndarray        # (T, 2, 3) per-triangle min/max
    building_of: np.ndarray   # (T,) building index per triangle


def _ray_triangle(origins: np.ndarray, dirs: np.ndarray,
                  v0: np.ndarray, e1: np.ndarray, e2: np.ndarray) -> np.ndarray:
    """
    Batched Möller–Trumbore: (R, 3) rays against (T, 3, 3) triangles.

    Returns (R, T) hit distances (np.inf where no hit).
    """
    # Broadcast rays (R,1,3) against triangles (1,T,3).
    p = np.cross(dirs[:, None, :], e2[None, :, :])            # (R,T,3)
    # scalar triple products, vectorised
    det = np.einsum("rti,ti->rt", p, e1)                      # (R,T)
    with np.errstate(divide="ignore", invalid="ignore"):
        inv_det = np.where(np.abs(det) < _EPS, np.nan, 1.0 / det)
        tvec = origins[:, None, :] - v0[None, :, :]           # (R,T,3)
        u = np.einsum("rti,rti->rt", tvec, p) * inv_det
        qvec = np.cross(tvec, e1[None, :, :])                 # (R,T,3)
        v = np.einsum("rk,rtk->rt", dirs, qvec) * inv_det
        t = np.einsum("ti,rti->rt", e2, qvec) * inv_det
    hit = (u >= 0) & (v >= 0) & (u + v <= 1) & (t > _EPS)
    hit &= np.isfinite(t)
    return np.where(hit, t, np.inf)


class BuildingModel:
    """All extruded buildings of one city, with spatial queries."""

    def __init__(self):
        self.centers: list[np.ndarray] = []      # building center (x,y)
        self.heights: np.ndarray = np.zeros(0)
        self.footprints: list[np.ndarray] = []
        self._mesh: Optional[_TriMesh] = None
        self._bboxes: Optional[np.ndarray] = None   # (B, 4) per-building 2-D bbox

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    @classmethod
    def from_osm(cls, city) -> "BuildingModel":
        """Build from an :class:`citymap.osm_loader.OsmCity`."""
        model = cls()
        for b in city.buildings:
            model.add_building(b.footprint, b.height)
        return model

    def add_building(self, footprint: np.ndarray, height: float) -> None:
        fp = np.asarray(footprint, dtype=float)
        if fp.shape[0] < 3:
            return
        self.footprints.append(fp)
        self.centers.append(fp.mean(axis=0))
        self.heights = np.append(self.heights, float(height))
        self._mesh = None  # invalidate cached mesh
        self._bboxes = None

    @property
    def n_buildings(self) -> int:
        return len(self.footprints)

    def _ensure_mesh(self) -> _TriMesh:
        if self._mesh is not None:
            return self._mesh
        tris: list[np.ndarray] = []
        owner: list[int] = []
        for i, (fp, h) in enumerate(zip(self.footprints, self.heights)):
            n = fp.shape[0]
            for k in range(n):
                a, b = fp[k], fp[(k + 1) % n]
                # wall quad → two triangles (CCW seen from outside)
                tris.append(np.array([[a[0], a[1], 0.0], [b[0], b[1], 0.0],
                                      [b[0], b[1], h]], dtype=float))
                tris.append(np.array([[a[0], a[1], 0.0], [b[0], b[1], h],
                                      [a[0], a[1], h]], dtype=float))
            # fan-triangulated flat roof
            for k in range(1, n - 1):
                tris.append(np.array([[fp[0][0], fp[0][1], h],
                                      [fp[k][0], fp[k][1], h],
                                      [fp[k + 1][0], fp[k + 1][1], h]],
                                     dtype=float))
            owner.extend([i] * (2 * n + max(0, n - 2)))
        if not tris:
            self._mesh = _TriMesh(np.zeros((0, 3, 3)), np.zeros((0, 2, 3)),
                                  np.zeros(0, dtype=int))
            return self._mesh
        tri_arr = np.stack(tris)
        self._mesh = _TriMesh(
            tris=tri_arr,
            bboxes=np.stack([tri_arr.min(axis=1), tri_arr.max(axis=1)],
                            axis=1),
            building_of=np.array(owner, dtype=int))
        return self._mesh

    # ------------------------------------------------------------------
    # Geometry helpers
    # ------------------------------------------------------------------

    @staticmethod
    def polygon_area(poly: np.ndarray) -> float:
        """Absolute shoelace area of a 2-D polygon."""
        x, y = poly[:, 0], poly[:, 1]
        return float(abs(np.dot(x, np.roll(y, -1))
                         - np.dot(y, np.roll(x, -1))) / 2.0)

    def _ensure_bboxes(self) -> np.ndarray:
        if self._bboxes is None or len(self._bboxes) != self.n_buildings:
            if not self.footprints:
                self._bboxes = np.zeros((0, 4))
            else:
                self._bboxes = np.array(
                    [[f[:, 0].min(), f[:, 1].min(),
                      f[:, 0].max(), f[:, 1].max()]
                     for f in self.footprints])
        return self._bboxes

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------

    def ray_cast_batch(self, origins: np.ndarray, dirs: np.ndarray,
                       max_range: float = 200.0) -> np.ndarray:
        """
        (N,3) origins + (N,3) unit-less dirs → (N,) first-hit distance
        (``inf`` = miss).  Bbox prefilter keeps the triangle work small.
        """
        mesh = self._ensure_mesh()
        out = np.full(origins.shape[0], np.inf)
        if mesh.tris.shape[0] == 0:
            return out
        d = dirs / (np.linalg.norm(dirs, axis=1, keepdims=True) + _EPS)

        # -- candidate triangle mask via ray-vs-triangle-bbox slab test --
        tb_min, tb_max = mesh.bboxes[:, 0], mesh.bboxes[:, 1]      # (T,3)
        t0 = (tb_min[None] - origins[:, None]) / (d[:, None] + _EPS)
        t1 = (tb_max[None] - origins[:, None]) / (d[:, None] + _EPS)
        tmin = np.minimum(t0, t1).max(axis=2)                      # (R,T)
        tmax = np.maximum(t0, t1).min(axis=2)
        cand = (tmax >= np.maximum(tmin, 0)) & (tmin <= max_range)

        # process per-ray only its candidate triangles
        v0 = mesh.tris[:, 0]
        e1 = mesh.tris[:, 1] - mesh.tris[:, 0]
        e2 = mesh.tris[:, 2] - mesh.tris[:, 0]
        for r in range(origins.shape[0]):
            idx = np.flatnonzero(cand[r])
            if idx.size == 0:
                continue
            dists = _ray_triangle(origins[r:r + 1], d[r:r + 1],
                                  v0[idx], e1[idx], e2[idx])[0]
            dmin = dists.min()
            if np.isfinite(dmin) and dmin <= max_range:
                out[r] = dmin
        return out

    def ray_cast(self, origin: np.ndarray, direction: np.ndarray,
                 max_dist: float = 200.0) -> Optional[float]:
        """Single-ray convenience wrapper (GaussianSplatEnv-compatible)."""
        hit = self.ray_cast_batch(np.atleast_2d(origin),
                                  np.atleast_2d(direction), max_dist)[0]
        return float(hit) if np.isfinite(hit) else None

    def intersects_point(self, point: np.ndarray, radius: float = 0.0) -> bool:
        """True if the point (inflated by ``radius``) is inside a building."""
        p = np.asarray(point, dtype=float)
        boxes = self._ensure_bboxes()
        if boxes.shape[0] == 0:
            return False
        near = (p[0] >= boxes[:, 0] - radius) & (p[0] <= boxes[:, 2] + radius) \
             & (p[1] >= boxes[:, 1] - radius) & (p[1] <= boxes[:, 3] + radius)
        for i in np.flatnonzero(near):
            if p[2] <= self.heights[i] + radius and self._point_in_poly(
                    p[:2], self.footprints[i], inflate=radius):
                return True
        return False

    @staticmethod
    def _point_in_poly(pt: np.ndarray, poly: np.ndarray,
                       inflate: float = 0.0) -> bool:
        """Winding-free even-odd test; ``inflate`` grows the polygon by an
        approximate offset (per-edge outward shift, fine for small radii)."""
        if inflate > 0:
            c = poly.mean(axis=0)
            radial = poly - c
            poly = poly + radial / (np.linalg.norm(radial, axis=1,
                                                   keepdims=True) + _EPS) * inflate
        x, y = pt[0], pt[1]
        inside = False
        n = poly.shape[0]
        for k in range(n):
            x0, y0 = poly[k]
            x1, y1 = poly[(k + 1) % n]
            if (y0 > y) != (y1 > y):
                xin = (x1 - x0) * (y - y0) / (y1 - y0 + _EPS) + x0
                if x < xin:
                    inside = not inside
        return inside

    def height_at(self, x: float, y: float) -> float:
        """Roof height if (x, y) is inside a footprint, else 0.0."""
        boxes = self._ensure_bboxes()
        if boxes.shape[0] == 0:
            return 0.0
        near = (x >= boxes[:, 0]) & (x <= boxes[:, 2]) \
             & (y >= boxes[:, 1]) & (y <= boxes[:, 3])
        for i in np.flatnonzero(near):
            if self._point_in_poly(np.array([x, y]), self.footprints[i]):
                return float(self.heights[i])
        return 0.0

    def mesh(self) -> tuple[np.ndarray, np.ndarray]:
        """(V, 3) vertices + (F, 3) triangle indices for rendering."""
        mesh = self._ensure_mesh()
        if mesh.tris.shape[0] == 0:
            return np.zeros((0, 3)), np.zeros((0, 3), dtype=int)
        verts = mesh.tris.reshape(-1, 3)
        faces = np.arange(verts.shape[0]).reshape(-1, 3)
        return verts, faces
