#!/usr/bin/env python3
"""Prepare demo videos for the project site.

Transcodes the mp4v-encoded demo videos from examples/demos/output_demos to
browser-friendly H.264 (yuv420p, +faststart), extracts poster frames, and
prints a duration manifest to paste into content/videos.json.

Usage:  python3 scripts/prepare_videos.py [--force] [--only=id1,id2]
"""

import json
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
REPO = SITE.parent


def _find_ffmpeg() -> Path:
    """优先用 imageio-ffmpeg 的静态构建（含 libx264），失败时给出可操作的提示。"""
    try:
        out = subprocess.check_output(
            [sys.executable, "-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
            text=True,
            stderr=subprocess.STDOUT,
        )
        return Path(out.strip())
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        raise SystemExit(
            "未找到含 libx264 的 ffmpeg。请先安装：pip install imageio-ffmpeg\n"
            f"(原始错误: {e})"
        )


FFMPEG = _find_ffmpeg()

# (site id, source path relative to repo root, poster timestamp seconds)
VIDEOS = [
    ("city-digital-twin", "examples/demos/output_demos/threejs_city_demo.mp4", 6),
    ("urban-fleet", "examples/demos/output_demos/demo1_urban_fleet.mp4", 8),
    ("comm-deployment", "examples/demos/output_demos/demo2_comm_deployment.mp4", 10),
    ("community-tasks", "examples/demos/output_demos/demo3_community_tasks.mp4", 10),
    ("driving-scenarios", "examples/demos/output_demos/demo4_driving_scenarios.mp4", 9),
    ("sensor-fusion", "examples/demos/output_demos/demo5_sensor_fusion.mp4", 10),
    ("day-night-cycle", "examples/demos/output_demos/demo6_day_night_cycle.mp4", 20),
    ("shenzhen-roads", "examples/demos/output_demos/demo7_shenzhen_roads.mp4", 12),
    ("robot-missions", "examples/demos/output_demos/demo8_robot_missions.mp4", 12),
    ("robot-arm-simulator", "demo/Robot-Arm-Simulator/output_demos/robot_arm_demo.mp4", 28),
    ("humanoid-walk", "assets/demo_berkeley_humanoid_lite.mp4", 1),
    ("mujoco-playground", "demo/MuJoCo-Playground/output_demos/mujoco_playground_demo.mp4", 8),
    ("rf-coverage-lab", "demo/RF-Coverage-Lab/output_demos/rf_coverage_lab_demo.mp4", 4),
    ("route-explainer", "examples/demos/output_demos/route_explainer.mp4", 4.5),
]

force = "--force" in sys.argv
requested_ids = {
    part.strip()
    for arg in sys.argv
    if arg.startswith("--only=")
    for part in arg.split("=", 1)[1].split(",")
    if part.strip()
}
videos_dir = SITE / "public" / "videos"
posters_dir = SITE / "public" / "posters"
videos_dir.mkdir(parents=True, exist_ok=True)
posters_dir.mkdir(parents=True, exist_ok=True)


def duration(path: Path) -> float:
    out = subprocess.check_output(
        [str(FFMPEG), "-i", str(path), "-f", "null", "-"], text=True, stderr=subprocess.STDOUT
    )
    for line in out.splitlines():
        if line.startswith("  Duration:"):
            hh, mm, ss = line.split()[1].rstrip(",").split(":")
            return round(int(hh) * 3600 + int(mm) * 60 + float(ss), 1)
    raise RuntimeError(f"cannot probe duration of {path}")


manifest = {}
for vid, rel, poster_at in VIDEOS:
    if requested_ids and vid not in requested_ids:
        continue
    src = REPO / rel
    dst = videos_dir / f"{vid}.mp4"
    poster = posters_dir / f"{vid}.jpg"
    if not src.exists():
        print(f"[skip] missing source: {rel}")
        continue
    if dst.exists() and not force:
        print(f"[ok]   {dst.name} exists ({dst.stat().st_size // 1024} KiB)")
    else:
        print(f"[enc]  {rel} -> {dst.relative_to(SITE)}")
        subprocess.run(
            [
                str(FFMPEG), "-y", "-i", str(src),
                "-c:v", "libx264", "-preset", "medium", "-crf", "23",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
                str(dst),
            ],
            check=True,
        )
    if not poster.exists() or force:
        subprocess.run(
            [str(FFMPEG), "-y", "-ss", str(poster_at), "-i", str(dst),
             "-frames:v", "1", "-q:v", "3", str(poster)],
            check=True,
        )
    manifest[vid] = {"duration": duration(dst), "bytes": dst.stat().st_size}

print("\n// paste into content/videos.json durations:")
print(json.dumps(manifest, indent=2))
