#!/usr/bin/env python3
"""Assemble the MuJoCo Playground demo video from the captured frame sequence.

Pairs with scripts/capture_video.cjs. Writes an mp4v-encoded mp4 next to the
frames; site/scripts/prepare_videos.py transcodes it to browser-friendly
H.264 (yuv420p + faststart) for the project site.

Usage:  py scripts/assemble_video.py [--fps 24]
"""

import argparse
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parent.parent
FRAMES = ROOT / "output_demos" / "frames"
OUTPUT = ROOT / "output_demos" / "mujoco_playground_demo.mp4"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fps", type=int, default=24)
    options = parser.parse_args()

    files = sorted(FRAMES.glob("f*.jpg"))
    if not files:
        raise SystemExit(f"no frames in {FRAMES} — run scripts/capture_video.cjs first")

    first = cv2.imread(str(files[0]))
    h, w = first.shape[:2]
    writer = cv2.VideoWriter(
        str(OUTPUT), cv2.VideoWriter_fourcc(*"mp4v"), options.fps, (w, h)
    )
    for f in files:
        writer.write(cv2.imread(str(f)))
    writer.release()

    size = OUTPUT.stat().st_size
    print(f"[ok] {OUTPUT.name}: {len(files)} frames @ {options.fps} fps "
          f"{w}x{h}, {size / 1e6:.1f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
