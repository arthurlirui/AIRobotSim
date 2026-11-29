"""
3D Gaussian Splatting (3DGS) environment representation.

A 3DGS scene is a collection of Gaussians, each defined by:
  - position  (mean)       : (3,)
  - scale     (3D ellipsoid): (3,)
  - rotation  (quaternion)  : (4,)  [w, x, y, z]
  - opacity                 : float
  - color (SH or RGB)       : (3,)

For robot simulation we don't render the splats (that requires a rasterizer);
instead we use the Gaussian ellipsoids as a **volumetric occupancy model** for:
  - terrain height queries (projection onto ground plane)
  - collision detection (robot foot/body vs. Gaussians)
  - surface normal estimation

If no real .ply 3DGS file is available, we generate a synthetic procedural
terrain scene so the full pipeline can be tested end-to-end.
"""

from __future__ import annotations

import numpy as np
from dataclasses import dataclass, field
from typing import Optional

from .math_utils import Transform, euler_to_matrix


@dataclass
class GaussianSplat:
    """A single 3D Gaussian primitive."""
    position: np.ndarray   # (3,)
    scale: np.ndarray      # (3,) — semi-axes of the ellipsoid
    rotation: np.ndarray   # (3,3) — rotation matrix
    opacity: float
    color: np.ndarray = field(default_factory=lambda: np.ones(3))

    def covariance(self) -> np.ndarray:
        """3x3 covariance matrix: Σ = R diag(s²) Rᵀ."""
        S = np.diag(self.scale ** 2)
        return self.rotation @ S @ self.rotation.T

    def contains_point(self, point: np.ndarray, n_sigma: float = 2.0) -> bool:
        """Check if a point is inside the n-sigma ellipsoid."""
        d = point - self.position
        Sigma_inv = np.linalg.inv(self.covariance() + 1e-9 * np.eye(3))
        mahala = d @ Sigma_inv @ d
        return mahala <= n_sigma ** 2


class GaussianSplatEnv:
    """
    3DGS environment for robot simulation.

    Stores a set of Gaussian splats and provides spatial queries:
      - height_at(x, y)  → ground elevation
      - normal_at(x, y)  → surface normal
      - collision(point) → list of splats overlapping a point
      - ray_cast(origin, dir) → first hit distance
    """

    def __init__(self, splats: Optional[list[GaussianSplat]] = None,
                 ground_level: float = 0.0):
        self.splats: list[GaussianSplat] = splats or []
        self.ground_level = ground_level
        # Build a spatial hash for fast queries (grid-based)
        self._grid: dict[tuple[int, int, int], list[int]] = {}
        # XY-column index (vertical footprints) for ground queries —
        # height_at/normal_at must see the full vertical column, not a
        # fixed ±2.5 m absolute window (which fails on elevated scenes).
        self._columns: dict[tuple[int, int], list[int]] = {}
        self._grid_cell = 0.5  # meters
        # 每轴最大索引跨度：城市级大 splat 的 2σ 范围可能覆盖数百格，
        # 上限防止索引爆炸（被截断的极端 splat 由 Batch D 向量化覆盖）。
        self._max_index_span = 8
        if self.splats:
            self._rebuild_grid()

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    def add_splat(self, splat: GaussianSplat):
        self.splats.append(splat)
        self._index_splat(len(self.splats) - 1, splat)

    def move_splat(self, idx: int, new_position: np.ndarray) -> None:
        """Move a splat and keep the spatial indexes valid.

        直接改 ``splat.position`` 会让哈希里的旧格索引全部失效（审查
        M4）；本方法标记索引脏并在下次查询前整体重建。
        """
        self.splats[idx].position = np.asarray(new_position, dtype=float)
        self._grid_dirty = True

    def _rebuild_grid(self):
        self._grid.clear()
        self._columns.clear()
        for i, s in enumerate(self.splats):
            self._index_splat(i, s)
        self._grid_dirty = False

    def _ensure_index(self):
        if getattr(self, "_grid_dirty", False):
            self._rebuild_grid()

    def _index_splat(self, idx: int, splat: GaussianSplat):
        # Index every cell the splat's 2σ ellipsoid touches, not just the
        # center ±1 cell: real reconstructions carry splats with half-axes
        # from millimetres to metres, and a fixed ±1-cell window silently
        # missed collisions with anything larger than ~0.25 m (审查 H1).
        span = np.minimum(
            np.abs(splat.scale) * 2.0 / self._grid_cell,
            self._max_index_span)
        c = np.floor(splat.position / self._grid_cell)
        lo = c - np.maximum(np.floor(span), 1.0)
        hi = c + np.maximum(np.floor(span), 1.0)
        for ix in range(int(lo[0]), int(hi[0]) + 1):
            for iy in range(int(lo[1]), int(hi[1]) + 1):
                for iz in range(int(lo[2]), int(hi[2]) + 1):
                    self._grid.setdefault((ix, iy, iz), []).append(idx)
                # XY 列索引（高度/法向查询用），水平范围与上同
                self._columns.setdefault((ix, iy), []).append(idx)

    # ------------------------------------------------------------------
    # Spatial queries
    # ------------------------------------------------------------------

    def _nearby_indices(self, point: np.ndarray) -> list[int]:
        self._ensure_index()
        c = np.floor(np.asarray(point, dtype=float) / self._grid_cell)
        return self._grid.get((int(c[0]), int(c[1]), int(c[2])), [])

    def _column_indices(self, x: float, y: float) -> list[int]:
        self._ensure_index()
        cx = int(np.floor(x / self._grid_cell))
        cy = int(np.floor(y / self._grid_cell))
        return self._columns.get((cx, cy), [])

    def height_at(self, x: float, y: float) -> float:
        """
        Estimate ground height at (x, y) by finding the highest splat
        whose horizontal projection covers (x, y) and whose center is
        below a reasonable height threshold.

        Falls back to ground_level if no splat found. The vertical search
        covers the whole column via ``_columns`` (absolute ±2.5 m windows
        fail on elevated scenes — review H2); the "ground" ceiling is
        relative to ``ground_level`` so scenes built at non-zero elevation
        work (绝对 3.0 m 上限会把抬升后的地面全部排除).
        """
        best_z = self.ground_level
        ceiling = self.ground_level + 3.0
        for idx in self._column_indices(x, y):
            s = self.splats[idx]
            # Project splat onto XY plane
            dx = x - s.position[0]
            dy = y - s.position[1]
            # Approximate horizontal extent
            horiz_scale = max(s.scale[0], s.scale[1])
            if dx * dx + dy * dy <= (horiz_scale * 2) ** 2:
                # This splat is under (x, y); use its top as height
                top_z = s.position[2] + s.scale[2]
                if top_z > best_z and s.position[2] < ceiling:
                    best_z = top_z
        return best_z

    def normal_at(self, x: float, y: float) -> np.ndarray:
        """
        Estimate surface normal at (x, y) using local splat orientations.
        """
        candidates: set[int] = set(self._column_indices(x, y))

        if not candidates:
            return np.array([0.0, 0.0, 1.0])

        normals = []
        weights = []
        for idx in candidates:
            s = self.splats[idx]
            dx = x - s.position[0]
            dy = y - s.position[1]
            d2 = dx * dx + dy * dy
            if d2 < 1e-6:
                continue
            horiz_scale = max(s.scale[0], s.scale[1])
            if d2 <= (horiz_scale * 2) ** 2:
                # The splat's local Z axis (3rd column of rotation)
                n = s.rotation[:, 2]
                if n[2] < 0:
                    n = -n  # ensure pointing up
                normals.append(n)
                weights.append(1.0 / (d2 + 1e-6))

        if not normals:
            return np.array([0.0, 0.0, 1.0])

        weights = np.array(weights)
        normals = np.array(normals)
        avg = (normals * weights[:, None]).sum(axis=0)
        norm = np.linalg.norm(avg)
        if norm < 1e-9:
            return np.array([0.0, 0.0, 1.0])
        return avg / norm

    def collision(self, point: np.ndarray, radius: float = 0.1) -> list[int]:
        """Return indices of splats that collide with a sphere at *point*.

        单遍历取两判据的并集：旋转感知的 2σ Mahalanobis 椭球，或逐轴
        (半轴 + radius) 的各向异性距离判定（扁地面 splat 只在其真实
        薄板附近碰撞）。旧实现第一段有命中时跳过第二段且两段阈值
        不一致，混合命中时会漏报（审查 H6）。
        """
        results = []
        point = np.asarray(point, dtype=float)
        for idx in self._nearby_indices(point):
            s = self.splats[idx]
            if s.contains_point(point, n_sigma=2.0):
                results.append(idx)
                continue
            denom = np.maximum(s.scale, 1e-6) + radius
            d = np.linalg.norm((point - s.position) / denom)
            if d <= 1.0:
                results.append(idx)
        return results

    def ray_cast(self, origin: np.ndarray, direction: np.ndarray,
                 max_dist: float = 10.0) -> Optional[float]:
        """
        Simple ray cast: march along the ray and check splat containment.
        Returns the distance to the first hit, or None.

        步进探测使用 radius=0 的精确判定：默认 radius=0.1 会把命中距离
        系统性提前约 5–10 cm（审查 M1）。
        """
        direction = direction / (np.linalg.norm(direction) + 1e-12)
        step = 0.05
        t = 0.0
        while t < max_dist:
            p = origin + direction * t
            if self.collision(p, radius=0.0):
                return t
            t += step
        return None

    # ------------------------------------------------------------------
    # Procedural scene generation (for testing without real 3DGS data)
    # ------------------------------------------------------------------

    @classmethod
    def create_terrain(cls, size: float = 10.0, resolution: int = 20,
                       roughness: float = 0.15, seed: int = 42) -> "GaussianSplatEnv":
        """
        Generate a procedural terrain scene with rolling hills, suitable for
        testing robot locomotion. Each terrain patch is represented as a flat
        Gaussian splat.
        """
        rng = np.random.default_rng(seed)
        splats: list[GaussianSplat] = []
        step = size / resolution

        for i in range(resolution):
            for j in range(resolution):
                x = (i + 0.5) * step - size / 2
                y = (j + 0.5) * step - size / 2
                # Heightmap: sum of sinusoids + noise
                z = (0.5 * np.sin(0.5 * x) * np.cos(0.5 * y)
                     + 0.3 * np.sin(1.2 * x + 0.3) * np.cos(1.1 * y)
                     + rng.normal(0, roughness))
                # Estimate local normal from height gradient
                h_x = 0.5 * 0.5 * np.cos(0.5 * x) * np.cos(0.5 * y) + 0.3 * 1.2 * np.cos(1.2 * x + 0.3) * np.cos(1.1 * y)
                h_y = -0.5 * np.sin(0.5 * x) * 0.5 * np.sin(0.5 * y) - 0.3 * np.sin(1.2 * x + 0.3) * 1.1 * np.sin(1.1 * y)
                # Normal = (-dh/dx, -dh/dy, 1) normalized
                n = np.array([-h_x, -h_y, 1.0])
                n = n / (np.linalg.norm(n) + 1e-12)

                # Build rotation matrix with Z axis = normal
                # Use a simple method: align Z to normal
                up = np.array([0, 0, 1])
                if np.abs(np.dot(n, up)) > 0.999:
                    R = np.eye(3)
                else:
                    axis = np.cross(up, n)
                    axis = axis / (np.linalg.norm(axis) + 1e-12)
                    angle = np.arccos(np.clip(np.dot(up, n), -1, 1))
                    from .math_utils import rot_axis_angle
                    R = rot_axis_angle(axis, angle)

                splat = GaussianSplat(
                    position=np.array([x, y, z]),
                    scale=np.array([step * 0.7, step * 0.7, 0.05]),
                    rotation=R,
                    opacity=0.9,
                    color=np.array([0.3, 0.6, 0.2]),
                )
                splats.append(splat)

        env = cls(splats=splats, ground_level=0.0)
        return env

    @classmethod
    def create_flat_ground(cls, size: float = 10.0,
                           resolution: int = 10) -> "GaussianSplatEnv":
        """Flat ground plane — simplest test scene."""
        splats: list[GaussianSplat] = []
        step = size / resolution
        for i in range(resolution):
            for j in range(resolution):
                x = (i + 0.5) * step - size / 2
                y = (j + 0.5) * step - size / 2
                splats.append(GaussianSplat(
                    position=np.array([x, y, 0.0]),
                    scale=np.array([step * 0.7, step * 0.7, 0.02]),
                    rotation=np.eye(3),
                    opacity=0.9,
                    color=np.array([0.4, 0.4, 0.4]),
                ))
        return cls(splats=splats)

    @classmethod
    def create_stairs(cls, n_steps: int = 5, step_h: float = 0.15,
                      step_w: float = 0.4) -> "GaussianSplatEnv":
        """Staircase scene for testing climbing."""
        splats: list[GaussianSplat] = []
        for i in range(n_steps):
            z = i * step_h
            x_center = i * step_w
            # Each step is a slab
            for px in np.arange(x_center - step_w / 2, x_center + step_w / 2, 0.15):
                for py in np.arange(-1.0, 1.0, 0.15):
                    splats.append(GaussianSplat(
                        position=np.array([px, py, z]),
                        scale=np.array([0.08, 0.08, 0.02]),
                        rotation=np.eye(3),
                        opacity=0.95,
                        color=np.array([0.6, 0.5, 0.3]),
                    ))
        # Add ground before the stairs
        for px in np.arange(-3.0, -step_w / 2, 0.2):
            for py in np.arange(-1.0, 1.0, 0.2):
                splats.append(GaussianSplat(
                    position=np.array([px, py, 0.0]),
                    scale=np.array([0.1, 0.1, 0.02]),
                    rotation=np.eye(3),
                    opacity=0.9,
                    color=np.array([0.4, 0.4, 0.4]),
                ))
        return cls(splats=splats, ground_level=0.0)

    def stats(self) -> dict:
        """Return summary statistics about the environment."""
        positions = np.array([s.position for s in self.splats])
        return {
            "num_splats": len(self.splats),
            "bounds_min": positions.min(axis=0) if len(positions) else np.zeros(3),
            "bounds_max": positions.max(axis=0) if len(positions) else np.zeros(3),
            "grid_cells": len(self._grid),
        }

    def __repr__(self):
        return f"GaussianSplatEnv({len(self.splats)} splats)"
