#!/usr/bin/env python
"""signal.lowpass_filter 执行体（契约见 SKILL.md / 设计 §6.2）。

stdin/argv 收 JSON → stdout 交单个 JSON + 产物写 --outdir。
exit 0 = 成功；非 0 = 失败（stderr 最后一行为 JSON 错误）。
"""

from __future__ import annotations

import argparse
import json
import sys


def _fail(code: str, message: str) -> "None":
    print(json.dumps({"code": code, "message": message}, ensure_ascii=False),
          file=sys.stderr)
    sys.exit(1)


def _jitter_rms(arr) -> float:
    """抖动 RMS：一阶差分的均方根（多列取均值）。"""
    import numpy as np
    if arr.shape[0] < 2:
        return 0.0
    d = np.diff(arr, axis=0)
    return float(np.sqrt(np.mean(np.square(d))))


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
    try:
        import numpy as np
        from scipy.signal import butter, filtfilt
    except ImportError as exc:
        _fail("DEP_MISSING", f"依赖不可用: {exc}")

    values = np.asarray(params["values"], dtype=float)
    if values.ndim == 1:
        values = values[:, None]
    if values.ndim != 2 or values.shape[0] < 12:
        _fail("BAD_PARAMS",
              f"values 须为长度 ≥12 的一维信号或 N×2/3 轨迹，"
              f"得到 shape={values.shape}")

    order = int(params.get("order", 4))
    dt = float(params.get("dt", 0.1))
    fs = 1.0 / dt
    cutoff = params.get("cutoff_hz")
    if cutoff is None:                        # SKILL.md 约定：fs/10 估计
        cutoff = fs / 10.0
    cutoff = float(cutoff)
    nyq = fs / 2.0
    if not 0 < cutoff < nyq:
        _fail("BAD_PARAMS", f"cutoff_hz={cutoff} 须在 (0, {nyq}) 内")
    if values.shape[0] <= 3 * order:
        _fail("BAD_PARAMS",
              f"序列长度 {values.shape[0]} 太短（filtfilt 需 > 3×order）")

    b, a = butter(order, cutoff / nyq, btype="low")
    filtered = filtfilt(b, a, values, axis=0)

    jitter_before = _jitter_rms(values)
    jitter_after = _jitter_rms(filtered)

    # 产物：滤波后数据（永远写）+ 对比图（matplotlib 可选，缺省跳过）
    artifacts = []
    import os
    data_path = os.path.join(args.outdir, "filtered.json")
    with open(data_path, "w") as f:
        json.dump({"filtered": filtered.tolist()}, f)
    artifacts.append("filtered.json")
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(7, 4))
        t = [i * dt for i in range(values.shape[0])]
        ax.plot(t, values[:, 0], alpha=0.45, label="before")
        ax.plot(t, filtered[:, 0], linewidth=2, label="after")
        ax.set_xlabel("t (s)")
        ax.set_title(f"Butterworth lowpass  cutoff={cutoff:g} Hz  "
                     f"order={order}")
        ax.legend()
        fig.tight_layout()
        fig.savefig(os.path.join(args.outdir, "compare.png"), dpi=110)
        plt.close(fig)
        artifacts.append("compare.png")
    except ImportError:
        pass

    print(json.dumps({
        "filtered": filtered.tolist(),
        "metrics": {"jitter_rms_before": jitter_before,
                    "jitter_rms_after": jitter_after,
                    "cutoff_hz": cutoff, "order": order},
        "artifacts": artifacts,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
