"""Demo 8 —— 合成完整成片：城市/社区段（1–8）+ 家庭段（9–10）。

把 demo8_city_segments.mp4 与 demo8_home_segments.mp4 按顺序拼接为
demo8_robot_missions.mp4（10 段，约 3.5 分钟）。
"""

import os
import sys

import cv2

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import demo_kit as dk  # noqa: E402

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "output_demos")
PARTS = ["demo8_city_segments.mp4", "demo8_home_segments.mp4"]
OUT = "demo8_robot_missions.mp4"


def main():
    total = 0
    with dk.Recorder(OUT, 15) as rec:
        for part in PARTS:
            path = os.path.join(OUT_DIR, part)
            cap = cv2.VideoCapture(path)
            n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            w = int(cap.get(3)); h = int(cap.get(4))
            assert (w, h) == rec.size, \
                f"{part} 尺寸 {(w, h)} 与目标 {rec.size} 不符"
            for _ in range(n):
                ok, frame = cap.read()
                if not ok:
                    break
                rec.write(frame)
                total += 1
            cap.release()
            print(f"{part}: {n} frames merged")
    print(f"done: {os.path.join(OUT_DIR, OUT)}  total={total} frames "
          f"({total/15:.0f}s)")


if __name__ == "__main__":
    main()
