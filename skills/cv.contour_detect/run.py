#!/usr/bin/env python
"""cv.contour_detect 执行体（契约见 SKILL.md / 设计 §6.2）。"""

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
    if not isinstance(params, dict) or "image" not in params:
        _fail("BAD_PARAMS", "缺少必填参数 image")
    try:
        import numpy as np
        import cv2
    except ImportError as exc:
        _fail("DEP_MISSING", f"依赖不可用: {exc}")

    img = np.asarray(params["image"], dtype=np.float32)
    if img.ndim != 2 or min(img.shape) < 4:
        _fail("BAD_PARAMS",
              f"image 须为 ≥4×4 的二维网格，得到 shape={img.shape}")

    # 阈值分割：缺省 Otsu；用户给的 threshold 按数值域直接比较
    if params.get("threshold") is not None:
        thr = float(params["threshold"])
        mask = (img > thr).astype(np.uint8) * 255
    else:
        lo, hi = float(img.min()), float(img.max())
        if hi - lo < 1e-12:
            _fail("BAD_PARAMS", "图像是常数，无法分割")
        scaled = ((img - lo) / (hi - lo) * 255).astype(np.uint8)
        thr_otsu, mask = cv2.threshold(scaled, 0, 255,
                                       cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        # Otsu 在 [0,255] 上取值，换算回原图数值域报告
        thr = lo + float(thr_otsu) / 255.0 * (hi - lo)
        mask = (img > thr).astype(np.uint8) * 255

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL,
                                   cv2.CHAIN_APPROX_SIMPLE)
    max_n = int(params.get("max_contours", 50))
    out = []
    for c in sorted(contours, key=cv2.contourArea, reverse=True)[:max_n]:
        x, y, w, h = cv2.boundingRect(c)
        m = cv2.moments(c)
        if m["m00"] == 0:
            continue
        out.append({"area": float(cv2.contourArea(c)),
                    "centroid": [m["m10"] / m["m00"],
                                 m["m01"] / m["m00"]],
                    "bbox": [int(x), int(y), int(w), int(h)]})

    import os
    with open(os.path.join(args.outdir, "contours.json"), "w") as f:
        json.dump({"contours": out}, f)
    artifacts = ["contours.json"]
    # 标注图：掩码 + 轮廓框（cv2 必在，直接绘制）
    vis = cv2.cvtColor(mask, cv2.COLOR_GRAY2BGR)
    for c in out:
        x, y, w, h = c["bbox"]
        cv2.rectangle(vis, (x, y), (x + w, y + h), (0, 0, 255), 1)
    cv2.imwrite(os.path.join(args.outdir, "annotated.png"), vis)
    artifacts.append("annotated.png")

    print(json.dumps({"n_contours": len(out), "contours": out,
                      "threshold_used": thr, "artifacts": artifacts},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
