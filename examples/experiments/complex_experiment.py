"""CARLA 复杂实验：天气渐变 + 行人交通 + 多传感器可视化 + demo 视频。

场景设计（约 100 秒墙钟，15 fps 录制）：
  1. ego 车辆（Traffic Manager 自动驾驶）+ 30 辆 NPC 交通流
  2. 25 名行人在人行道上游走（controller.ai.walker）
  3. 天气随时间线性渐变：黄昏晴天 → 阴天降雨（地面湿滑+雾）→ 雨夜（路灯+车灯）
  4. 传感器：RGB 追尾相机、深度相机、32 线 LiDAR
  5. 三面板合成仪表盘视频：RGB / 深度图（turbo 伪彩，米）/ LiDAR 鸟瞰（按高度着色）

输出（~/tools/carla-scripts/output_complex/）：
  demo.mp4          合成 demo 视频
  still_sunny.png   起始（黄昏）RGB
  still_rain.png    中段（降雨）RGB
  still_night.png   末段（雨夜）RGB
  meta.txt          实验记录
"""

import argparse
import os
import random
import time

import carla
import cv2
import numpy as np

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output_complex")

# 视频布局：上 800x450 RGB；下 400x225 深度 + 400x225 LiDAR；总画布 800x675
RGB_W, RGB_H = 800, 450
PANEL_W, PANEL_H = 400, 225
CANVAS_H = RGB_H + PANEL_H


def clamp01(x):
    return max(0.0, min(1.0, x))


def weather_at(u):
    """按进度 u∈[0,1] 返回天气参数：黄昏晴 → 降雨 → 雨夜。"""
    sun_alt = 25.0 - 55.0 * u                       # 25° → -30°（入夜）
    cloud = 10.0 + 75.0 * clamp01(u / 0.4)          # 10 → 85
    rain = 60.0 * clamp01((u - 0.35) / 0.2)         # 0 → 60
    wet = 90.0 * clamp01((u - 0.30) / 0.25)         # 0 → 90
    fog = 4.0 + 28.0 * clamp01((u - 0.35) / 0.3)    # 4 → 32
    return carla.WeatherParameters(
        cloudiness=cloud, precipitation=rain, precipitation_deposits=wet,
        wetness=wet, fog_density=fog, fog_distance=0.0,
        sun_altitude_angle=sun_alt, sun_azimuth_angle=310.0,
    )


def phase_name(u):
    if u < 0.35:
        return "sunset / clear"
    if u < 0.72:
        return "rain / dusk"
    return "night / rain"


def nav_location(world, tries=3):
    """导航点查询不稳（可能返回 None），带重试。"""
    for _ in range(tries):
        loc = world.get_random_location_from_navigation()
        if loc is not None:
            return loc
        time.sleep(0.1)
    return None


def spawn_walkers(world, bp_lib, n):
    """生成 n 名行人并交给 AI 控制器在人行道游走。"""
    walker_bps = [bp for bp in bp_lib.filter("walker.pedestrian.*")]
    controller_bp = bp_lib.find("controller.ai.walker")
    pairs = []
    attempts = 0
    while len(pairs) < n and attempts < n * 8:
        attempts += 1
        loc = nav_location(world)
        if loc is None:
            continue
        try:
            walker = world.try_spawn_actor(
                random.choice(walker_bps), carla.Transform(loc))
            if walker is None:
                continue
            ctrl = world.spawn_actor(
                controller_bp, carla.Transform(), attach_to=walker)
            ctrl.start()
            dest = nav_location(world)
            if dest is not None:
                ctrl.go_to_location(dest)
            ctrl.set_max_speed(random.uniform(1.0, 1.6))
            pairs.append((walker, ctrl))
        except RuntimeError:
            continue
    return pairs


def depth_to_meters(image):
    """carla 深度图（BGRA）→ 米。"""
    arr = np.frombuffer(image.raw_data, dtype=np.uint8)
    arr = arr.reshape((image.height, image.width, 4))
    d = (arr[..., 2].astype(np.float32)              # R
         + arr[..., 1].astype(np.float32) * 256.0    # G
         + arr[..., 0].astype(np.float32) * 65536.0) # B
    return d / 16777215.0 * 1000.0


def depth_panel(depth_m):
    """深度 → turbo 伪彩面板（0–60 m 裁剪）。"""
    v = np.clip(depth_m / 60.0, 0.0, 1.0)
    return cv2.applyColorMap((v * 255).astype(np.uint8), cv2.COLORMAP_TURBO)


def lidar_panel(points, ego_fwd_yaw):
    """LiDAR 点云 → 机体坐标系鸟瞰图（±25 m），按高度着色。"""
    canvas = np.zeros((PANEL_H, PANEL_W, 3), np.uint8)
    if len(points) == 0:
        return canvas
    pts = points[:, :3]
    # 世界系 → 机体前向系：旋转 -yaw 使车头朝上
    c, s = np.cos(-ego_fwd_yaw), np.sin(-ego_fwd_yaw)
    x = pts[:, 0] * c - pts[:, 1] * s
    y = pts[:, 0] * s + pts[:, 1] * c
    m = (np.abs(x) < 25) & (np.abs(y) < 25)
    if not m.any():
        return canvas
    x, y, z = x[m], y[m], pts[m, 2]
    cx, cy, scale = PANEL_W / 2, PANEL_H - 20, (PANEL_W / 2 - 10) / 25.0
    px = np.clip((cx + y * scale).astype(int), 0, PANEL_W - 1)
    py = np.clip((cy - x * scale).astype(int), 0, PANEL_H - 1)
    zn = np.clip((z + 1.5) / 5.0, 0.0, 1.0)
    colors = cv2.applyColorMap((zn * 255).astype(np.uint8),
                               cv2.COLORMAP_VIRIDIS).reshape(-1, 3)
    canvas[py, px] = colors
    # 机器人（车）位置标记
    cv2.circle(canvas, (int(cx), int(cy)), 3, (0, 0, 255), -1)
    return canvas


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=30)
    parser.add_argument("--walkers", type=int, default=25)
    parser.add_argument("--duration", type=float, default=100.0,
                        help="录制时长（秒，墙钟）")
    parser.add_argument("--fps", type=int, default=15)
    args = parser.parse_args()

    random.seed(7)
    np.random.seed(7)
    os.makedirs(OUT_DIR, exist_ok=True)
    meta = []

    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    map_ = world.get_map()
    spawn_points = map_.get_spawn_points()
    original_weather = world.get_weather()

    # 1. ego 车辆
    ego_bp = bp_lib.find("vehicle.tesla.model3")
    ego_bp.set_attribute("color", "255,80,0")
    ego = None
    for sp in spawn_points:
        ego = world.try_spawn_actor(ego_bp, sp)
        if ego is not None:
            break
    if ego is None:
        raise RuntimeError("no free spawn point")
    ego.set_autopilot(True)
    print(f"ego: {ego.type_id} id={ego.id}")

    # 2. NPC 车辆
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    npcs = []
    for sp in random.sample(spawn_points, min(args.npc, len(spawn_points))):
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            npcs.append(v)

    # 3. 行人
    t0 = time.time()
    walkers = spawn_walkers(world, bp_lib, args.walkers)
    print(f"npcs={len(npcs)} walkers={len(walkers)} "
          f"(walker spawn took {time.time()-t0:.1f}s)")
    meta.append(f"npc_vehicles={len(npcs)}")
    meta.append(f"walkers={len(walkers)}")

    # 4. 传感器：RGB / 深度 / LiDAR
    cam_t = carla.Transform(carla.Location(x=-6.5, z=2.8),
                            carla.Rotation(pitch=-14))
    rgb_bp = bp_lib.find("sensor.camera.rgb")
    rgb_bp.set_attribute("image_size_x", str(RGB_W))
    rgb_bp.set_attribute("image_size_y", str(RGB_H))
    rgb_cam = world.spawn_actor(rgb_bp, cam_t, attach_to=ego)

    depth_bp = bp_lib.find("sensor.camera.depth")
    depth_bp.set_attribute("image_size_x", str(PANEL_W))
    depth_bp.set_attribute("image_size_y", str(PANEL_H))
    depth_cam = world.spawn_actor(
        depth_bp,
        carla.Transform(carla.Location(x=1.2, z=1.8)),
        attach_to=ego)

    lidar_bp = bp_lib.find("sensor.lidar.ray_cast")
    lidar_bp.set_attribute("channels", "32")
    lidar_bp.set_attribute("range", "30")
    lidar_bp.set_attribute("points_per_second", "120000")
    lidar_bp.set_attribute("rotation_frequency", "15")
    lidar = world.spawn_actor(
        lidar_bp,
        carla.Transform(carla.Location(x=0.0, z=2.4)),
        attach_to=ego)

    latest = {"rgb": None, "depth": None, "points": None}

    def on_rgb(image):
        arr = np.frombuffer(image.raw_data, dtype=np.uint8)
        latest["rgb"] = cv2.cvtColor(
            arr.reshape((image.height, image.width, 4)), cv2.COLOR_BGRA2BGR)

    def on_depth(image):
        latest["depth"] = depth_to_meters(image)

    def on_lidar(meas):
        n = len(meas.raw_data)
        stride = 4 if n % 4 == 0 and n % 3 != 0 else 3
        pts = np.frombuffer(meas.raw_data, dtype=np.float32)
        latest["points"] = pts.reshape(-1, stride)[:, :3].copy()

    rgb_cam.listen(on_rgb)
    depth_cam.listen(on_depth)
    lidar.listen(on_lidar)

    # 5. 录制
    video_path = os.path.join(OUT_DIR, "demo.mp4")
    writer = cv2.VideoWriter(video_path, cv2.VideoWriter_fourcc(*"mp4v"),
                             args.fps, (RGB_W, CANVAS_H))
    total_frames = int(args.duration * args.fps)
    stills = {"still_sunny.png": 0.05, "still_rain.png": 0.55,
              "still_night.png": 0.95}
    stills_done = set()
    t_start = time.time()
    frame_i = 0
    lights_on = False

    try:
        while frame_i < total_frames:
            u = frame_i / max(1, total_frames - 1)
            world.set_weather(weather_at(u))

            # 夜间开车灯（LightState 需显式包装，不能直接传 int）
            if not lights_on and u > 0.6:
                try:
                    state = carla.VehicleLightState(
                        carla.VehicleLightState.Position
                        | carla.VehicleLightState.LowBeam)
                    ego.set_light_state(state)
                    lights_on = True
                except Exception:  # noqa: BLE001 — 车灯失败不影响录制
                    pass

            rgb = latest["rgb"]
            if rgb is None:                     # 等第一帧
                time.sleep(0.1)
                continue

            tr = ego.get_transform()
            fwd = tr.get_forward_vector()
            yaw = np.arctan2(fwd.y, fwd.x)
            v = ego.get_velocity()
            speed = 3.6 * (v.x**2 + v.y**2 + v.z**2) ** 0.5

            canvas = np.zeros((CANVAS_H, RGB_W, 3), np.uint8)
            canvas[0:RGB_H, 0:RGB_W] = rgb

            depth = latest["depth"]
            if depth is not None:
                canvas[RGB_H:CANVAS_H, 0:PANEL_W] = depth_panel(depth)
            pts = latest["points"]
            if pts is not None:
                canvas[RGB_H:CANVAS_H, PANEL_W:2*PANEL_W] = lidar_panel(pts, yaw)

            # HUD
            hud = (f"CARLA 1.0 | {map_.name.split('/')[-1]} | "
                   f"{phase_name(u)} | {speed:4.1f} km/h | "
                   f"t={frame_i/args.fps:5.1f}s")
            cv2.putText(canvas, hud, (10, 24), cv2.FONT_HERSHEY_SIMPLEX,
                        0.55, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.putText(canvas, "DEPTH (m, 0-60)", (10, RGB_H + 18),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (200, 200, 200),
                        1, cv2.LINE_AA)
            cv2.putText(canvas, "LIDAR BEV (+-25 m)", (PANEL_W + 10, RGB_H + 18),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (200, 200, 200),
                        1, cv2.LINE_AA)
            writer.write(canvas)

            # 关键时刻存大图
            for name, uu in stills.items():
                if name not in stills_done and u >= uu:
                    cv2.imwrite(os.path.join(OUT_DIR, name), rgb)
                    stills_done.add(name)
                    meta.append(f"{name} @ t={frame_i/args.fps:.1f}s "
                                f"speed={speed:.0f}km/h")

            frame_i += 1
            # 按目标帧率步进
            target = t_start + frame_i / args.fps
            delay = target - time.time()
            if delay > 0:
                time.sleep(delay)
    finally:
        writer.release()
        rgb_cam.stop(); depth_cam.stop(); lidar.stop()
        for actor in [rgb_cam, depth_cam, lidar, ego] + npcs + \
                [w for w, _ in walkers] + [c for _, c in walkers]:
            try:
                if actor.is_alive:
                    actor.destroy()
            except RuntimeError:
                pass
        world.set_weather(original_weather)

    meta.append(f"video: {video_path}")
    meta.append(f"frames={frame_i} fps={args.fps} "
                f"duration={frame_i/args.fps:.1f}s")
    with open(os.path.join(OUT_DIR, "meta.txt"), "w") as f:
        f.write("\n".join(meta) + "\n")
    print("\n".join(meta))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
