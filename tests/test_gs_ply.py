"""
Test: 3DGS PLY loader — parse a synthetic standard-format PLY, load it as
GaussianSplats and verify the spatial queries behave like the procedural
environments (ground height, ray-cast hit vs. free control pair, up-axis
remap).
"""

import os
import struct
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from core.gs_ply import (
    load_splats_from_ply,
    env_from_ply,
    quat_to_rot,
    read_3dgs_ply,
)

# Standard 3DGS PLY property order (INRIA trainer output).
_PROPS = ["x", "y", "z", "nx", "ny", "nz", "f_dc_0", "f_dc_1", "f_dc_2",
          "opacity", "scale_0", "scale_1", "scale_2",
          "rot_0", "rot_1", "rot_2", "rot_3"]


def _write_3dgs_ply(path, positions, scales, opacities,
                    colors=None, up_axis=2):
    """Write a minimal but standard-compliant 3DGS PLY.

    ``up_axis`` selects which output axis holds "height": 2 → z-up data,
    1 → y-up data (Colmap-style). Gaussians are small isotropic blobs with
    the per-vertex semi-axes given by ``scales``.
    """
    n = len(positions)
    colors = colors if colors is not None else np.full((n, 3), 0.3)
    with open(path, "wb") as f:
        f.write(b"ply\n")
        f.write(b"format binary_little_endian 1.0\n")
        f.write(f"element vertex {n}\n".encode())
        for p in _PROPS:
            f.write(f"property float {p}\n".encode())
        f.write(b"end_header\n")
        identity_quat = np.tile([1.0, 0.0, 0.0, 0.0], (n, 1))
        log_scale = np.log(np.asarray(scales, dtype=np.float64))
        opacity_logit = np.log(opacities / (1.0 - opacities))
        cols = []
        for i, p in enumerate(positions):
            row = np.concatenate([
                p, [0.0, 0.0, 0.0],
                (colors[i] - 0.5) / 0.2820948,
                [opacity_logit[i]], log_scale[i], identity_quat[i],
            ])
            cols.append(row.astype(np.float32))
        data = np.stack(cols)
        # permute only the position columns for the requested up-axis
        # convention (exact here: isotropic scales + identity quaternions).
        # 合成数据必须用 loader remap 的**逆置换**：loader 对 up≠2 用
        # 偶置换 perm = [(up+1)%3, (up+2)%3, up]（保手性；旧的
        # [非up轴, up] 在 up=1 时是奇置换，会把场景镜像）。
        if up_axis != 2:
            loader_perm = [(up_axis + 1) % 3, (up_axis + 2) % 3, up_axis]
            inv = [0, 0, 0]
            for i, p in enumerate(loader_perm):
                inv[p] = i
            data[:, :3] = data[:, inv]
        f.write(data.tobytes())


def _ground_and_wall_scene(grid=6, spacing=0.5, wall_x=2.0):
    """Ground plane (z=0) plus a wall of gaussians at x=wall_x, z≈1."""
    pos = []
    for xi in range(grid):
        for yi in range(grid):
            pos.append([(xi - grid / 2) * spacing,
                        (yi - grid / 2) * spacing, 0.0])
    for zi in range(4):                      # wall: 4 tall, spans y
        for yi in range(grid):
            pos.append([wall_x, (yi - grid / 2) * spacing,
                        0.25 + zi * 0.5])
    pos = np.array(pos)
    scales = np.full((len(pos), 3), 0.15)
    opacities = np.full(len(pos), 0.9)
    return pos, scales, opacities


def test_parse_roundtrip():
    """read_3dgs_ply returns the raw rows and a usable property index."""
    pos, scales, opacities = _ground_and_wall_scene()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "scene.ply")
        _write_3dgs_ply(path, pos, scales, opacities)
        data, idx = read_3dgs_ply(path)
        assert data.shape[0] == len(pos), "vertex count mismatch"
        assert idx["x"] == 0 and idx["rot_3"] == 16
        assert np.allclose(data[:, 0], pos[:, 0], atol=1e-4)
    print(f"  [PASS] PLY parse roundtrip ({len(pos)} vertices)")


def test_load_and_height():
    """Loaded env reports the ground height written into the PLY."""
    pos, scales, opacities = _ground_and_wall_scene()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "scene.ply")
        _write_3dgs_ply(path, pos, scales, opacities)
        env = env_from_ply(path, opacity_min=0.3)
    assert len(env.splats) == len(pos), "all splats should survive filter"
    h = env.height_at(0.0, 0.0)
    assert abs(h) < 0.2, f"ground height should be ~0, got {h}"
    print(f"  [PASS] Loaded ground height query: {h:+.3f}")


def test_ray_cast_control_pair():
    """Ray toward the wall hits; the opposite direction is free.

    Forced control pair: the same origin, two mirrored directions — one
    must return a finite hit, the other must not.
    """
    pos, scales, opacities = _ground_and_wall_scene()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "scene.ply")
        _write_3dgs_ply(path, pos, scales, opacities)
        env = env_from_ply(path, opacity_min=0.3)
    origin = np.array([0.0, 0.0, 0.5])
    t_hit = env.ray_cast(origin, np.array([1.0, 0.0, 0.0]), max_dist=10.0)
    t_free = env.ray_cast(origin, np.array([-1.0, 0.0, 0.0]), max_dist=10.0)
    hit_ok = t_hit is not None and np.isfinite(t_hit) and 1.0 < t_hit < 3.0
    free_ok = t_free is None or not np.isfinite(t_free)
    assert hit_ok, f"ray toward wall should hit near 2 m, got {t_hit}"
    assert free_ok, f"ray away from wall should be free, got {t_free}"
    print(f"  [PASS] Ray-cast control pair: hit {t_hit:.2f} m vs free")


def test_up_axis_remap():
    """y-up (Colmap-style) data is remapped so the env is z-up."""
    pos, scales, opacities = _ground_and_wall_scene()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "scene_yup.ply")
        _write_3dgs_ply(path, pos, scales, opacities, up_axis=1)
        env = env_from_ply(path, opacity_min=0.3)   # auto up-axis
    h = env.height_at(0.0, 0.0)
    assert abs(h) < 0.2, f"y-up scene should be remapped to z-up, h={h}"
    t_hit = env.ray_cast(np.array([0.0, 0.0, 0.5]),
                         np.array([1.0, 0.0, 0.0]), max_dist=10.0)
    assert t_hit is not None and np.isfinite(t_hit), "wall lost in remap"
    print(f"  [PASS] y-up → z-up remap (h={h:+.3f}, wall hit {t_hit:.2f} m)")


def test_opacity_filter_and_cap():
    """Low-opacity splats are dropped; max_splats caps the count."""
    pos, scales, opacities = _ground_and_wall_scene()
    opacities = np.linspace(0.05, 0.95, len(pos))   # varying opacity
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "scene.ply")
        _write_3dgs_ply(path, pos, scales, opacities)
        splats = load_splats_from_ply(path, opacity_min=0.5)
        assert len(splats) < len(pos), "low-opacity splats should be dropped"
        capped = load_splats_from_ply(path, opacity_min=0.0, max_splats=10)
        assert len(capped) == 10, f"cap should keep 10, got {len(capped)}"
    print(f"  [PASS] Opacity filter ({len(pos)}→{len(splats)}) and cap (10)")


def test_quat_to_rot_identity():
    """Identity quaternion maps to the identity rotation."""
    R = quat_to_rot(np.array([[1.0, 0.0, 0.0, 0.0]]))
    assert np.allclose(R[0], np.eye(3), atol=1e-9)
    print("  [PASS] Quaternion → rotation identity")


def run():
    print("GS PLY Loader")
    print("-" * 40)
    test_parse_roundtrip()
    test_load_and_height()
    test_ray_cast_control_pair()
    test_up_axis_remap()
    test_opacity_filter_and_cap()
    test_quat_to_rot_identity()
    print("-" * 40)
    print("All GS PLY loader tests passed.\n")


if __name__ == "__main__":
    run()
