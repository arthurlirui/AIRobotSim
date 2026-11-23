"""
Phase-4 screenshots: the CG map-processing pipeline and the city-level
signal RL training curve.

Run:  python -m tests.generate_phase4_screenshots
"""

import os
import sys

import numpy as np

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from core.gaussian_splat_env import GaussianSplatEnv, GaussianSplat  # noqa: E402
from algorithms.map_processing import (  # noqa: E402
    GaussianSegmenter, DynamicFilter, GaussianMeshExtractor,
    RoadMarkingExtractor,
)
from rl.city_envs import (  # noqa: E402
    CitySignalEnv, train_signal_policy, fixed_cycle_reward,
)

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")


def _synthetic_city() -> GaussianSplatEnv:
    """Reconstruction-style scene: ground, building, vegetation, white
    dashed marking and one semi-transparent dynamic ghost."""
    splats = []
    for i in range(6):
        for j in range(6):
            splats.append(GaussianSplat(
                position=np.array([i * 1.0, j * 1.0, 0.0]),
                scale=np.array([0.6, 0.6, 0.05]),
                rotation=np.eye(3), opacity=0.95,
                color=np.array([0.5, 0.5, 0.52])))
    for k in range(3):
        splats.append(GaussianSplat(
            position=np.array([2.0, 2.0, 1.0 + k * 0.8]),
            scale=np.array([0.8, 0.8, 0.3]),
            rotation=np.eye(3), opacity=0.98,
            color=np.array([0.6, 0.6, 0.62])))
    for k in range(4):
        splats.append(GaussianSplat(
            position=np.array([4.5, 1.0 + k * 0.4, 0.4]),
            scale=np.array([0.3, 0.3, 0.3]),
            rotation=np.eye(3), opacity=0.9,
            color=np.array([0.2, 0.6, 0.2])))
    for k in range(5):
        splats.append(GaussianSplat(
            position=np.array([5.0, 0.5 + k * 1.0, 0.02]),
            scale=np.array([0.25, 0.4, 0.02]),
            rotation=np.eye(3), opacity=0.95,
            color=np.array([0.9, 0.9, 0.9])))
    splats.append(GaussianSplat(
        position=np.array([8.0, 8.0, 1.5]),
        scale=np.array([0.2, 0.2, 0.2]),
        rotation=np.eye(3), opacity=0.2,
        color=np.array([0.5, 0.3, 0.3])))
    return GaussianSplatEnv(splats=splats, ground_level=0.0)


LABEL_COLORS = {"ground": "#8a9350", "building": "#7b8698",
                "vegetation": "#2e9e5b", "dynamic": "#d64541"}


def screenshot_map_processing():
    env = _synthetic_city()
    seg = GaussianSegmenter().process(env)
    filt = DynamicFilter().process(env)
    mesh = GaussianMeshExtractor().process(env, cell_size=0.5)
    marks = RoadMarkingExtractor().process(env)

    from mpl_toolkits.mplot3d import Axes3D  # noqa: F401
    fig = plt.figure(figsize=(19, 4.8), dpi=120)
    gs = fig.add_gridspec(1, 4)
    axes = [fig.add_subplot(gs[0]), fig.add_subplot(gs[1]),
            fig.add_subplot(gs[2], projection="3d"), fig.add_subplot(gs[3])]

    # 1) segmentation (top view, coloured by label)
    ax = axes[0]
    for label, color in LABEL_COLORS.items():
        pts = np.array([c for c, l in zip(seg["centers"], seg["labels"])
                        if l == label])
        if len(pts):
            ax.scatter(pts[:, 0], pts[:, 1], c=color, s=45,
                       label=f"{label} ({seg['counts'][label]})")
    ax.legend(fontsize=8, loc="upper left")
    ax.set_aspect("equal")
    ax.set_title("GaussianSegmenter — semantic labels")
    ax.set_xlabel("x [m]")

    # 2) dynamic filter
    ax = axes[1]
    static = np.array([s.position[:2] for s in env.splats])
    ax.scatter(static[:, 0], static[:, 1], c="#7b8698", s=40,
               label=f"static base ({filt['n_static']})")
    if filt["n_removed"]:
        rem = filt["removed_positions"][:, :2]
        ax.scatter(rem[:, 0], rem[:, 1], c="#d64541", marker="x", s=140,
                   label=f"removed ghosts ({filt['n_removed']})")
    ax.legend(fontsize=8, loc="upper left")
    ax.set_aspect("equal")
    ax.set_title("DynamicFilter — static city base")
    ax.set_xlabel("x [m]")

    # 3) extracted mesh (3D)
    ax = axes[2]
    verts, faces = mesh["vertices"], mesh["faces"]
    ax.plot_trisurf(verts[:, 0], verts[:, 1], verts[:, 2],
                    triangles=faces, cmap="Greys", edgecolor="none",
                    alpha=0.95)
    ax.set_title(f"GaussianMeshExtractor — {len(faces)} triangles")
    ax.set_xlabel("x [m]")

    # 4) road markings
    ax = axes[3]
    ax.scatter(static[:, 0], static[:, 1], c="#c9ced6", s=25)
    for m in marks["markings"]:
        pts = np.array(m["polyline"])
        ax.plot(pts[:, 0], pts[:, 1], color="#d64541", linewidth=3.0,
                label=f"marking ({m['length']:.1f} m, "
                      f"{m['n_points']} pts)")
    ax.legend(fontsize=8, loc="upper left")
    ax.set_aspect("equal")
    ax.set_title("RoadMarkingExtractor — vector marking")
    ax.set_xlabel("x [m]")

    fig.suptitle("Phase 4 — CG map processing: 3DGS reconstruction → "
                 "segmented, static, meshed and vector-mapped city")
    out = os.path.join(OUT_DIR, "map_processing.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def screenshot_city_rl():
    """Signal RL: training curve + learned behaviour vs fixed cycle."""
    env = CitySignalEnv(n_intersections=3, seed=0)
    policy, history = train_signal_policy(env, seed=0)
    fixed = fixed_cycle_reward(env)

    # one evaluation episode: queue trajectory under the greedy policy
    obs = env.reset()
    rl_queues, phases = [], []
    done = False
    while not done:
        actions = [policy.act(obs[i * 8:(i + 1) * 8], greedy=True)
                   for i in range(env.n)]
        obs, r, term, trunc, info = env.step(actions)
        rl_queues.append(info["total_queue"])
        phases.append(actions[0])
        done = term or trunc

    env.reset()
    fixed_queues = []
    for t in range(env.horizon):
        _, r, term, trunc, info = env.step([(t // 8) % 4] * env.n)
        fixed_queues.append(info["total_queue"])
        if term or trunc:
            break

    fig, axes = plt.subplots(1, 3, figsize=(16, 4.4), dpi=120,
                             constrained_layout=True)

    ax = axes[0]
    ax.plot(history, color="#7b4dd9", linewidth=1.2)
    ax.axhline(fixed, color="#8b98a8", linestyle="--",
               label=f"fixed cycle ({fixed:.2f})")
    lo = np.mean(history[:15])
    hi = np.mean(history[-15:])
    ax.scatter([7, len(history) - 8], [lo, hi], color="#d64541", zorder=5,
               s=60, label=f"training {lo:.2f} → {hi:.2f}")
    ax.set_xlabel("iteration")
    ax.set_ylabel("mean reward / step")
    ax.set_title("REINFORCE training (3 junctions)")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.3)

    ax = axes[1]
    t = np.arange(len(rl_queues))
    ax.plot(t, rl_queues, color="#2e9e5b", label="RL greedy policy")
    ax.plot(t, fixed_queues, color="#8b98a8", linestyle="--",
            label="fixed 8 s cycle")
    ax.axvline(env.horizon / 2, color="#d64541", linestyle=":",
               label="demand peak flips (NS → EW)")
    ax.set_xlabel("t [steps]")
    ax.set_ylabel("total queue [veh]")
    ax.set_title("Total queue under time-varying demand")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.3)

    ax = axes[2]
    ax.step(t, phases, where="post", color="#1f77b4", linewidth=1.0)
    ax.set_xlabel("t [steps]")
    ax.set_ylabel("green phase (junction 0)")
    ax.set_yticks([0, 1, 2, 3])
    ax.set_yticklabels(["NS", "EW", "NS'", "EW'"])
    ax.set_title("Learned phase schedule tracks the demand shift")
    ax.grid(alpha=0.3)

    fig.suptitle("Phase 4 — City-level RL: multi-junction signal control "
                 "(REINFORCE, numpy-only)")
    out = os.path.join(OUT_DIR, "city_rl_training.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"[OK] {os.path.relpath(screenshot_map_processing())}")
    print(f"[OK] {os.path.relpath(screenshot_city_rl())}")


if __name__ == "__main__":
    main()
