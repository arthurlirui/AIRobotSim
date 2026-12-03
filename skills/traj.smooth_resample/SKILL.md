---
name: traj.smooth_resample
description: 对机器人轨迹做弧长均匀重采样 + 滑动平均平滑，输出重采样轨迹与路径长度/曲率统计。用户说"重采样/轨迹平滑/降采样/算曲率"时选用。
triggers: [重采样, 轨迹平滑, 降采样, 曲率]
requires: [numpy]
optional_requires: [matplotlib]
timeout_s: 30
---

# 轨迹重采样 + 平滑技能

对输入轨迹 `values`（N×2/N×3）按累计弧长均匀重采样为 `n_points` 个
点，再做奇数窗口滑动平均平滑；输出重采样轨迹、路径长度与有限差分
曲率统计。

## 参数

- `values`（必填）：N×2 或 N×3 轨迹（编排层已把 source 解析为数值）。
- `n_points`：重采样点数，缺省保持原点数。
- `smooth_window`：滑动平均窗口（奇数），默认 5；`1` 表示不平滑。

## 输出

```
{"resampled": [[x, y], ...],
 "metrics": {"n_in": ..., "n_out": ..., "path_length": ...,
             "mean_curvature": ..., "max_curvature": ...},
 "artifacts": ["resampled.json"]}
```
