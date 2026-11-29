"""
Unified metric aggregation across algorithm families.

Each algorithm reports its own metrics via ``AlgorithmBase.metrics()`` (e.g.
``slam.ate_mean``, ``nav.reach_rate``, ``swarm.connectivity_rate``,
``detection.f1``). This module provides helpers to:

* collect a flat metric dict from a world after an episode,
* aggregate a list of episode metric dicts into mean / std / min / max,
* build a comparison table across named algorithm variants (for benchmarks).
"""

from __future__ import annotations

import numpy as np
from typing import Iterable


def collect_episode_metrics(world) -> dict[str, float]:
    """Flatten ``world.algorithm_metrics()`` into ``{metric: value}``."""
    out: dict[str, float] = {}
    for _alg_repr, m in world.algorithm_metrics().items():
        for k, v in m.items():
            # keep the last occurrence; metric keys are globally unique by
            # family prefix so collisions shouldn't happen in practice.
            out[k] = float(v) if isinstance(v, (int, float, np.floating)) else 0.0
    return out


def aggregate(episodes: Iterable[dict[str, float]]) -> dict[str, dict[str, float]]:
    """
    Aggregate a sequence of per-episode metric dicts.

    Returns ``{metric: {mean, std, min, max, n, n_valid}}``.

    缺失指标记 NaN 而不是 0.0：对"越低越好"的误差指标（如
    ``slam.ate_mean``），中途崩溃的 episode 若以 0 计入均值，会在
    对比表里伪装成"最优变体"（审查 H4）——NaN 会让该 episode 在该
    指标上被自然排除，``n_valid`` 报告实际样本数。
    """
    eps = list(episodes)
    if not eps:
        return {}
    keys = set()
    for e in eps:
        keys.update(e.keys())
    summary: dict[str, dict[str, float]] = {}
    for k in sorted(keys):
        vals = np.array([float(e.get(k, float("nan"))) for e in eps],
                        dtype=float)
        valid = vals[np.isfinite(vals)]
        summary[k] = {
            "mean": float(valid.mean()) if len(valid) else float("nan"),
            "std": float(valid.std()) if len(valid) else float("nan"),
            "min": float(valid.min()) if len(valid) else float("nan"),
            "max": float(valid.max()) if len(valid) else float("nan"),
            "n": int(len(vals)),
            "n_valid": int(len(valid)),
        }
    return summary


def compare(variants: dict[str, list[dict[str, float]]],
            metric_keys: Iterable[str]) -> dict[str, dict[str, float]]:
    """
    Build a comparison table across algorithm variants.

    Args:
        variants: ``{variant_name: [episode_metrics, ...]}``.
        metric_keys: metric names to compare.

    Returns ``{metric: {variant: mean}}``.
    """
    out: dict[str, dict[str, float]] = {}
    for k in metric_keys:
        out[k] = {}
        for vname, eps in variants.items():
            vals = [float(e.get(k, 0.0)) for e in eps]
            out[k][vname] = float(np.mean(vals)) if vals else 0.0
    return out
