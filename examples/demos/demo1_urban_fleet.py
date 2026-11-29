"""Demo 1 —— 城市街道多机器人运动。

画面：左侧主视图为 35 m 高空俯瞰（跟随领航机器人），下排左为领航追尾视角、
右为编队遥测面板。4 台机器人在城市街道中编队行驶，Traffic Manager 自动驾驶。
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

TITLE = "城市街道 · 多机器人编队运动"
SUBTITLE = "城区路网"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--fleet", type=int, default=4)
    parser.add_argument("--npc", type=int, default=20)
    parser.add_argument("--duration", type=float, default=45.0)
    args = parser.parse_args()

    random.seed(1)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()

    world.set_weather(carla.WeatherParameters.ClearSunset)

    # 编队：4 台机器人沿道路依次排布
    colors = ["255,80,0", "0,120,255", "60,200,60", "220,220,40"]
    fleet = dk.spawn_fleet(world, bp_lib, args.fleet, spawn_points[3], colors)
    print(f"fleet={len(fleet)}")
    lead = fleet[0]

    # 社会车辆
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    npcs = []
    for sp in random.sample(spawn_points, args.npc):
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            npcs.append(v)

    # 俯瞰相机（挂领航机器人，35 m 高）+ 追尾相机
    bird_bp = bp_lib.find("sensor.camera.rgb")
    bird_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    bird_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    bird = world.spawn_actor(
        bird_bp,
        carla.Transform(carla.Location(z=35.0),
                        carla.Rotation(pitch=-90)),
        attach_to=lead)

    chase_bp = bp_lib.find("sensor.camera.rgb")
    chase_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    chase_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    chase = world.spawn_actor(
        chase_bp,
        carla.Transform(carla.Location(x=-5.5, z=2.4),
                        carla.Rotation(pitch=-12)),
        attach_to=lead)

    latest = {}
    bird.listen(lambda im: latest.__setitem__(
        "bird", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))
    chase.listen(lambda im: latest.__setitem__(
        "chase", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))

    actors = [bird, chase] + fleet + npcs
    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    with dk.Recorder("demo1_urban_fleet.mp4", fps) as rec:
        while frame_i < total:
            if "bird" not in latest or "chase" not in latest:
                time.sleep(0.05)
                continue

            # 遥测面板
            tele = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(tele, "编队遥测", (12, 10), size=20, bold=True)
            for i, v in enumerate(fleet):
                vel = v.get_velocity()
                spd = 3.6 * (vel.x**2 + vel.y**2) ** 0.5
                d = lead.get_location().distance(v.get_location())
                dk.put_text(tele,
                            f"机器人 {i+1}   {spd:5.1f} km/h   间距 {d:5.1f} m",
                            (12, 44 + i * 34), size=17,
                            color=(160, 255, 160))
            lead_tr = lead.get_transform()
            loc = lead_tr.location
            dk.put_text(tele,
                        f"位置 ({loc.x:6.0f}, {loc.y:6.0f})  航向 "
                        f"{int(lead_tr.rotation.yaw):4d}°",
                        (12, dk.PANEL_H - 32), size=16, color=(180, 180, 180))

            canvas = dk.composite(latest["bird"], latest["chase"], tele)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "领航视角", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "编队遥测", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"编队规模 {len(fleet)} 台 · 领航速度 "
                f"{3.6 * (lead.get_velocity().x**2 + lead.get_velocity().y**2) ** 0.5:4.1f} km/h · "
                f"社会车辆 {len(npcs)} 辆 · t={frame_i/fps:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in actors:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
