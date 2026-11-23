"""
Block-partitioned 3DGS city (LoD-ready).

Each :class:`Block` wraps a complete :class:`~core.gaussian_splat_env.
GaussianSplatEnv` — zero changes to the existing block implementation — and
:class:`GaussianCity` routes point / ray queries to the block whose 2-D tile
contains them.  Rays are marched across tile boundaries in order, so a cast
that starts in one block can terminate in another.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from core.gaussian_splat_env import GaussianSplatEnv


@dataclass
class Block:
    """One tile of the city, owning a full GaussianSplatEnv."""
    id: str
    bounds: tuple[float, float, float, float]   # xmin, ymin, xmax, ymax
    env: GaussianSplatEnv
    lod: int = 1                                # 0 = coarsest

    def contains(self, x: float, y: float) -> bool:
        xmin, ymin, xmax, ymax = self.bounds
        return xmin <= x < xmax and ymin <= y < ymax

    def area(self) -> float:
        xmin, ymin, xmax, ymax = self.bounds
        return (xmax - xmin) * (ymax - ymin)


class GaussianCity:
    """Grid-indexed collection of blocks with merged spatial queries."""

    def __init__(self, tile_size: float = 200.0):
        self.tile_size = float(tile_size)
        self.blocks: dict[str, Block] = {}
        self._index: dict[tuple[int, int], Block] = {}

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    def _key(self, x: float, y: float) -> tuple[int, int]:
        return (int(np.floor(x / self.tile_size)),
                int(np.floor(y / self.tile_size)))

    def add_block(self, block: Block) -> None:
        self.blocks[block.id] = block
        xmin, ymin, xmax, ymax = block.bounds
        for i in range(int(np.floor(xmin / self.tile_size)),
                       int(np.ceil(xmax / self.tile_size))):
            for j in range(int(np.floor(ymin / self.tile_size)),
                           int(np.ceil(ymax / self.tile_size))):
                self._index[(i, j)] = block

    @classmethod
    def from_env(cls, env: GaussianSplatEnv,
                 center: tuple[float, float] = (0.0, 0.0),
                 size: float = 200.0, block_id: str = "b0") -> "GaussianCity":
        """Wrap a single existing env as a one-block city (upgrade path)."""
        city = cls(tile_size=size)
        cx, cy = center
        city.add_block(Block(block_id, (cx - size / 2, cy - size / 2,
                                        cx + size / 2, cy + size / 2), env))
        return city

    @classmethod
    def from_splats_grid(cls, splats_by_block: dict[str, list],
                         origins: dict[str, tuple[float, float]],
                         tile_size: float = 200.0,
                         ground_level: float = 0.0) -> "GaussianCity":
        """Build from per-block splat lists anchored at ENU origins."""
        from core.gaussian_splat_env import GaussianSplat
        city = cls(tile_size=tile_size)
        for bid, splats in splats_by_block.items():
            ox, oy = origins[bid]
            env = GaussianSplatEnv(ground_level=ground_level)
            for s in splats:
                env.add_splat(s)
            city.add_block(Block(bid, (ox, oy, ox + tile_size,
                                       oy + tile_size), env))
        return city

    # ------------------------------------------------------------------
    # Queries (mirror GaussianSplatEnv, merged across blocks)
    # ------------------------------------------------------------------

    def block_at(self, x: float, y: float) -> Optional[Block]:
        return self._index.get(self._key(x, y))

    def height_at(self, x: float, y: float) -> float:
        blk = self.block_at(x, y)
        return blk.env.height_at(x, y) if blk else 0.0

    def normal_at(self, x: float, y: float) -> np.ndarray:
        blk = self.block_at(x, y)
        if blk is None:
            return np.array([0.0, 0.0, 1.0])
        return blk.env.normal_at(x, y)

    def collision(self, point: np.ndarray, radius: float = 0.1) -> list[int]:
        blk = self.block_at(point[0], point[1])
        return blk.env.collision(point, radius) if blk else []

    def ray_cast(self, origin: np.ndarray, direction: np.ndarray,
                 max_dist: float = 10.0) -> Optional[float]:
        """
        March the ray block by block: cast inside the current block clipped
        to its exit distance, hop to the next block, repeat.
        """
        d = np.asarray(direction, dtype=float)
        d = d / (np.linalg.norm(d) + 1e-12)
        o = np.asarray(origin, dtype=float)
        if abs(d[0]) < 1e-12 and abs(d[1]) < 1e-12:
            # vertical ray — single block
            blk = self.block_at(o[0], o[1])
            return blk.env.ray_cast(o, d, max_dist) if blk else None
        t_traveled = 0.0
        for _ in range(len(self.blocks) + 2):
            blk = self.block_at(o[0], o[1])
            if blk is None:
                # step forward until we enter a block or run out
                t_traveled += min(self.tile_size, max_dist)
                if t_traveled >= max_dist:
                    return None
                o = o + d * min(self.tile_size, max_dist - t_traveled)
                continue
            t_exit = self._exit_distance(o, d, blk.bounds, max_dist - t_traveled)
            hit = blk.env.ray_cast(o, d, min(t_exit, max_dist - t_traveled))
            if hit is not None:
                return t_traveled + hit
            t_traveled += t_exit
            if t_traveled >= max_dist - 1e-9:
                return None
            o = o + d * (t_exit + 1e-6)
        return None

    @staticmethod
    def _exit_distance(o: np.ndarray, d: np.ndarray,
                       bounds: tuple[float, float, float, float],
                       t_max: float) -> float:
        """Distance until the ray leaves the block's 2-D tile."""
        xmin, ymin, xmax, ymax = bounds
        t = t_max
        for axis, lo, hi in ((0, xmin, xmax), (1, ymin, ymax)):
            if d[axis] > 1e-12:
                t = min(t, (hi - o[axis]) / d[axis])
            elif d[axis] < -1e-12:
                t = min(t, (lo - o[axis]) / d[axis])
        return max(float(t), 0.0)

    def stats(self) -> dict:
        return {
            "blocks": len(self.blocks),
            "tile_size": self.tile_size,
            "splats": sum(b.env.stats().get("n_splats", len(b.env.splats))
                          for b in self.blocks.values()),
        }
