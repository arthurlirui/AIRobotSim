"""
Tests for Phase 4: the CG map-processing family and city-level RL
signal control.

Run:  python -m tests.test_phase4
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from core.gaussian_splat_env import GaussianSplatEnv, GaussianSplat  # noqa: E402
from simlab.registry import registry  # noqa: E402
from algorithms.map_processing import (  # noqa: E402
    GaussianSegmenter, DynamicFilter, GaussianMeshExtractor,
    RoadMarkingExtractor,
)
from rl.city_envs import (  # noqa: E402
    CitySignalEnv, train_signal_policy, fixed_cycle_reward,
)


def _synthetic_city() -> GaussianSplatEnv:
    """
    A tiny reconstruction-style scene:

    * grey ground plane splats (flat, low),
    * an elevated grey building block,
    * a few green vegetation splats,
    * a white dashed marking line on the ground,
    * one semi-transparent isolated blob (a dynamic ghost).
    """
    splats = []
    # ground: 6×6 grey plane at z=0
    for i in range(6):
        for j in range(6):
            splats.append(GaussianSplat(
                position=np.array([i * 1.0, j * 1.0, 0.0]),
                scale=np.array([0.6, 0.6, 0.05]),
                rotation=np.eye(3), opacity=0.95,
                color=np.array([0.5, 0.5, 0.52])))
    # building: elevated grey block
    for k in range(3):
        splats.append(GaussianSplat(
            position=np.array([2.0, 2.0, 1.0 + k * 0.8]),
            scale=np.array([0.8, 0.8, 0.3]),
            rotation=np.eye(3), opacity=0.98,
            color=np.array([0.6, 0.6, 0.62])))
    # vegetation: green splats near the ground
    for k in range(4):
        splats.append(GaussianSplat(
            position=np.array([4.5, 1.0 + k * 0.4, 0.4]),
            scale=np.array([0.3, 0.3, 0.3]),
            rotation=np.eye(3), opacity=0.9,
            color=np.array([0.2, 0.6, 0.2])))
    # white dashed road marking along y at x=5
    for k in range(5):
        splats.append(GaussianSplat(
            position=np.array([5.0, 0.5 + k * 1.0, 0.02]),
            scale=np.array([0.25, 0.4, 0.02]),
            rotation=np.eye(3), opacity=0.95,
            color=np.array([0.9, 0.9, 0.9])))
    # dynamic ghost: isolated, semi-transparent
    splats.append(GaussianSplat(
        position=np.array([8.0, 8.0, 1.5]),
        scale=np.array([0.2, 0.2, 0.2]),
        rotation=np.eye(3), opacity=0.2,
        color=np.array([0.5, 0.3, 0.3])))
    return GaussianSplatEnv(splats=splats, ground_level=0.0)


def test_registry_lists_mapproc():
    names = [n for _, n in registry.list("mapproc")]
    for name in ("gs_segment", "dynamic_filter", "gs_mesh", "road_marking"):
        assert name in names, f"{name} not registered"
    print("  [1] mapproc family registered:", names)


def test_gaussian_segmenter():
    env = _synthetic_city()
    seg = GaussianSegmenter()
    out = seg.process(env)
    counts = out["counts"]
    labels = out["labels"]
    assert counts["ground"] == 41, counts          # 36 plane + 5 markings
    assert counts["building"] == 3, counts         # elevated block
    assert counts["vegetation"] == 4, counts       # green splats
    assert counts["dynamic"] == 1, counts          # the ghost
    assert labels.count("ground") == 41
    print(f"  [2] GaussianSegmenter: {counts}")


def test_dynamic_filter():
    env = _synthetic_city()
    filt = DynamicFilter()
    n_before = len(env.splats)
    out = filt.process(env)
    assert out["n_removed"] == 1, out              # the ghost
    assert out["n_static"] == n_before - 1
    assert len(env.splats) == n_before - 1
    # the removed splat is the isolated low-opacity one
    assert np.allclose(out["removed_positions"][0], [8.0, 8.0, 1.5])
    # idempotent on the static base
    out2 = filt.process(env)
    assert out2["n_removed"] == 0
    print(f"  [3] DynamicFilter: removed {out['n_removed']} ghost, "
          f"static base {out['n_static']}")


def test_mesh_extractor():
    env = _synthetic_city()
    mesh = GaussianMeshExtractor().process(env, cell_size=1.0)
    verts, faces = mesh["vertices"], mesh["faces"]
    ny, nx = mesh["grid_height"].shape
    assert verts.shape[0] == ny * nx                   # one vertex per cell
    assert faces.shape[0] == 2 * (ny - 1) * (nx - 1)   # 2 triangles per quad
    assert nx == 8 and ny == 8                         # scene spans 0..8 m
    # the building column's cell is elevated
    heights = mesh["grid_height"]
    assert np.nanmax(heights[np.isfinite(heights)]) > 2.0
    # ground cells stay at ground level
    center = heights[2, 5]                            # y≈2, x≈5 cell
    assert np.isclose(center, 0.02, atol=0.05)
    print(f"  [4] GaussianMeshExtractor: {verts.shape[0]} verts / "
          f"{faces.shape[0]} faces, max height "
          f"{np.nanmax(heights[np.isfinite(heights)]):.1f} m")


def test_road_marking_extractor():
    env = _synthetic_city()
    out = RoadMarkingExtractor().process(env)
    markings = out["markings"]
    assert out["n_bright"] == 5                       # the 5 white splats
    assert len(markings) >= 1
    line = markings[0]
    assert line["n_points"] == 5
    # the line runs along y at x = 5
    pts = np.array(line["polyline"])
    assert np.allclose(pts[:, 0], 5.0, atol=0.1)
    assert line["length"] > 3.0
    print(f"  [5] RoadMarkingExtractor: {len(markings)} marking, "
          f"length {line['length']:.1f} m along y at x=5")


def test_city_signal_rl():
    """REINFORCE-trained signals beat the fixed cycle on the same demand."""
    env = CitySignalEnv(n_intersections=3, seed=0)
    policy, history = train_signal_policy(env, iterations=120, seed=0)
    # evaluate greedily on fresh episodes
    evals = []
    for ep in range(10):
        obs = env.reset()
        total, done = 0.0, False
        while not done:
            actions = [policy.act(obs[i * 8:(i + 1) * 8], greedy=True)
                       for i in range(env.n)]
            obs, r, term, trunc, _ = env.step(actions)
            total += r
            done = term or trunc
        evals.append(total / env.horizon)
    rl_score = float(np.mean(evals))
    fixed_score = fixed_cycle_reward(env)
    assert rl_score > fixed_score, \
        (f"RL {rl_score:.2f} must beat fixed cycle {fixed_score:.2f}")
    # training curve improves (late > early)
    assert np.mean(history[-10:]) > np.mean(history[:10])
    print(f"  [6] city RL: greedy policy {rl_score:.2f} vs fixed "
          f"{fixed_score:.2f} reward/step "
          f"({(rl_score - fixed_score) / abs(fixed_score):.0%} better); "
          f"training {np.mean(history[:10]):.2f} → "
          f"{np.mean(history[-10:]):.2f}")


def test_carla_fallback():
    """Without the carla package the coupler degrades informatively."""
    from citylab.carla_coupler import CarlaCoupler, create_layered_coupler
    if CarlaCoupler.package_available():
        # carla importable in this interpreter: probe the server instead
        avail = CarlaCoupler.available(timeout_s=2.0)
        print(f"  [7] carla package present, server reachable: {avail}")
        return
    assert CarlaCoupler.available() is False
    try:
        CarlaCoupler().setup(n_agents=2)
        raised = False
    except ModuleNotFoundError as e:
        raised = "carla" in str(e)
    assert raised, "missing-package error must mention carla"
    # layered factory falls through to the built-in flow
    coupler = create_layered_coupler()
    assert isinstance(coupler, type(create_layered_coupler(prefer="builtin")))
    print("  [7] CARLA coupler: informative degradation + layered fallback")


def run():
    test_registry_lists_mapproc()
    test_gaussian_segmenter()
    test_dynamic_filter()
    test_mesh_extractor()
    test_road_marking_extractor()
    test_city_signal_rl()
    test_carla_fallback()
    print("[OK] phase4: map processing / city RL / carla fallback")


if __name__ == "__main__":
    run()
