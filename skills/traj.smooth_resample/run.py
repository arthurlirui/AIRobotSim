#!/usr/bin/env python
"""traj.smooth_resample 执行体（契约见 SKILL.md / 设计 §6.2）。"""

from __future__ import annotations

import argparse
import json
import sys


def _fail(code: str, message: str) -> None:
    print(json.dumps({"code": code, "message": message}, ensure_ascii=False),
          file=sys.stderr)
    sys.exit(1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--params", help="参数 JSON（小参数兼容旧契约）")
    ap.add_argument("--params-file",
                    help="参数 JSON 文件（大参数/序列必须走文件，避开 argv 上限）")
    ap.add_argument("--outdir", required=True)
    args = ap.parse_args()
    if bool(args.params) == bool(args.params_file):
        _fail("BAD_PARAMS", "--params 与 --params-file 必须二选一")
    try:
        if args.params_file:
            with open(args.params_file, encoding="utf-8") as f:
                params = json.load(f)
        else:
            params = json.loads(args.params)
    except (json.JSONDecodeError, OSError) as exc:
        _fail("BAD_PARAMS", f"参数不是合法 JSON: {exc}")
    if not isinstance(params, dict) or "values" not in params:
        _fail("BAD_PARAMS", "缺少必填参数 values")
    import numpy as np

    traj = np.asarray(params["values"], dtype=float)
    if traj.ndim != 2 or traj.shape[1] < 2 or traj.shape[0] < 3:
        _fail("BAD_PARAMS",
              f"values 须为 N×2/3 轨迹（N≥3），得到 shape={traj.shape}")

    n_in = traj.shape[0]
    n_out = int(params.get("n_points") or n_in)
    if not 2 <= n_out <= 100_000:
        _fail("BAD_PARAMS", f"n_points={n_out} 须在 [2, 100000]")

    # 弧长均匀重采样：按累计弧长参数化，逐轴线性插值
    seg = np.linalg.norm(np.diff(traj, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    path_length = float(s[-1])
    if path_length <= 0:
        _fail("BAD_PARAMS", "轨迹所有点重合，弧长为 0")
    s_new = np.linspace(0.0, path_length, n_out)
    resampled = np.stack(
        [np.interp(s_new, s, traj[:, k]) for k in range(traj.shape[1])],
        axis=1)

    # 滑动平均平滑（窗口奇数化，首尾反射填充）
    window = int(params.get("smooth_window", 5))
    if window > 1:
        window = min(window | 1, n_out)
        pad = window // 2
        padded = np.pad(resampled, ((pad, pad), (0, 0)), mode="edge")
        kernel = np.ones(window) / window
        resampled = np.stack(
            [np.convolve(padded[:, k], kernel, mode="valid")
             for k in range(resampled.shape[1])], axis=1)

    # 有限差分曲率（2D/3D 通用：|v × a| / |v|³）
    v = np.gradient(resampled, axis=0)
    a = np.gradient(v, axis=0)
    speed = np.linalg.norm(v, axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        cross = np.abs(np.cross(v, a)) if traj.shape[1] == 3 else \
            np.abs(v[:, 0] * a[:, 1] - v[:, 1] * a[:, 0])
        curvature = np.where(speed > 1e-9, cross / np.maximum(speed ** 3,
                                                              1e-18), 0.0)
    curvature = curvature[np.isfinite(curvature)]

    import os
    data_path = os.path.join(args.outdir, "resampled.json")
    with open(data_path, "w") as f:
        json.dump({"resampled": resampled.tolist()}, f)
    artifacts = ["resampled.json"]

    print(json.dumps({
        "resampled": resampled.tolist(),
        "metrics": {"n_in": n_in, "n_out": int(resampled.shape[0]),
                    "path_length": path_length,
                    "mean_curvature": float(curvature.mean())
                    if curvature.size else 0.0,
                    "max_curvature": float(curvature.max())
                    if curvature.size else 0.0},
        "artifacts": artifacts,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
