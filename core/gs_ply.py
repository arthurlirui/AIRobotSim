"""
Load standard 3D Gaussian Splatting PLY files into :class:`GaussianSplatEnv`.

A "standard 3DGS PLY" is the binary_little_endian point cloud written by the
original INRIA 3DGS trainer and most downstream tools (gsplat, Nerfstudio,
Postshot, Luma, Polycam, …): per vertex it stores position, normals, the
zeroth-order spherical-harmonics colour ``f_dc_*``, ``opacity`` and the
Gaussian shape parameters ``scale_*`` (log-space semi-axes) and ``rot_*``
(quaternion, w-first). Higher-order SH coefficients are ignored — the
environment only needs geometry, opacity and base colour.

This turns real-world reconstructions into simulatable environments: the
loaded splats support the same spatial queries (height / collision /
ray_cast) as the procedurally generated ones.
"""

from __future__ import annotations

import os
from typing import Optional

import numpy as np

from .gaussian_splat_env import GaussianSplat, GaussianSplatEnv


def read_3dgs_ply(path: str) -> tuple[np.ndarray, dict[str, int]]:
    """Parse a binary 3DGS PLY into a raw ``(N, n_props)`` float array.

    Returns the raw data plus a mapping of property name → column index, so
    callers stay robust against property-order variations. Only
    ``binary_little_endian`` files are supported (the format every 3DGS
    trainer writes); ASCII PLY raises ``ValueError``.
    """
    with open(path, "rb") as f:
        fmt, n, props = None, 0, []
        while True:
            line = f.readline().decode("ascii", errors="ignore").strip()
            if not line:
                continue
            if line == "end_header":
                break
            tokens = line.split()
            if tokens[0] == "format":
                fmt = tokens[1]
            elif tokens[0] == "element" and tokens[1] == "vertex":
                n = int(tokens[2])
            elif tokens[0] == "property":
                props.append(tokens[-1])
        if fmt != "binary_little_endian":
            raise ValueError(
                f"unsupported PLY format {fmt!r} — expected "
                "binary_little_endian (standard 3DGS output)")
        required = {"x", "y", "z", "opacity", "scale_0", "rot_0"}
        missing = required - set(props)
        if missing:
            raise ValueError(f"not a 3DGS PLY: missing {sorted(missing)}")
        data = np.fromfile(f, dtype=np.float32,
                           count=n * len(props)).reshape(n, len(props))
    return data, {p: i for i, p in enumerate(props)}


def quat_to_rot(q: np.ndarray) -> np.ndarray:
    """Convert ``(N, 4)`` w-first quaternions to ``(N, 3, 3)`` rotations."""
    q = np.asarray(q, dtype=np.float64)
    w, x, y, z = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    R = np.empty((len(q), 3, 3))
    R[:, 0, 0] = 1 - 2 * (y * y + z * z)
    R[:, 0, 1] = 2 * (x * y - w * z)
    R[:, 0, 2] = 2 * (x * z + w * y)
    R[:, 1, 0] = 2 * (x * y + w * z)
    R[:, 1, 1] = 1 - 2 * (x * x + z * z)
    R[:, 1, 2] = 2 * (y * z - w * x)
    R[:, 2, 0] = 2 * (x * z - w * y)
    R[:, 2, 1] = 2 * (y * z + w * x)
    R[:, 2, 2] = 1 - 2 * (x * x + y * y)
    return R


def _pick_up_axis(xyz: np.ndarray) -> int:
    """Heuristic up-axis detection: the axis with the smallest extent.

    Outdoor reconstructions span far more horizontally than vertically, so
    the shortest bounding-box axis is gravity. For degenerate (flat) scenes
    any pick is fine — the caller can override with ``up_axis``.
    """
    ranges = xyz.max(axis=0) - xyz.min(axis=0)
    return int(np.argmin(ranges))


def load_splats_from_ply(
    path: str,
    opacity_min: float = 0.0,
    max_splats: Optional[int] = None,
    up_axis: Optional[int] = None,
    seed: int = 0,
) -> list[GaussianSplat]:
    """Load a 3DGS PLY as a list of :class:`GaussianSplat`.

    Args:
        path: PLY file path.
        opacity_min: drop splats whose (sigmoid) opacity is below this —
            real reconstructions carry a long tail of nearly transparent
            gaussians that contribute nothing to spatial queries.
        max_splats: if more splats remain after the opacity filter, keep a
            random subset of this size (keeps the env's Python-side spatial
            hash tractable for city-scale scenes).
        up_axis: which input axis is "up" (0/1/2). ``None`` auto-detects
            from the bounding box. Coordinates are permuted so the env is
            always Z-up.
        seed: RNG seed for the ``max_splats`` subsample.
    """
    data, idx = read_3dgs_ply(path)
    n = len(data)
    xyz = data[:, [idx["x"], idx["y"], idx["z"]]].astype(np.float64)
    scales = np.exp(data[:, [idx["scale_0"], idx["scale_1"],
                             idx["scale_2"]]].astype(np.float64))
    opacity = 1.0 / (1.0 + np.exp(-data[:, idx["opacity"]].astype(np.float64)))
    R = quat_to_rot(data[:, [idx["rot_0"], idx["rot_1"],
                             idx["rot_2"], idx["rot_3"]]])
    if "f_dc_0" in idx:
        f_dc = data[:, [idx["f_dc_0"], idx["f_dc_1"],
                        idx["f_dc_2"]]].astype(np.float64)
        colors = np.clip(0.5 + 0.2820948 * f_dc, 0.0, 1.0)
    else:
        colors = np.ones((n, 3))

    up = _pick_up_axis(xyz) if up_axis is None else up_axis
    if up != 2:
        # 偶置换（det=+1）把 up 轴换到末位：up=0 → [1,2,0]，up=1 →
        # [2,0,1]。此前 "[0,2,1]"（up=1）是奇置换，Y-up 场景会被镜像
        # 加载（左右手性翻转）。
        perm = [(up + 1) % 3, (up + 2) % 3, up]
        xyz = xyz[:, perm]
        scales = scales[:, perm]
        R = R[:, perm, :][:, :, perm]

    keep = opacity > opacity_min if opacity_min > 0.0 else np.ones(n, bool)
    if max_splats is not None and int(keep.sum()) > max_splats:
        sel = np.random.default_rng(seed).choice(
            np.flatnonzero(keep), max_splats, replace=False)
        keep = np.zeros(n, bool)
        keep[sel] = True
    xyz, scales, R = xyz[keep], scales[keep], R[keep]
    opacity, colors = opacity[keep], colors[keep]

    return [
        GaussianSplat(position=xyz[i], scale=scales[i], rotation=R[i],
                      opacity=float(opacity[i]), color=colors[i])
        for i in range(len(xyz))
    ]


def env_from_ply(path: str,
                 opacity_min: float = 0.0,
                 max_splats: Optional[int] = None,
                 up_axis: Optional[int] = None,
                 seed: int = 0) -> GaussianSplatEnv:
    """Build a :class:`GaussianSplatEnv` directly from a 3DGS PLY file.

    >>> env = env_from_ply("scene.ply", opacity_min=0.3, max_splats=500_000)
    >>> env.height_at(0.0, 0.0)
    """
    splats = load_splats_from_ply(path, opacity_min=opacity_min,
                                  max_splats=max_splats, up_axis=up_axis,
                                  seed=seed)
    return GaussianSplatEnv(splats=splats)


if __name__ == "__main__":  # pragma: no cover — manual smoke check
    import sys
    p = sys.argv[1] if len(sys.argv) > 1 else "scene.ply"
    print(f"loading {os.path.basename(p)} …")
    env = env_from_ply(p, opacity_min=0.3, max_splats=200_000)
    print(env)
    print(env.stats())
