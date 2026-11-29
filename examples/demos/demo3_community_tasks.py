"""Demo 3 —— 社区服务机器人任务仿真（Traffic Manager 稳健版）。

小型配送机器人在社区环境中完成 3 个配送任务：沿路网持续行驶（Traffic
Manager 自动驾驶，稳健处理红绿灯与行人），每行驶一段即停靠一处任务点
（快递驿站 / 社区超市 / 居民楼下），原地执行配送后继续上路，全部完成后
定格收尾。行人在人行道 AI 游走模拟社区人流。
画面：主视图为机器人追尾视角，下排左为俯瞰视角、右为任务面板。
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

TITLE = "社区服务机器人 · 任务执行仿真"
SUBTITLE = "社区配送"

DRIVE_SEC = 15.0        # 每段行驶时长
FIRST_DRIVE_SEC = 10.0  # 第一段稍短，尽快出现任务点
SERVE_SEC = 3.0         # 每次停靠执行时长
TASK_NAMES = ["快递驿站", "社区超市", "居民楼下"]


def nav_loc(world, tries=3):
    for _ in range(tries):
        loc = world.get_random_location_from_navigation()
        if loc is not None:
            return loc
        time.sleep(0.1)
    return None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--walkers", type=int, default=10)
    parser.add_argument("--duration", type=float, default=120.0)  # 安全上限
    args = parser.parse_args()

    random.seed(11)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()

    world.set_weather(carla.WeatherParameters.ClearSunset)

    # ---- 服务机器人：Traffic Manager 自动驾驶 --------------------------
    robot_bp = bp_lib.find("vehicle.mini.cooper")
    robot_bp.set_attribute("color", "240,240,240")
    robot = None
    for sp in spawn_points:
        robot = world.try_spawn_actor(robot_bp, sp)
        if robot is not None:
            break
    print(f"robot: {robot.type_id}")
    robot.set_autopilot(True)
    try:  # 任务机器人限速，观感更贴近社区配送
        tm = client.get_trafficmanager()
        tm.auto_lane_change(robot, True)
        tm.vehicle_percentage_speed_difference(robot, 30.0)
    except Exception:  # noqa: BLE001
        pass

    # ---- 社区行人 --------------------------------------------------------
    walker_bps = [bp for bp in bp_lib.filter("walker.pedestrian.*")]
    ctrl_bp = bp_lib.find("controller.ai.walker")
    walkers = []
    attempts = 0
    while len(walkers) < args.walkers and attempts < args.walkers * 8:
        attempts += 1
        loc = nav_loc(world)
        if loc is None:
            continue
        try:
            w = world.try_spawn_actor(random.choice(walker_bps),
                                      carla.Transform(loc))
            if w is None:
                continue
            c = world.spawn_actor(ctrl_bp, carla.Transform(), attach_to=w)
            c.start()
            dest = nav_loc(world)
            if dest is not None:
                c.go_to_location(dest)
            c.set_max_speed(random.uniform(1.0, 1.4))
            walkers.append((w, c))
        except RuntimeError:
            continue
    print(f"walkers={len(walkers)}")

    # ---- 相机 -------------------------------------------------------------
    chase_bp = bp_lib.find("sensor.camera.rgb")
    chase_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    chase_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    chase = world.spawn_actor(
        chase_bp,
        carla.Transform(carla.Location(x=-4.5, z=2.0),
                        carla.Rotation(pitch=-10)),
        attach_to=robot)

    bird_bp = bp_lib.find("sensor.camera.rgb")
    bird_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    bird_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    bird = world.spawn_actor(
        bird_bp,
        carla.Transform(carla.Location(z=28.0), carla.Rotation(pitch=-90)),
        attach_to=robot)

    latest = {}
    chase.listen(lambda im: latest.__setitem__(
        "chase", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))
    bird.listen(lambda im: latest.__setitem__(
        "bird", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))

    # ---- 任务循环：drive → serve → … → all_done -------------------------
    n_tasks = len(TASK_NAMES)
    phase = "drive"
    drive_until = FIRST_DRIVE_SEC
    serve_until = 0.0
    done_tasks = 0
    served_idx = -1        # 当前正在执行的任务下标（-1 = 尚未停靠）
    task_locs = []         # 停靠点（沿实际路径动态确定）
    all_done_at = None

    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    all_actors = [chase, bird, robot] + [w for w, _ in walkers] + \
        [c for _, c in walkers]

    with dk.Recorder("demo3_community_tasks.mp4", fps) as rec:
        while frame_i < total:
            if "chase" not in latest or "bird" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps

            vel = robot.get_velocity()
            spd = 3.6 * (vel.x**2 + vel.y**2) ** 0.5

            if phase == "drive" and t >= drive_until:
                # 到达本段终点：脱离自动驾驶，原地停靠执行任务
                robot.set_autopilot(False)
                robot.apply_control(carla.VehicleControl(hand_brake=True))
                task_locs.append(robot.get_location())
                served_idx = len(task_locs) - 1
                phase = "serve"
                serve_until = t + SERVE_SEC
                print(f"[{t:5.1f}s] arrive task {served_idx+1} "
                      f"({TASK_NAMES[served_idx]})")
            elif phase == "serve":
                robot.apply_control(carla.VehicleControl(hand_brake=True))
                if t >= serve_until:
                    done_tasks += 1
                    served_idx = -1
                    if done_tasks >= n_tasks:
                        phase = "all_done"
                        all_done_at = t
                        print(f"[{t:5.1f}s] all tasks done")
                    else:
                        robot.set_autopilot(True)
                        phase = "drive"
                        drive_until = t + DRIVE_SEC
            elif phase == "all_done":
                robot.apply_control(carla.VehicleControl(hand_brake=True))
                if t - all_done_at > 3.0:
                    break

            # 任务面板
            panel = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(panel, "任务队列", (12, 10), size=20, bold=True)
            for k, name in enumerate(TASK_NAMES):
                if k < done_tasks:
                    tag, color = "✓ 已完成", (120, 220, 120)
                elif k == served_idx:
                    tag, color = "● 执行中", (255, 220, 90)
                else:
                    tag, color = "○ 待执行", (150, 150, 150)
                dk.put_text(panel, f"任务{k+1}  {name}  {tag}",
                            (12, 44 + k * 30), size=16, color=color)
            state_txt = ("正在执行配送，请稍候 …" if phase == "serve"
                         else "全部任务完成 ✓" if phase == "all_done"
                         else "行驶中 · 前往下一任务点")
            dk.put_text(panel, state_txt, (12, dk.PANEL_H - 56), size=17,
                        color=(160, 255, 160))
            dk.put_text(panel, f"累计完成 {done_tasks}/{n_tasks} · "
                               f"速度 {spd:4.1f} km/h",
                        (12, dk.PANEL_H - 30), size=15, color=(180, 180, 180))

            canvas = dk.composite(latest["chase"], latest["bird"], panel)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "俯瞰视角", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "任务面板", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(canvas, state_txt + f" · t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in all_actors:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}  tasks_completed={done_tasks}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
