"""CARLA 驾驶实验：自动驾驶 ego 车辆 + NPC 交通流，沿途抓取截图。

输出（默认 ~/tools/carla-scripts/output/）：
  drive_0.png ... drive_4.png   追尾视角 RGB 截图（间隔约 8 秒）
  semantic_0.png                语义分割视角（展示传感器能力）
  meta.txt                      每张截图时 ego 车辆的位置/速度
"""

import argparse
import os
import random
import time

import carla

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=30, help="NPC 车辆数")
    parser.add_argument("--shots", type=int, default=5, help="RGB 截图数")
    args = parser.parse_args()

    random.seed(0)
    os.makedirs(OUT_DIR, exist_ok=True)
    meta_lines = []

    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    map_ = world.get_map()
    spawn_points = map_.get_spawn_points()
    print(f"map: {map_.name}, {len(spawn_points)} spawn points")

    # 晴天黄昏前的光照，画面好看
    weather = world.get_weather()
    weather.cloudiness = 8.0
    weather.precipitation = 0.0
    weather.sun_altitude_angle = 35.0
    world.set_weather(weather)

    # 1. ego 车辆：自动驾驶
    ego_bp = bp_lib.find("vehicle.tesla.model3")
    ego_bp.set_attribute("color", "255,80,0")
    ego = None
    for sp in spawn_points:
        ego = world.try_spawn_actor(ego_bp, sp)
        if ego is not None:
            break
    if ego is None:
        raise RuntimeError("no free spawn point for ego")
    ego.set_autopilot(True)
    print(f"ego spawned: {ego.type_id} id={ego.id}")

    # 2. NPC 交通流
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    npcs = []
    for sp in random.sample(spawn_points, min(args.npc, len(spawn_points))):
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            npcs.append(v)
    print(f"NPC vehicles spawned: {len(npcs)}")

    # 3. 相机：追尾视角 RGB + 语义分割
    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", "1280")
    cam_bp.set_attribute("image_size_y", "720")
    cam_t = carla.Transform(carla.Location(x=-6.5, z=2.8),
                            carla.Rotation(pitch=-14))
    cam = world.spawn_actor(cam_bp, cam_t, attach_to=ego)

    seg_bp = bp_lib.find("sensor.camera.semantic_segmentation")
    seg_bp.set_attribute("image_size_x", "1280")
    seg_bp.set_attribute("image_size_y", "720")
    seg = world.spawn_actor(seg_bp, cam_t, attach_to=ego)

    latest_rgb, latest_seg = {}, {}
    cam.listen(lambda im: latest_rgb.setdefault("f", im))
    seg.listen(lambda im: latest_seg.setdefault("f", im))

    created = [ego, cam, seg] + npcs
    try:
        # 4. 行驶并按间隔截图
        for i in range(args.shots):
            deadline = time.time() + 8.0
            while time.time() < deadline:
                time.sleep(0.2)
            im = latest_rgb.get("f")
            if im is None:
                raise RuntimeError("no RGB frame received")
            path = os.path.join(OUT_DIR, f"drive_{i}.png")
            im.save_to_disk(path)
            v = ego.get_velocity()
            speed_kmh = 3.6 * (v.x**2 + v.y**2 + v.z**2) ** 0.5
            loc = ego.get_location()
            meta_lines.append(
                f"drive_{i}.png  t≈{(i+1)*8}s  pos=({loc.x:.0f},{loc.y:.0f}) "
                f"speed={speed_kmh:.0f} km/h")
            print(meta_lines[-1])

        im = latest_seg.get("f")
        if im is not None:
            im.save_to_disk(os.path.join(OUT_DIR, "semantic_0.png"))
            meta_lines.append("semantic_0.png   语义分割视角")
    finally:
        cam.stop()
        seg.stop()
        for a in created:
            if a.is_alive:
                a.destroy()
    with open(os.path.join(OUT_DIR, "meta.txt"), "w") as f:
        f.write("\n".join(meta_lines) + "\n")
    print(f"done, output in {OUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
