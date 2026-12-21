#!/usr/bin/env python3
"""Compose the short route explainer from the demos recorded in this repository.

The same content/route-demo.json drives source selection, chapter navigation and
page captions. No metric is synthesized here. The training segment is explicitly
labelled as recorded results rather than live training.

Run from any directory with an installed Python and imageio-ffmpeg:
    py site/scripts/build_route_demo.py
Use --force to replace this script's own intermediate output explicitly.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
REPO = SITE.parent
FPS = 24
WIDTH = 1280
HEIGHT = 720
OUTPUT = REPO / "examples/demos/output_demos/route_explainer.mp4"

SOURCE_BADGES = [
    "URDF / BERKELEY HUMANOID LITE",
    "SYNTHETIC AERIAL / CV RECONSTRUCTION",
    "MUJOCO WASM / DETERMINISTIC CAPTURE",
    "RECORDED RESULTS / CITY RL - NOT LIVE TRAINING",
    "TASK STATE MACHINE / ROBOT ARM",
    "SIMULATED TELEMETRY / RF COVERAGE LAB",
]

ACTION_CAPTIONS = [
    "REAL MODELS > JOINT STRUCTURE > MOTION",
    "IMAGE > GEOMETRY > EDITABLE CITY",
    "SHOVE > BALANCE > RESPONSE",
    "FIXED BASELINE vs LEARNED POLICY",
    "SCAN > MOVE > GRAB > PLACE",
    "LINK STATE > OBSERVE > RECOVER",
]


def find_ffmpeg() -> str:
    exe = subprocess.check_output(
        [sys.executable, "-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
        text=True,
    ).strip()
    return exe


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="replace our own generated intermediate")
    args = parser.parse_args()
    story = json.loads((SITE / "content/route-demo.json").read_text(encoding="utf-8"))
    chapters = sorted(story["chapters"], key=lambda chapter: chapter["start"])
    if not chapters or chapters[0]["start"] != 0 or chapters[-1]["end"] != story["duration"]:
        raise SystemExit("Chapter boundaries must cover the complete demo duration")

    ffmpeg = find_ffmpeg()
    sources = []
    filters = []
    expected = 0.0
    for index, chapter in enumerate(chapters):
        clip = chapter["sourceClip"]
        if chapter["start"] != expected:
            raise SystemExit(f"Chapter {index + 1} does not start at the previous chapter's end")
        duration = clip["end"] - clip["start"]
        path = REPO / clip["path"]
        if duration <= 0 or not path.is_file():
            raise SystemExit(f"Invalid duration or missing source for chapter {index + 1}: {path}")
        if chapter["end"] != chapter["start"] + duration:
            raise SystemExit(f"Chapter {index + 1}'s destination and source durations differ")
        if clip.get("kind") == "image":
            sources.extend(["-loop", "1", "-framerate", str(FPS), "-i", str(path)])
            transform = (
                f"[{index}:v]trim=duration={duration},setpts=PTS-STARTPTS,"
                "scale=1280:352:flags=lanczos,"
                "pad=1280:720:0:(oh-ih)/2:color=0x050508,setsar=1"
            )
        else:
            sources.extend(["-i", str(path)])
            transform = (
                f"[{index}:v]trim=start={clip['start']}:end={clip['end']},setpts=PTS-STARTPTS,"
                "scale=1280:720:flags=lanczos:force_original_aspect_ratio=decrease,"
                "pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x050508,setsar=1"
            )

        text_filters = (
            f"{transform},fps={FPS},setpts=N/({FPS}*TB),tpad=stop_mode=clone:stop=1,format=yuv420p,"
            "fade=t=in:st=0:d=0.15,fade=t=out:st="
            f"{max(0, duration - 0.2)}:d=0.2,"
            f"drawtext=text='{SOURCE_BADGES[index]}':x=18:y=16:fontsize=15:fontcolor=0x67e8f9:"
            "box=1:boxcolor=0x080910@0.74:boxborderw=9,"
            f"drawtext=text='0{index + 1} / 06':x=w-92:y=19:fontsize=13:fontcolor=0xd4d4d8:"
            "box=1:boxcolor=0x080910@0.6:boxborderw=5,"
            f"drawtext=text='{ACTION_CAPTIONS[index]}':x=(w-text_w)/2:y=h-52:fontsize=17:"
            "fontcolor=0xf4f4f5:box=1:boxcolor=0x080910@0.68:boxborderw=9"
        )
        filters.append(text_filters + f"[v{index}]")
        expected = chapter["end"]

    filters.append(
        f"{''.join(f'[v{index}]' for index in range(len(chapters)))}concat=n={len(chapters)}:v=1:a=0[out]"
    )
    command = [
        ffmpeg,
        "-hide_banner", "-loglevel", "warning",
        "-y" if args.force else "-n",
        *sources,
        "-filter_complex", ";".join(filters),
        "-map", "[out]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-movflags", "+faststart", "-an", "-t", str(expected),
        str(OUTPUT),
    ]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    if OUTPUT.exists() and not args.force:
        raise SystemExit(f"Refusing to overwrite existing intermediate without --force: {OUTPUT}")

    print(f"Composing {expected:g}s from {len(chapters)} recorded scenes -> {OUTPUT}")
    subprocess.run(command, check=True)
    print(f"Done. Transcode and extract the poster with: py {SITE / 'scripts/prepare_videos.py'}")


if __name__ == "__main__":
    main()
