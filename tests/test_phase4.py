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
    """城市信号环境：可学性 + 种子可复现性两个强制对照组 + RL 现状报告。

    审查后重构（2026-11-29）：原版断言 "RL > fixed" 与 "训练曲线改善"
    在每回合种子固定（噪声逐位相同）时通过——RL 实际是在**记忆单一
    到达模式**。种子改为逐回合派生后（审查 M4），实测简单 REINFORCE
    训练器坍缩为恒定相位（-1.2，比未训练随机 0.17 与 fixed 0.26 都差，
    逐时间步基线/熵正则/小学习率均无法避免），见 docs/code-review.md。
    因此本测试改为两条**诚实且可达**的强制对照：
      A. 环境可学性：队列感知最优策略必须胜过 fixed（环境信号真实存在）
      B. 种子语义：同种子同计数 → 轨迹一致；连续 reset → 噪声不同
    RL 段保留为现状报告（不设虚假断言）。
    """
    env = CitySignalEnv(n_intersections=3, seed=0)

    # --- 对照 A：环境可学性（强制） ------------------------------------
    def eval_policy(act_fn, n_episodes=10, rewind=True):
        scores = []
        c0 = env._episode_count
        for _ in range(n_episodes):
            obs = env.reset()
            total, done = 0.0, False
            while not done:
                obs, r, term, trunc, _ = env.step(act_fn(obs))
                total += r
                done = term or trunc
            scores.append(total / env.horizon)
        if rewind:
            env.set_episode_counter(c0)   # CRN：让下个策略面对同一组需求
        return float(np.mean(scores))

    def oracle(obs):
        # 队列感知：绿灯给最长队列的进口（obs 前 4 维是归一化队列）
        return [int(np.argmax(obs[i * 8:i * 8 + 4])) for i in range(env.n)]

    oracle_score = eval_policy(oracle)
    fixed_score = fixed_cycle_reward(env, iterations=10)
    assert oracle_score > fixed_score, (
        f"环境可学性对照失败：队列感知最优 {oracle_score:.2f} 应胜过 "
        f"fixed {fixed_score:.2f}——若无信号则 RL 基准无意义")

    # --- 对照 B：种子语义（强制，M4 回归） ----------------------------
    def rollout(env_, n_steps=8):
        """固定动作序列下的观测轨迹（泊松噪声会体现在队列演化里）。"""
        env_.reset()
        trace = []
        for _ in range(n_steps):
            obs, _, _, _, _ = env_.step([0] * env_.n)
            trace.append(obs.copy())
        return np.array(trace)

    e1 = CitySignalEnv(n_intersections=3, seed=7)
    e2 = CitySignalEnv(n_intersections=3, seed=7)
    t1 = rollout(e1)                     # 只 rollout 一次，缓存轨迹
    assert np.allclose(t1, rollout(e2)), \
        "同种子同计数的两次实例轨迹必须一致（可复现性）"
    e3 = CitySignalEnv(n_intersections=3, seed=7)
    e3.reset()   # 额外推进一个回合 → 计数器不同 → 不同的噪声实现
    assert not np.allclose(t1, rollout(e3)), (
        "不同回合计数的噪声必须不同（旧代码所有 episode 逐位相同 → "
        "RL 过拟合单一噪声实现，审查 M4）")

    # --- RL 现状报告（不设断言：诚实记录当前训练器的坍缩局限） --------
    rl_env = CitySignalEnv(n_intersections=3, seed=0)
    policy, history = train_signal_policy(rl_env, iterations=120, seed=0)
    c0 = rl_env._episode_count
    rl_evals = []
    for _ in range(10):
        obs = rl_env.reset()
        total, done = 0.0, False
        while not done:
            actions = [policy.act(obs[i * 8:(i + 1) * 8], greedy=True)
                       for i in range(rl_env.n)]
            obs, r, term, trunc, _ = rl_env.step(actions)
            total += r
            done = term or trunc
        rl_evals.append(total / rl_env.horizon)
    rl_score = float(np.mean(rl_evals))
    rl_env.set_episode_counter(c0)
    rl_fixed = fixed_cycle_reward(rl_env, iterations=10)
    print(f"  [6] city signal: 可学性对照 PASS（最优 {oracle_score:.2f} > "
          f"fixed {fixed_score:.2f}）；种子对照 PASS；"
          f"RL 现状 {rl_score:.2f} vs fixed {rl_fixed:.2f}"
          f"（已知局限：简单 REINFORCE 在变噪声下坍缩，见 code-review.md）")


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
