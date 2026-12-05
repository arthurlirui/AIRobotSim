#!/usr/bin/env python3
"""Assemble the robot arm demo video from the captured JPEG frame sequence.

Pairs with scripts/capture_demo.cjs --video. Writes an mp4 next to the frames
and optionally copies it to the project site's public/videos directory.

Usage:  python scripts/assemble_demo.py [--fps 24] [--site]
"""

import argparse
import shutil
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parent.parent
FRAMES = ROOT / "output_demos" / "frames"
OUTPUT = ROOT / "output_demos" / "robot_arm_demo.mp4"
SITE_VIDEO = ROOT.parent / "site" / "public" / "videos" / "robot-arm-simulator.mp4"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--site", action="store_true", help="also copy the mp4 into site/public/videos/")
    options = parser.parse_args()

    files = sorted(FRAMES.glob("f*.jpg"))
    if not files:
        raise SystemExit(f"no frames in {FRAMES} — run `npm run video` first")

    first = cv2.imread(str(files[0]))
    height, width = first.shape[:2]
    writer = cv2.VideoWriter(
        str(OUTPUT), cv2.VideoWriter_fourcc(*"avc1"), options.fps, (width, height)
    )
    if not writer.isOpened():
        writer = cv2.VideoWriter(
            str(OUTPUT), cv2.VideoWriter_fourcc(*"mp4v"), options.fps, (width, height)
        )
    for path in files:
        writer.write(cv2.imread(str(path)))
    writer.release()

    duration = len(files) / options.fps
    size = OUTPUT.stat().st_size / 1024 / 1024
    print(f"[ok] {OUTPUT.name}: {len(files)} frames, {duration:.1f}s, {width}x{height}, {size:.1f} MiB")

    if options.site:
        SITE_VIDEO.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(OUTPUT, SITE_VIDEO)
        print(f"[ok] copied to {SITE_VIDEO.relative_to(ROOT.parent)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
