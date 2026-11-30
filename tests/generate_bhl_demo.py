"""
Berkeley Humanoid Lite demo — simulate, export animation data, record video.

Pipeline:
  1. Build a 3DGS terrain scene (same generator as the main animation demo).
  2. Drop a real-spec Berkeley Humanoid Lite (12-DoF biped config, kinematics
     from the official URDF) onto the terrain and run a static-walk gait.
  3. Export 10 fps compact animation data for assets/preview.html
     (adds the "humanoid_lite" robot + tab) and to
     assets/animation_data_bhl.json.
  4. Render an offline 30 fps 720p H.264 demo video with matplotlib +
     imageio-ffmpeg → assets/demo_berkeley_humanoid_lite.mp4
     and a poster frame → assets/screenshot_humanoid_lite.png.

Usage:
  python tests/generate_bhl_demo.py [--skip-video] [--skip-preview]

Requires: numpy, matplotlib, imageio-ffmpeg (omnix conda env).
"""

import sys
import os
import json
import re
import subprocess

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from core.gaussian_splat_env import GaussianSplatEnv
from core.terrain import TerrainHeightField
from robots.berkeley_humanoid_lite import BerkeleyHumanoidLite
from control.gait_planner import GaitType
from control.motion_controller import MotionController

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PREVIEW_HTML = os.path.join(PROJECT_ROOT, "assets", "preview.html")
ANIM_JSON = os.path.join(PROJECT_ROOT, "assets", "animation_data_bhl.json")
VIDEO_MP4 = os.path.join(PROJECT_ROOT, "assets", "demo_berkeley_humanoid_lite.mp4")
POSTER_PNG = os.path.join(PROJECT_ROOT, "assets", "screenshot_humanoid_lite.png")

# Demo scene parameters — start point picked by scanning the seed-42 terrain
# for a splat-covered corridor with the gentlest slope along +X.
START_XY = (0.8, -1.2)
WALK_SPEED = 0.12          # m/s
STRIDE_LENGTH = 0.12       # m (≈ speed × cycle_time, kinematically consistent)
STEP_HEIGHT = 0.05         # m
CYCLE_TIME = 1.2           # s per gait cycle
DURATION = 10.0            # s of simulated walking
VIDEO_FPS = 30
PREVIEW_FPS = 10           # matches the embedded preview.html data rate


# ----------------------------------------------------------------------
# Simulation
# ----------------------------------------------------------------------

def build_scene(seed: int = 42):
    env = GaussianSplatEnv.create_terrain(size=8.0, resolution=14,
                                          roughness=0.12, seed=seed)
    stats = env.stats()
    bmin, bmax = stats["bounds_min"], stats["bounds_max"]
    bounds = (bmin[0] - 1, bmax[0] + 1, bmin[1] - 1, bmax[1] + 1)
    terrain = TerrainHeightField(env, bounds, 0.1)
    return env, terrain


def simulate_walk(env, terrain, duration=DURATION, dt=1.0 / VIDEO_FPS):
    """Run the BHL static-walk demo and collect renderable per-frame data."""
    ground0 = terrain.height_at(*START_XY)
    robot = BerkeleyHumanoidLite(
        base_position=np.array([START_XY[0], START_XY[1], ground0 + 0.45]))

    # Stand on the terrain (feet at ground level, not z=0)
    for name, leg in robot.legs.items():
        hip_xy = robot.state.base_position[:2] + leg.hip_offset[:2]
        target = np.array([hip_xy[0], hip_xy[1], terrain.height_at(*hip_xy)])
        angles = robot.leg_inverse_kinematics(name, target)
        if angles:
            robot.set_joint_angles(name, angles)
        robot.state.foot_contacts[name] = True
    robot.update_foot_positions()

    controller = MotionController(robot, env, GaitType.STATIC_WALK,
                                  stride_length=STRIDE_LENGTH,
                                  step_height=STEP_HEIGHT,
                                  cycle_time=CYCLE_TIME)
    controller.walk_forward(WALK_SPEED)

    n_steps = int(duration / dt)
    frames = []
    for _ in range(n_steps):
        controller.step(dt)
        frame = {
            "t": robot.state.t,
            "base": robot.state.base_position.copy(),
            "contacts": {n: bool(robot.state.foot_contacts[n]) for n in robot.legs},
            "links": {n: [p.copy() for p in robot.leg_link_positions(n)]
                      for n in robot.legs},
        }
        frames.append(frame)

    summary = controller._summary()
    return robot, frames, summary


# ----------------------------------------------------------------------
# Preview data (compact format consumed by assets/preview.html)
# ----------------------------------------------------------------------

def compact_frames(frames, every):
    """Convert sim frames to the preview.html compact frame schema."""
    out = []
    for f in frames[::every]:
        out.append({
            "b": [round(float(v), 4) for v in f["base"]],
            "f": {n: [round(float(v), 4) for v in f["links"][n][-1]]
                  for n in f["links"]},
            "c": {n: f["contacts"][n] for n in f["contacts"]},
        })
    return out


def export_preview_data(robot, frames):
    """Write assets/animation_data_bhl.json and inject the robot into
    assets/preview.html (idempotent: replaces previous humanoid_lite data)."""
    every = int(round(VIDEO_FPS / PREVIEW_FPS))
    # preview.html uses one global nframes (60) for all robots — keep the
    # humanoid_lite slice to the same length so the shared slider/loop works.
    n_preview = 60
    assert len(frames) >= every * n_preview
    data = {
        "n": 2,
        "h": {name: [round(float(v), 4) for v in leg.hip_offset]
              for name, leg in robot.legs.items()},
        "frames": compact_frames(frames[: every * n_preview], every),
    }

    os.makedirs(os.path.dirname(ANIM_JSON), exist_ok=True)
    with open(ANIM_JSON, "w") as f:
        json.dump(data, f)
    print(f"  animation data → {ANIM_JSON} ({len(data['frames'])} frames @ {PREVIEW_FPS} fps)")

    # ---- patch preview.html ----
    with open(PREVIEW_HTML, "r", encoding="utf-8") as f:
        html = f.read()

    match = re.search(r"const ANIM_DATA = (\{.*?\});", html, re.DOTALL)
    if match is None:
        raise RuntimeError("could not locate ANIM_DATA in preview.html")
    anim = json.loads(match.group(1))
    anim["robots"]["humanoid_lite"] = data
    html = html[:match.start(1)] + json.dumps(anim, separators=(",", ":")) + html[match.end(1):]

    # robot tab (add once)
    tab_added = "data-robot=\"humanoid_lite\"" in html
    if not tab_added:
        old_tab = '<button data-robot="biped" type="button">双足 G1</button>'
        new_tab = (old_tab +
                   '\n        <button data-robot="humanoid_lite" type="button">人形 BHL</button>')
        if old_tab not in html:
            raise RuntimeError("could not locate biped tab button in preview.html")
        html = html.replace(old_tab, new_tab)

    # torso rendering: treat humanoid_lite like the biped (smaller body ball)
    if "rtype === 'biped' ? 0.10" in html:
        html = html.replace(
            "var bodySize = rtype === 'biped' ? 0.10 : rtype === 'quadruped' ? 0.08 : 0.07;",
            "var bodySize = rtype === 'biped' ? 0.10 : rtype === 'humanoid_lite' ? 0.055 : rtype === 'quadruped' ? 0.08 : 0.07;")
    if "if (rtype === 'biped') {" in html:
        html = html.replace("if (rtype === 'biped') {",
                            "if (rtype === 'biped' || rtype === 'humanoid_lite') {")
    # shorter torso for the 0.8 m humanoid
    if "new THREE.CylinderGeometry(0.05, 0.08, 0.30, 10)" in html:
        html = html.replace(
            "var torsoMesh = new THREE.Mesh(\n          new THREE.CylinderGeometry(0.05, 0.08, 0.30, 10), bodyMat);",
            "var torsoH = rtype === 'humanoid_lite' ? 0.22 : 0.30;\n        var torsoMesh = new THREE.Mesh(\n          new THREE.CylinderGeometry(0.05, 0.08, torsoH, 10), bodyMat);")

    with open(PREVIEW_HTML, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"  preview.html patched (tab {'already present' if tab_added else 'added'}, robot data injected)")


# ----------------------------------------------------------------------
# Video rendering
# ----------------------------------------------------------------------

def _terrain_grid(env, x_range, y_range, step=0.1):
    """Sample a terrain patch for rendering, hole-filling uncovered cells."""
    xs = np.arange(x_range[0], x_range[1] + step / 2, step)
    ys = np.arange(y_range[0], y_range[1] + step / 2, step)
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    H = np.zeros_like(X)
    for i in range(X.shape[0]):
        for j in range(X.shape[1]):
            H[i, j] = env.height_at(X[i, j], Y[i, j])

    # Hole-fill: uncovered cells return exactly 0.0 — replace with the
    # nearest covered height ( scipy distance transform ) so the surface
    # has no artificial pits.
    covered = H != 0.0
    if not covered.all():
        from scipy import ndimage
        idx = ndimage.distance_transform_edt(~covered, return_distances=False,
                                             return_indices=True)
        H = H[tuple(idx)]
    return X, Y, H


def render_video(frames, env, out_path=VIDEO_MP4, poster_path=POSTER_PNG,
                 fps=VIDEO_FPS):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Line3D
    import imageio_ffmpeg

    plt.rcParams["font.family"] = ["Noto Sans CJK JP", "DejaVu Sans"]

    W, H_PX = 1280, 720
    fig = plt.figure(figsize=(W / 100, H_PX / 100), dpi=100)
    fig.patch.set_facecolor("#0a0e14")
    ax = fig.add_axes([0, 0, 1, 1], projection="3d")
    ax.set_facecolor("#0a0e14")
    ax.set_axis_off()
    ax.set_proj_type("persp", focal_length=0.9)
    # Draw artists in explicit zorder instead of mplot3d's depth sorting,
    # so the robot is never hidden behind the terrain surface.
    ax.computed_zorder = False

    # ---- terrain surface ----
    base0 = frames[0]["base"]
    cx, cy = float(np.mean([f["base"][0] for f in frames])), float(base0[1])
    X, Y, H = _terrain_grid(env, (cx - 2.6, cx + 2.6), (cy - 2.2, cy + 2.2), 0.12)
    hmin, hmax = H.min(), H.max()
    Hn = (H - hmin) / max(hmax - hmin, 1e-6)
    cmap = plt.get_cmap("YlGn")
    ax.plot_surface(X, Y, H, rstride=1, cstride=1, facecolors=cmap(Hn * 0.35),
                    linewidth=0.15, edgecolor="#22c55e33", shade=True,
                    alpha=0.96, antialiased=True, zorder=0)

    # ---- static artists (updated per frame) ----
    trail_x, trail_y, trail_z = [], [], []
    trail_line, = ax.plot([], [], [], color="#3b82f6", lw=1.6, alpha=0.55,
                          linestyle="--", zorder=1)
    torso_line = Line3D([], [], [], color="#3b82f6", lw=8, zorder=3)
    head_line = Line3D([], [], [], color="#93c5fd", lw=6, zorder=3)
    hip_line = Line3D([], [], [], color="#3b82f6", lw=6, zorder=3)
    ax.add_line(torso_line); ax.add_line(head_line); ax.add_line(hip_line)

    leg_lines = {}
    foot_dots = {}
    for name in frames[0]["links"]:
        ln = Line3D([], [], [], color="#60a5fa", lw=5, zorder=4)
        ax.add_line(ln)
        leg_lines[name] = ln
        (dot,) = ax.plot([], [], [], marker="o", ms=10, ls="", zorder=5)
        foot_dots[name] = dot

    # ---- HUD ----
    hud_l = fig.text(0.03, 0.95, "", color="#e2e8f0", fontsize=15,
                     va="top", ha="left", weight="bold")
    hud_l2 = fig.text(0.03, 0.90, "", color="#94a3b8", fontsize=10.5,
                      va="top", ha="left", linespacing=1.6)
    hud_r = fig.text(0.97, 0.95, "", color="#94a3b8", fontsize=11,
                     va="top", ha="right", linespacing=1.7)
    hud_l.set_text("Berkeley Humanoid Lite · AIRobotSim 行走 Demo")
    hud_l2.set_text("12-DoF 双足配置 · 0.8 m · 11.3 kg · BOM <$5k · 3D 打印摆线减速器\n"
                    "静态步态 STATIC_WALK · 3DGS 地形自适应足端落点 · URDF 真实运动学")

    # ---- ffmpeg pipe ----
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [ffmpeg, "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H_PX}", "-r", str(fps), "-i", "-",
           "-an", "-vcodec", "libx264", "-pix_fmt", "yuv420p",
           "-crf", "20", "-movflags", "+faststart", out_path]
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    poster_saved = False
    for k, f in enumerate(frames):
        b = f["base"]
        # camera follows the robot with a slow azimuth drift
        look = np.array([b[0] + 0.30, b[1], b[2] + 0.10])
        azim = -78 + 14 * np.sin(2 * np.pi * f["t"] / 16.0)
        ax.view_init(elev=12, azim=azim)
        ax.set_xlim(look[0] - 1.7, look[0] + 1.7)
        ax.set_ylim(look[1] - 1.7, look[1] + 1.7)
        ax.set_zlim(look[2] - 0.35, look[2] + 1.35)
        ax.set_box_aspect((1, 1, 0.5))

        # torso: pelvis (base) up to head level
        torso_line.set_data_3d([b[0], b[0]], [b[1], b[1]], [b[2], b[2] + 0.26])
        head_line.set_data_3d([b[0], b[0]], [b[1], b[1]], [b[2] + 0.26, b[2] + 0.35])

        hips = [f["links"][n][0] for n in f["links"]]
        hip_line.set_data_3d([hips[0][0], hips[1][0]],
                             [hips[0][1], hips[1][1]],
                             [hips[0][2], hips[1][2]])

        trail_x.append(b[0]); trail_y.append(b[1]); trail_z.append(b[2])
        trail_line.set_data_3d(trail_x, trail_y, trail_z)

        for name, pts in f["links"].items():
            pts = np.array(pts)
            leg_lines[name].set_data_3d(pts[:, 0], pts[:, 1], pts[:, 2])
            foot = pts[-1]
            dot = foot_dots[name]
            dot.set_data_3d([foot[0]], [foot[1]], [foot[2]])
            dot.set_color("#22c55e" if f["contacts"][name] else "#f59e0b")
            dot.set_markersize(11 if f["contacts"][name] else 9)

        dist = float(np.hypot(b[0] - frames[0]["base"][0], b[1] - frames[0]["base"][1]))
        contacts = sum(f["contacts"].values())
        hud_r.set_text(
            f"t = {f['t']:5.2f} s\n"
            f"支撑足 {contacts}/2\n"
            f"行进距离 {dist:5.2f} m\n"
            f"基座高度 {b[2]:5.2f} m\n"
            f"步态周期 {CYCLE_TIME:.1f} s · 步长 {STRIDE_LENGTH:.2f} m")

        fig.canvas.draw()
        buf = np.asarray(fig.canvas.buffer_rgba())[:, :, :3].copy()
        proc.stdin.write(buf.tobytes())

        if not poster_saved and f["t"] >= DURATION * 0.6:
            fig.savefig(poster_path, facecolor="#0a0e14")
            poster_saved = True
            print(f"  poster frame → {poster_path}")

    proc.stdin.close()
    proc.wait()
    plt.close(fig)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg exited with code {proc.returncode}")
    size_mb = os.path.getsize(out_path) / 1e6
    print(f"  video → {out_path} ({len(frames)} frames, {DURATION:.0f} s, {size_mb:.1f} MB)")


# ----------------------------------------------------------------------
# Entry point
# ----------------------------------------------------------------------

def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-video", action="store_true")
    parser.add_argument("--skip-preview", action="store_true")
    args = parser.parse_args()

    print("Berkeley Humanoid Lite demo")
    print("  building 3DGS terrain scene (seed=42)...")
    env, terrain = build_scene()

    print(f"  simulating static walk from ({START_XY[0]}, {START_XY[1]}) "
          f"at {WALK_SPEED} m/s for {DURATION:.0f} s ...")
    robot, frames, summary = simulate_walk(env, terrain)
    print(f"    distance {summary['distance']:.2f} m, "
          f"avg base height {summary['avg_height']:.2f} m, "
          f"stability ratio {summary['stability_ratio']:.2f}")

    if not args.skip_preview:
        export_preview_data(robot, frames)

    if not args.skip_video:
        print("  rendering demo video ...")
        render_video(frames, env)

    print("done.")


if __name__ == "__main__":
    main()
