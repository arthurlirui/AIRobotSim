"""Demo 6 —— 城市数字孪生 · 昼夜循环。

固定高空机位延时摄影：太阳从正午沉入地平线进入夜晚，45 秒内完成
"正午 → 黄昏 → 夜晚"的完整光照过渡；交通流持续运行，入夜后全部
车辆自动开启车灯，路灯随日照变化点亮。
下排副面板：街景近景视角 + 环境状态面板（模拟时刻 / 光照阶段 /
环境参数）。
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

TITLE = "城市数字孪生 · 昼夜循环"
SUBTITLE = "环境光照仿真"

SUN_START, SUN_END = 60.0, -35.0   # 太阳高度角：正午 → 夜晚


def sun_altitude(u):
    return SUN_START + (SUN_END - SUN_START) * u


def sim_clock(alt):
    """太阳高度角 → 模拟时刻（60°=12:00，0°≈18:00，-35°≈23:00）。"""
    hour = 12.0 + (SUN_START - alt) * 11.0 / (SUN_START - SUN_END)
    hh = int(hour) % 24
    mm = int((hour - int(hour)) * 60)
    return f"{hh:02d}:{mm:02d}"


def phase_of(alt):
    if alt > 25:
        return "正午 · 顶光"
    if alt > 5:
        return "午后 · 斜阳"
    if alt > -5:
        return "黄昏 · 金色时刻"
    if alt > -20:
        return "暮色 · 蓝调时刻"
    return "夜晚 · 人工光照"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=24)
    parser.add_argument("--duration", type=float, default=50.0)
    args = parser.parse_args()

    random.seed(21)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()

    # 交通流
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    vehicles = []
    for sp in random.sample(spawn_points, args.npc):
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            vehicles.append(v)
    print(f"vehicles={len(vehicles)}")

    # 高空固定机位（取全体车辆包围盒中心的上方）
    locs = [v.get_location() for v in vehicles]
    cx = sum(p.x for p in locs) / len(locs)
    cy = sum(p.y for p in locs) / len(locs)
    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    cam_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    cam_bp.set_attribute("fov", "80")
    cam = world.spawn_actor(
        cam_bp,
        carla.Transform(carla.Location(x=cx - 55.0, y=cy - 55.0, z=38.0),
                        carla.Rotation(yaw=40.0, pitch=-28.0)))

    # 街景近景机位（挂在一台车前上方）
    street_bp = bp_lib.find("sensor.camera.rgb")
    street_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    street_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    street = world.spawn_actor(
        street_bp,
        carla.Transform(carla.Location(x=-4.5, z=2.2),
                        carla.Rotation(pitch=-8)),
        attach_to=vehicles[0])

    latest = {}
    cam.listen(lambda im: latest.__setitem__(
        "main", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))
    street.listen(lambda im: latest.__setitem__(
        "street", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))

    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    lights_on = False
    cur_alt = None

    with dk.Recorder("demo6_day_night_cycle.mp4", fps) as rec:
        while frame_i < total:
            if "main" not in latest or "street" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps
            u = frame_i / max(1, total - 1)
            alt = sun_altitude(u)

            # 太阳方位角随时间西移
            world.set_weather(carla.WeatherParameters(
                cloudiness=12.0, precipitation=0.0, wetness=0.0,
                fog_density=4.0,
                sun_altitude_angle=alt,
                sun_azimuth_angle=180.0 + 120.0 * u))

            # 入夜开全城车灯
            if not lights_on and alt < -2.0:
                for v in vehicles:
                    try:
                        v.set_light_state(carla.VehicleLightState(
                            carla.VehicleLightState.Position
                            | carla.VehicleLightState.LowBeam))
                    except Exception:  # noqa: BLE001
                        pass
                lights_on = True
                print(f"[{t:5.1f}s] vehicle lights on")

            if cur_alt is None or abs(alt - cur_alt) > 1.0:
                cur_alt = alt
                print(f"[{t:5.1f}s] sun_alt={alt:6.1f}  {phase_of(alt)}")

            # 环境状态面板
            env = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(env, "环境状态", (12, 10), size=20, bold=True)
            clock = sim_clock(alt)
            dk.put_text(env, f"模拟时刻   {clock}", (12, 48), size=22,
                        color=(160, 255, 160))
            dk.put_text(env, f"光照阶段   {phase_of(alt)}", (12, 84),
                        size=17, color=(220, 220, 220))
            rows = [
                ("太阳高度角", f"{alt:6.1f}°"),
                ("太阳方位角", f"{180.0 + 120.0 * u:6.1f}°"),
                ("云量", "12 %"),
                ("能见度雾度", "4 dB"),
                ("车灯状态", "已开启" if lights_on else "关闭"),
            ]
            for i, (k, v) in enumerate(rows):
                dk.put_text(env, k, (12, 124 + i * 20), size=14,
                            color=(140, 140, 140))
                dk.put_text(env, v, (140, 124 + i * 20), size=14,
                            color=(200, 200, 200))
            # 时钟进度条
            prog = int((dk.PANEL_W - 24) * u)
            cv2.rectangle(env, (12, dk.PANEL_H - 18),
                          (12 + dk.PANEL_W - 24, dk.PANEL_H - 14),
                          (70, 70, 70), -1)
            cv2.rectangle(env, (12, dk.PANEL_H - 18), (12 + prog,
                                                       dk.PANEL_H - 14),
                          (80, 200, 80), -1)

            canvas = dk.composite(latest["main"], latest["street"], env)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "街景近景", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "环境状态", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"{phase_of(alt)} · 模拟时刻 {clock} · 交通流 {len(vehicles)} 辆 · "
                f"t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in [cam, street] + vehicles:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
