"""Demo 5 —— 多传感器融合感知仿真。

ego 车辆在城市环境中自动驾驶，同步输出三路传感器视图：
  主画面 RGB 追尾视角；下排左 LiDAR 鸟瞰点云（±25 m，按高度 viridis
  着色，车头朝上）；下排右语义分割（道路/建筑/车辆/行人逐类着色）。
展示多模态传感器在城市复杂场景下的同步感知能力。
"""

import argparse
import os
import random
import sys
import time

import carla
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import demo_kit as dk  # noqa: E402

TITLE = "多传感器融合感知 · 城市环境"
SUBTITLE = "LiDAR / 语义分割"


def lidar_panel(points, ego_fwd_yaw, panel_w, panel_h):
    """LiDAR 点云 → 机体坐标系鸟瞰图（车头朝上），按高度着色。"""
    canvas = np.zeros((panel_h, panel_w, 3), np.uint8)
    if points is None or len(points) == 0:
        return canvas
    pts = points[:, :3]
    c, s = np.cos(-ego_fwd_yaw), np.sin(-ego_fwd_yaw)
    x = pts[:, 0] * c - pts[:, 1] * s
    y = pts[:, 0] * s + pts[:, 1] * c
    m = (np.abs(x) < 25) & (np.abs(y) < 25)
    if not m.any():
        return canvas
    x, y, z = x[m], y[m], pts[m, 2]
    cx, cy, scale = panel_w / 2, panel_h - 16, (panel_w / 2 - 8) / 25.0
    px = np.clip((cx + y * scale).astype(int), 0, panel_w - 1)
    py = np.clip((cy - x * scale).astype(int), 0, panel_h - 1)
    zn = np.clip((z + 1.5) / 5.0, 0.0, 1.0)
    colors = cv2.applyColorMap((zn * 255).astype(np.uint8),
                               cv2.COLORMAP_VIRIDIS).reshape(-1, 3)
    canvas[py, px] = colors
    cv2.circle(canvas, (int(cx), int(cy)), 3, (0, 0, 255), -1)
    return canvas


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=20)
    parser.add_argument("--walkers", type=int, default=10)
    parser.add_argument("--duration", type=float, default=50.0)
    args = parser.parse_args()

    random.seed(9)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()

    world.set_weather(carla.WeatherParameters.ClearSunset)

    # ego + 交通流
    ego_bp = bp_lib.find("vehicle.tesla.model3")
    ego_bp.set_attribute("color", "40,40,220")
    ego = None
    for sp in spawn_points:
        ego = world.try_spawn_actor(ego_bp, sp)
        if ego is not None:
            break
    ego.set_autopilot(True)
    print(f"ego: {ego.type_id}")

    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    npcs = []
    for sp in random.sample(spawn_points, args.npc):
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            npcs.append(v)

    # 行人（为语义分割增加"行人"类别目标）
    walker_bps = [bp for bp in bp_lib.filter("walker.pedestrian.*")]
    ctrl_bp = bp_lib.find("controller.ai.walker")
    walkers = []
    attempts = 0
    while len(walkers) < args.walkers and attempts < args.walkers * 8:
        attempts += 1
        for _ in range(3):
            loc = world.get_random_location_from_navigation()
            if loc is not None:
                break
            time.sleep(0.1)
        if loc is None:
            continue
        try:
            w = world.try_spawn_actor(random.choice(walker_bps),
                                      carla.Transform(loc))
            if w is None:
                continue
            c = world.spawn_actor(ctrl_bp, carla.Transform(), attach_to=w)
            c.start()
            c.set_max_speed(random.uniform(1.0, 1.4))
            walkers.append((w, c))
        except RuntimeError:
            continue
    print(f"npcs={len(npcs)} walkers={len(walkers)}")

    # 相机 / 语义分割 / LiDAR
    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    cam_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    cam = world.spawn_actor(
        cam_bp,
        carla.Transform(carla.Location(x=-5.8, z=2.6),
                        carla.Rotation(pitch=-13)),
        attach_to=ego)

    seg_bp = bp_lib.find("sensor.camera.semantic_segmentation")
    seg_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    seg_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    seg = world.spawn_actor(
        seg_bp, carla.Transform(carla.Location(x=1.2, z=1.8)),
        attach_to=ego)

    lidar_bp = bp_lib.find("sensor.lidar.ray_cast")
    lidar_bp.set_attribute("channels", "32")
    lidar_bp.set_attribute("range", "30")
    lidar_bp.set_attribute("points_per_second", "120000")
    lidar_bp.set_attribute("rotation_frequency", "15")
    lidar = world.spawn_actor(
        lidar_bp, carla.Transform(carla.Location(z=2.4)), attach_to=ego)

    latest = {}
    cam.listen(lambda im: latest.__setitem__(
        "rgb", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))

    def on_seg(im):
        im.convert(carla.ColorConverter.CityScapesPalette)
        latest["seg"] = cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)
    seg.listen(on_seg)

    def on_lidar(meas):
        n = len(meas.raw_data)
        stride = 4 if n % 4 == 0 and n % 3 != 0 else 3
        pts = np.frombuffer(meas.raw_data, dtype=np.float32)
        latest["pts"] = pts.reshape(-1, stride)[:, :3].copy()
        latest["npts"] = pts.size // stride
    lidar.listen(on_lidar)

    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    all_actors = [cam, seg, lidar, ego] + npcs + \
        [w for w, _ in walkers] + [c for _, c in walkers]

    with dk.Recorder("demo5_sensor_fusion.mp4", fps) as rec:
        while frame_i < total:
            if "rgb" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps

            vel = ego.get_velocity()
            spd = 3.6 * (vel.x**2 + vel.y**2) ** 0.5
            fwd = ego.get_transform().get_forward_vector()
            yaw = np.arctan2(fwd.y, fwd.x)

            lpanel = lidar_panel(latest.get("pts"), yaw,
                                 dk.PANEL_W, dk.PANEL_H)
            spanel = latest.get("seg")
            if spanel is None:
                spanel = np.zeros((dk.PANEL_H, dk.PANEL_W, 3), np.uint8)

            npts = latest.get("npts", 0)
            dk.put_text(lpanel, f"点数 {npts}", (10, 8), size=15,
                        color=(200, 200, 200))

            canvas = dk.composite(latest["rgb"], lpanel, spanel)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "LiDAR 鸟瞰 (±25 m)", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "语义分割", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"车速 {spd:4.1f} km/h · 32 线 LiDAR · 目标车辆 {len(npcs)} 辆 · "
                f"行人 {len(walkers)} 名 · t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in all_actors:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
