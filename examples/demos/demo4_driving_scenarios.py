"""Demo 4 —— 多场景自动驾驶任务仿真。

同一 ego 车辆在三种环境条件下连续执行城市驾驶任务：
  场景一 · 晴天城市道路（正午强光）
  场景二 · 暴雨低能见度（80% 降水 + 浓雾 + 地面湿滑）
  场景三 · 夜间道路（低照度，车灯开启）
下排副面板实时显示深度相机与语义分割输出，展示传感器在
不同环境条件下的鲁棒性。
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

SCENARIOS = [
    ("场景一 · 晴天城市道路", carla.WeatherParameters.ClearNoon),
    ("场景二 · 暴雨低能见度", carla.WeatherParameters(
        cloudiness=90.0, precipitation=80.0, precipitation_deposits=90.0,
        wetness=100.0, fog_density=35.0, sun_altitude_angle=25.0)),
    ("场景三 · 夜间道路", carla.WeatherParameters(
        cloudiness=40.0, precipitation=0.0, wetness=20.0, fog_density=10.0,
        sun_altitude_angle=-45.0)),
]
PHASE_SEC = 18.0


def depth_to_meters(image):
    arr = np.frombuffer(image.raw_data, dtype=np.uint8)
    arr = arr.reshape((image.height, image.width, 4))
    d = (arr[..., 2].astype(np.float32)
         + arr[..., 1].astype(np.float32) * 256.0
         + arr[..., 0].astype(np.float32) * 65536.0)
    return d / 16777215.0 * 1000.0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=18)
    args = parser.parse_args()

    random.seed(5)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()

    ego_bp = bp_lib.find("vehicle.tesla.model3")
    ego_bp.set_attribute("color", "30,30,30")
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

    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    cam_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    cam = world.spawn_actor(
        cam_bp,
        carla.Transform(carla.Location(x=-5.8, z=2.6),
                        carla.Rotation(pitch=-13)),
        attach_to=ego)

    depth_bp = bp_lib.find("sensor.camera.depth")
    depth_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    depth_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    depth = world.spawn_actor(
        depth_bp, carla.Transform(carla.Location(x=1.2, z=1.8)),
        attach_to=ego)

    seg_bp = bp_lib.find("sensor.camera.semantic_segmentation")
    seg_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    seg_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    seg = world.spawn_actor(
        seg_bp, carla.Transform(carla.Location(x=1.2, z=1.8)),
        attach_to=ego)

    latest = {}
    cam.listen(lambda im: latest.__setitem__(
        "rgb", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))
    depth.listen(lambda im: latest.__setitem__("depth", depth_to_meters(im)))

    def on_seg(im):
        im.convert(carla.ColorConverter.CityScapesPalette)
        latest["seg"] = cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)
    seg.listen(on_seg)

    fps = 15
    total = int(len(SCENARIOS) * PHASE_SEC * fps)
    t0 = time.time()
    frame_i = 0
    lights_on = False
    cur_weather = None

    with dk.Recorder("demo4_driving_scenarios.mp4", fps) as rec:
        while frame_i < total:
            if "rgb" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps
            idx = min(int(t / PHASE_SEC), len(SCENARIOS) - 1)
            name, weather = SCENARIOS[idx]
            if cur_weather is not name:
                world.set_weather(weather)
                cur_weather = name
                print(f"[{t:5.1f}s] switch -> {name}")

            # 夜间开车灯
            if idx == 2 and not lights_on:
                try:
                    ego.set_light_state(carla.VehicleLightState(
                        carla.VehicleLightState.Position
                        | carla.VehicleLightState.LowBeam))
                    lights_on = True
                except Exception:  # noqa: BLE001
                    pass

            vel = ego.get_velocity()
            spd = 3.6 * (vel.x**2 + vel.y**2) ** 0.5

            # 深度伪彩面板
            dpanel = np.zeros((dk.PANEL_H, dk.PANEL_W, 3), np.uint8)
            if latest.get("depth") is not None:
                v = np.clip(latest["depth"] / 60.0, 0, 1)
                dpanel = cv2.applyColorMap((v * 255).astype(np.uint8),
                                           cv2.COLORMAP_TURBO)
            # 语义分割面板
            spanel = np.zeros((dk.PANEL_H, dk.PANEL_W, 3), np.uint8)
            if latest.get("seg") is not None:
                spanel = latest["seg"]

            canvas = dk.composite(latest["rgb"], dpanel, spanel)
            dk.title_bar(canvas, "多场景自动驾驶 · 任务仿真", name)
            dk.panel_label(canvas, "深度相机 (0–60 m)", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "语义分割", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"{name} · 车速 {spd:4.1f} km/h · 交通流 {len(npcs)} 辆 · "
                f"场景 {idx+1}/3 · t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in [cam, depth, seg, ego] + npcs:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
