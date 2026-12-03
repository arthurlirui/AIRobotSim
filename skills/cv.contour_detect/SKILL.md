---
name: cv.contour_detect
description: 对深度图/灰度图做阈值分割 + 轮廓检测（OpenCV），输出障碍物轮廓列表（质心/面积/外接框）与标注图。用户说"轮廓/检测障碍物/图像检测"时选用。
triggers: [轮廓, 检测障碍物, 障碍物轮廓, 图像检测]
requires: [numpy, cv2]
timeout_s: 30
---

# 轮廓检测技能

对输入 `image`（二维数值网格：深度图或灰度图）做阈值分割
（缺省 Otsu 自动阈值）+ `cv2.findContours`，按面积降序输出轮廓列表。

## 参数

- `image`（必填）：二维数值数组（行 × 列）。
- `threshold`：分割阈值，缺省 Otsu 自动；深度图可给绝对深度（米）。
- `max_contours`：返回轮廓数上限，默认 50。

## 输出

```
{"n_contours": ...,
 "contours": [{"area": ..., "centroid": [x, y], "bbox": [x, y, w, h]}, ...],
 "threshold_used": ..., "artifacts": ["annotated.png", "contours.json"]}
```
