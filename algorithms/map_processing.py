"""
CG map-processing family (functional design §5.4), ``kind="mapproc"``.

The pipeline pieces that turn raw 3DGS reconstructions into a usable
city map — offline batch processors over the splat list of a
:class:`~core.gaussian_splat_env.GaussianSplatEnv`:

* :class:`GaussianSegmenter`   — semantic labels (ground / building /
                                  vegetation / dynamic) per splat.
* :class:`DynamicFilter`       — removes dynamic ghost residuals
                                  (low-opacity / isolated splats).
* :class:`GaussianMeshExtractor` — 2.5-D top-surface grid mesh for
                                  collision / navigation.
* :class:`RoadMarkingExtractor`  — bright ground markings → polyline
                                  centerlines (Lanelet2-ready geometry).

Registered in :data:`~simlab.registry.registry` under ``mapproc`` for
catalog discovery; their working API is the one-shot ``process(env)`` —
these are map-production tools, not per-tick algorithms, so ``step``
is a no-op that keeps the AlgorithmBase contract satisfied.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Optional

import numpy as np

from algorithms.base import AlgorithmBase, AlgorithmOutput
from simlab.registry import register

if TYPE_CHECKING:
    from core.gaussian_splat_env import GaussianSplatEnv


def _splat_arrays(env):
    """(positions, scales, opacities, colors) of the env's splats."""
    pos = np.array([s.position for s in env.splats]) \
        if env.splats else np.zeros((0, 3))
    scale = np.array([s.scale for s in env.splats]) \
        if env.splats else np.zeros((0, 3))
    opacity = np.array([s.opacity for s in env.splats]) \
        if env.splats else np.zeros(0)
    color = np.array([s.color for s in env.splats]) \
        if env.splats else np.zeros((0, 3))
    return pos, scale, opacity, color


@register("mapproc", "gs_segment")
class GaussianSegmenter(AlgorithmBase):
    """
    Per-splat semantic classification by geometry + appearance:

    * **dynamic**  — ghost residual candidates (low opacity),
    * **vegetation** — green-dominant colour (checked before ground:
      a green splat sitting low is a bush, not pavement),
    * **ground**   — low elevation + vertically thin,
    * **building** — everything else above ground.

    ``process(env)`` returns ``labels`` (list of str), ``centers`` and
    per-label counts.
    """
    kind = "mapproc"
    name = "gs_segment"

    #: classification thresholds
    GROUND_Z = 0.6
    GROUND_THIN = 0.35
    DYNAMIC_OPACITY = 0.35

    def setup(self, world=None, cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.GROUND_Z = float(self.cfg.get("ground_z", self.GROUND_Z))
        self.GROUND_THIN = float(self.cfg.get("ground_thin",
                                              self.GROUND_THIN))
        self.DYNAMIC_OPACITY = float(self.cfg.get("dynamic_opacity",
                                                  self.DYNAMIC_OPACITY))

    def process(self, env) -> dict:
        pos, scale, opacity, color = _splat_arrays(env)
        labels = []
        for i in range(pos.shape[0]):
            if opacity[i] < self.DYNAMIC_OPACITY:
                labels.append("dynamic")
            elif color[i, 1] > color[i, 0] + 0.08 and \
                    color[i, 1] > color[i, 2] + 0.08:
                labels.append("vegetation")
            elif pos[i, 2] < self.GROUND_Z and scale[i, 2] < self.GROUND_THIN:
                labels.append("ground")
            else:
                labels.append("building")
        counts = {k: labels.count(k)
                  for k in ("ground", "building", "vegetation", "dynamic")}
        return {"labels": labels, "centers": pos, "counts": counts}

    def step(self, world, observations: dict) -> AlgorithmOutput:
        return AlgorithmOutput()          # offline tool — see process()

    def metrics(self) -> dict:
        return {}


@register("mapproc", "dynamic_filter")
class DynamicFilter(AlgorithmBase):
    """
    Strip dynamic-scene ghosting from a reconstruction: a splat is
    **dynamic** when it is semi-transparent (view-inconsistent residue)
    or spatially isolated (a floater no neighbour supports), and is
    removed from the env in place.

    ``process(env)`` returns the removed indices and leaves the env
    holding the static base.
    """
    kind = "mapproc"
    name = "dynamic_filter"

    ISOLATION_RADIUS = 1.2
    DYNAMIC_OPACITY = 0.35

    def process(self, env) -> dict:
        pos, _, opacity, _ = _splat_arrays(env)
        n = pos.shape[0]
        removed = []
        for i in range(n):
            if opacity[i] < self.DYNAMIC_OPACITY:
                removed.append(i)
                continue
            d = np.linalg.norm(pos - pos[i], axis=1)
            # a splat with no neighbour inside the radius is a floater
            if np.sort(d)[1] > self.ISOLATION_RADIUS * 2:
                removed.append(i)
        keep = [i for i in range(n) if i not in set(removed)]
        static = [env.splats[i] for i in keep]
        removed_splats = [env.splats[i] for i in removed]
        env.splats = static
        env._rebuild_grid()
        return {"removed": removed, "n_removed": len(removed),
                "n_static": len(static), "removed_positions": pos[removed]
                if removed else np.zeros((0, 3)),
                "removed_splats": removed_splats}

    def step(self, world, observations: dict) -> AlgorithmOutput:
        return AlgorithmOutput()

    def metrics(self) -> dict:
        return {}


@register("mapproc", "gs_mesh")
class GaussianMeshExtractor(AlgorithmBase):
    """
    2.5-D top-surface mesh: splat centres are binned into a ground grid;
    every cell takes the highest splat as its surface.  The result is a
    watertight heightfield mesh (V, F) usable for collision and
    navigation queries where ellipsoid tests are too coarse.
    """
    kind = "mapproc"
    name = "gs_mesh"

    def process(self, env, cell_size: float = 1.0,
                bounds=None) -> dict:
        pos, _, _, _ = _splat_arrays(env)
        if pos.shape[0] == 0:
            return {"vertices": np.zeros((0, 3)),
                    "faces": np.zeros((0, 3), dtype=int)}
        if bounds is None:
            bounds = (float(pos[:, 0].min()), float(pos[:, 1].min()),
                      float(pos[:, 0].max()), float(pos[:, 1].max()))
        x0, y0, x1, y1 = bounds
        nx = max(int(np.ceil((x1 - x0) / cell_size)), 1)
        ny = max(int(np.ceil((y1 - y0) / cell_size)), 1)
        height = np.full((ny, nx), -np.inf)
        ix = np.clip(((pos[:, 0] - x0) / cell_size).astype(int), 0, nx - 1)
        iy = np.clip(((pos[:, 1] - y0) / cell_size).astype(int), 0, ny - 1)
        np.maximum.at(height, (iy, ix), pos[:, 2])

        verts, faces = [], []
        vid = lambda i, j: i * nx + j
        for i in range(ny):
            for j in range(nx):
                z = height[i, j]
                verts.append((x0 + (j + 0.5) * cell_size,
                              y0 + (i + 0.5) * cell_size,
                              0.0 if not np.isfinite(z) else z))
        for i in range(ny - 1):
            for j in range(nx - 1):
                a, b = vid(i, j), vid(i, j + 1)
                c, d = vid(i + 1, j), vid(i + 1, j + 1)
                faces.append((a, b, d))
                faces.append((a, d, c))
        return {"vertices": np.array(verts),
                "faces": np.array(faces, dtype=int),
                "grid_height": height}

    def step(self, world, observations: dict) -> AlgorithmOutput:
        return AlgorithmOutput()

    def metrics(self) -> dict:
        return {}


@register("mapproc", "road_marking")
class RoadMarkingExtractor(AlgorithmBase):
    """
    Lane / stop-line extraction: bright ground-level splats are
    clustered by proximity; each cluster becomes a polyline through its
    principal axis — the geometry a Lanelet2 vector map is drawn from.
    """
    kind = "mapproc"
    name = "road_marking"

    BRIGHT = 0.65
    GROUND_Z = 0.6
    CLUSTER_DIST = 1.5

    def process(self, env) -> dict:
        pos, _, _, color = _splat_arrays(env)
        if pos.shape[0] == 0:
            return {"markings": []}
        bright = (color.min(axis=1) > self.BRIGHT) & \
                 (pos[:, 2] < self.GROUND_Z)
        pts = pos[bright][:, :2]
        if pts.shape[0] == 0:
            return {"markings": [], "n_bright": 0}

        # proximity clustering (union-find)
        n = pts.shape[0]
        parent = list(range(n))

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a

        d2 = ((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1)
        for i in range(n):
            for j in range(i + 1, n):
                if d2[i, j] < self.CLUSTER_DIST ** 2:
                    parent[find(i)] = find(j)
        clusters: dict[int, list[int]] = {}
        for i in range(n):
            clusters.setdefault(find(i), []).append(i)

        markings = []
        for members in clusters.values():
            if len(members) < 3:
                continue
            c = pts[members]
            # principal axis via PCA of the cluster
            centered = c - c.mean(axis=0)
            _, _, Vt = np.linalg.svd(centered, full_matrices=False)
            axis = Vt[0]
            t = centered @ axis
            order = np.argsort(t)
            line = c[order]
            markings.append({
                "n_points": len(members),
                "polyline": [[float(p[0]), float(p[1])] for p in line],
                "length": float(np.linalg.norm(line[-1] - line[0])),
            })
        return {"markings": markings, "n_bright": int(bright.sum())}

    def step(self, world, observations: dict) -> AlgorithmOutput:
        return AlgorithmOutput()

    def metrics(self) -> dict:
        return {}
