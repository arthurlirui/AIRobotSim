---
name: signal.lowpass_filter
description: 对时序信号或机器人轨迹做零相位巴特沃斯低通滤波（filtfilt），输出滤波后序列、抖动 RMS 前后对比与对比图。用户说"滤波/低通/去噪/平滑信号"时选用。
triggers: [滤波, 低通, 去噪, 平滑信号]
requires: [numpy, scipy]
optional_requires: [matplotlib]
timeout_s: 30
---

# 低通滤波技能

对输入序列 `values`（N×1 信号或 N×2/N×3 轨迹，逐列滤波）施加零相位
巴特沃斯低通（`scipy.signal.filtfilt`）。

## 参数

- `values`（必填）：数值数组。一维 `[v0, v1, ...]` 或二维
  `[[x, y], ...]` / `[[x, y, z], ...]`；长度须 > 3 × `order`。
- `cutoff_hz`：截止频率，缺省按采样率 1/10 估计（回答中说明取值）。
- `order`：滤波器阶数，默认 4。
- `dt`：采样间隔（秒），默认 0.1。

## 输出

```
{"filtered": [...],
 "metrics": {"jitter_rms_before": ..., "jitter_rms_after": ...,
             "cutoff_hz": ..., "order": ...},
 "artifacts": ["compare.png", "filtered.json"]}
```

## 来源

`source: {"kind": "run_series", "run_id": "...", "key": "nav.xxx"}` 由
编排层在调用前解析为 `values`（技能本体只收具体数值）。
