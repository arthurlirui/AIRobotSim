"""把 capture_city_demo.cjs 的 JPEG 帧序列合成 demo 视频（cv2）。

用法（需带 cv2 的环境，如 conda env ``carla``）::

    python examples/demos/assemble_city_demo.py <帧目录> [输出.mp4] [fps]
"""

import os
import sys

import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "output_demos")


def main() -> None:
    frames_dir = sys.argv[1] if len(sys.argv) > 1 else \
        os.path.join(OUT_DIR, "city_demo_frames")
    out = sys.argv[2] if len(sys.argv) > 2 else \
        os.path.join(OUT_DIR, "threejs_city_demo.mp4")
    fps = float(sys.argv[3]) if len(sys.argv) > 3 else 24.0

    files = sorted(f for f in os.listdir(frames_dir)
                   if f.startswith("f") and f.endswith(".jpg"))
    if not files:
        sys.exit(f"no frames in {frames_dir}")
    first = cv2.imread(os.path.join(frames_dir, files[0]))
    h, w = first.shape[:2]
    writer = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), fps,
                             (w, h - (h % 2)))
    for i, f in enumerate(files):
        img = cv2.imread(os.path.join(frames_dir, f))
        writer.write(img[:h - (h % 2)])
        if (i + 1) % 120 == 0:
            print(f"  {i + 1}/{len(files)}")
    writer.release()
    print(f"wrote {out} ({os.path.getsize(out) // (1024 * 1024)} MB, "
          f"{len(files)} frames, {w}x{h}, {fps} fps)")


if __name__ == "__main__":
    main()
