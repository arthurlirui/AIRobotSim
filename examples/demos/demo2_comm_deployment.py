"""Demo 2 —— 城市 / 城际无线通信系统部署仿真。

用 AIRobotSim v1.0.0 的 comm 模块（5G NR 信道 + 集群网络仿真器）计算
基站与移动机器人之间的链路质量，并渲染为三维链路可视化：
  - 3 座基站：城区 A 两座（A1/A2）+ 城区 B 一座（B1，城际回传起点）
  - 5 台移动机器人接入网络，链路按 SNR 着色（绿=良好 黄=一般 红=中断）
  - 周期性发起 城区 A → 城区 B 的端到端投递，青色高亮多跳中继路径
画面：高空固定视角主图 + 链路统计面板 + 网络拓扑面板。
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
sys.path.insert(0, dk.REPO)  # noqa: E402  AIRobotSim 仓库（comm 模块）
from comm import create_channel, CommNetworkSimulator, Pose  # noqa: E402

TITLE = "无线通信系统 · 城市组网与城际中继部署"
SUBTITLE = "3.5 GHz NR 信道"

STATION_COLOR = (60, 60, 255)  # 基站红
LINK_GOOD = (80, 220, 80)
LINK_MID = (60, 200, 220)
LINK_BAD = (80, 80, 230)
PATH_HI = (250, 200, 60)  # 多跳路径高亮


def link_color(snr_db):
    if snr_db > 15:
        return LINK_GOOD
    if snr_db > 5:
        return LINK_MID
    return LINK_BAD


def draw_arrow(world, a, b, color, thickness=0.08, life=0.15):
    world.debug.draw_line(
        carla.Location(x=a[0], y=a[1], z=a[2]),
        carla.Location(x=b[0], y=b[1], z=b[2]),
        thickness=thickness, life_time=life,
        color=carla.Color(color[0], color[1], color[2]))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--duration", type=float, default=50.0)
    args = parser.parse_args()

    random.seed(3)
    client = carla.Client(args.host, args.port)
    client.set_timeout(30.0)
    world = client.get_world()
    bp_lib = world.get_blueprint_library()
    map_ = world.get_map()
    spawn_points = map_.get_spawn_points()

    world.set_weather(carla.WeatherParameters.ClearNoon)

    # ---- 节点布置 ------------------------------------------------------
    # 城区 A 基站：取地图中部两个相距 ~120 m 的道路点；城区 B 基站：距 A 最远处
    pts = [sp.location for sp in spawn_points]
    center = pts[0]
    a2_loc = max((p for p in pts[1:] if center.distance(p) < 150),
                 key=lambda p: center.distance(p), default=pts[1])
    b1_loc = max(pts, key=lambda p: center.distance(p))
    stations = {                      # id: (位置, 显示名)
        "A1": (center, "城区A · 基站A1"),
        "A2": (a2_loc, "城区A · 基站A2"),
        "B1": (b1_loc, "城区B · 基站B1（城际回传）"),
    }
    print("A1", center, "A2", a2_loc, "B1", b1_loc,
          "A-B distance", center.distance(b1_loc))

    # 移动机器人（车辆形态的移动节点）5 台，从城区 A 一带出发
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    vehicles = []
    for sp in random.sample(spawn_points[:40], 12):
        if len(vehicles) >= 5:
            break
        v = world.try_spawn_actor(random.choice(vehicle_bps), sp)
        if v is not None:
            v.set_autopilot(True)
            vehicles.append(v)
    print(f"vehicles={len(vehicles)}")

    # ---- AIRobotSim comm 网络仿真器 ------------------------------------
    sim = CommNetworkSimulator(create_channel("nr", carrier_hz=3.5e9))
    for sid, (loc, _) in stations.items():
        sim.add_node(sid, Pose(position=np.array([loc.x, loc.y, loc.z + 25])))
    for i, v in enumerate(vehicles):
        sim.add_node(f"r{i}", Pose(position=np.array([0, 0, 1.5])))

    # ---- 相机：地图中心高空固定广角 ------------------------------------
    all_locs = [s[0] for s in stations.values()] + \
               [v.get_location() for v in vehicles]
    mid = carla.Location(
        x=sum(p.x for p in all_locs) / len(all_locs),
        y=sum(p.y for p in all_locs) / len(all_locs),
        z=0.0)
    span = max(center.distance(b1_loc), 120.0)
    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    cam_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    cam_bp.set_attribute("fov", "90")
    cam = world.spawn_actor(
        cam_bp,
        carla.Transform(carla.Location(x=mid.x - span * 0.35,
                                       y=mid.y - span * 0.5,
                                       z=span * 0.55),
                        carla.Rotation(pitch=-52)))

    latest = {}
    cam.listen(lambda im: latest.__setitem__(
        "main", cv2.cvtColor(np.frombuffer(
            im.raw_data, dtype=np.uint8).reshape((im.height, im.width, 4)),
            cv2.COLOR_BGRA2BGR)))

    # ---- 录制主循环 ------------------------------------------------------
    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    deliveries = []          # (t, DeliveryResult)
    active_path = None       # 当前高亮的多跳路径
    path_expire = 0.0
    hist_snr, hist_delay = [], []
    link_up_hist, link_total_hist = 0, 0

    with dk.Recorder("demo2_comm_deployment.mp4", fps) as rec:
        while frame_i < total:
            if "main" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps

            # 1) 位姿同步 → comm 仿真一步
            poses = {}
            for i, v in enumerate(vehicles):
                loc = v.get_location()
                poses[f"r{i}"] = Pose(position=np.array([loc.x, loc.y, 1.5]))
            snap = sim.step(poses=poses, t=t)
            up = [l for l in snap.links if l.up]
            link_up_hist += len(up)
            link_total_hist += len(snap.links)
            for l in up:
                hist_snr.append(l.snr_db)

            # 2) 三维链路绘制
            def pos_of(nid):
                if nid in stations:
                    p = stations[nid][0]
                    return np.array([p.x, p.y, p.z + 25])
                i = int(nid[1:])
                loc = vehicles[i].get_location()
                return np.array([loc.x, loc.y, loc.z + 1.5])

            drawn = set()
            for l in up:
                key = tuple(sorted((l.tx_id, l.rx_id)))
                if key in drawn:
                    continue
                drawn.add(key)
                a, b = pos_of(l.tx_id), pos_of(l.rx_id)
                inter = "A1" in key and "B1" in key or "A2" in key and "B1" in key
                draw_arrow(world, a, b,
                           PATH_HI if inter else link_color(l.snr_db),
                           thickness=0.25 if inter else 0.08,
                           life=0.2)
            for sid, (loc, _) in stations.items():  # 基站标记
                world.debug.draw_point(
                    carla.Location(x=loc.x, y=loc.y, z=loc.z + 25),
                    size=0.6, life_time=0.2,
                    color=carla.Color(*STATION_COLOR))
                world.debug.draw_string(
                    carla.Location(x=loc.x, y=loc.y, z=loc.z + 27),
                    sid, draw_shadow=False, life_time=0.2,
                    color=carla.Color(255, 255, 255))

            # 3) 周期发起 城区A→城区B 的端到端投递（多跳中继）
            if frame_i % (fps * 5) == 0 and vehicles:
                src = f"r{random.randrange(len(vehicles))}"
                res = sim.send(src, "B1")
                deliveries.append(res)
                if res.delivered:
                    active_path = res.path
                    path_expire = t + 2.5
                    hist_delay.append(res.end_to_end_delay_ms)
            if active_path and t < path_expire:
                for n1, n2 in zip(active_path[:-1], active_path[1:]):
                    draw_arrow(world, pos_of(n1), pos_of(n2), PATH_HI,
                               thickness=0.3, life=0.2)

            # 4) HUD
            n_up = len(up)
            avg_snr = float(np.mean(hist_snr[-200:])) if hist_snr else 0.0
            ok = sum(1 for d in deliveries if d.delivered)
            avg_delay = float(np.mean(hist_delay)) if hist_delay else 0.0
            rate = link_up_hist / max(1, link_total_hist)

            stat = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(stat, "链路统计", (12, 10), size=20, bold=True)
            rows = [
                f"在线链路   {n_up:3d} 条",
                f"链路可靠率 {rate*100:5.1f} %",
                f"平均 SNR   {avg_snr:5.1f} dB",
                f"已投递包   {ok:3d} / {len(deliveries)}",
                f"端到端时延 {avg_delay:5.1f} ms",
            ]
            for i, row in enumerate(rows):
                dk.put_text(stat, row, (12, 44 + i * 32), size=17,
                            color=(160, 255, 160))

            topo = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(topo, "网络拓扑", (12, 10), size=20, bold=True)
            if active_path and t < path_expire:
                dk.put_text(topo, "活动中继路径", (12, 44), size=16,
                            color=(180, 220, 255))
                dk.put_text(topo, " → ".join(active_path), (12, 74),
                            size=15, color=(255, 220, 90))
            else:
                dk.put_text(topo, "等待下一次投递 …", (12, 44), size=16,
                            color=(150, 150, 150))
            comps = snap.summary().get("components", 1) if hasattr(
                snap, "summary") else 1
            dk.put_text(topo, f"连通分量   {comps}", (12, 110), size=16,
                        color=(160, 255, 160))
            dk.put_text(topo, "A1/A2: 城区A 基站  B1: 城区B 基站",
                        (12, dk.PANEL_H - 30), size=14, color=(140, 140, 140))

            canvas = dk.composite(latest["main"], stat, topo)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "链路统计", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "网络拓扑", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"移动节点 {len(vehicles)} 台 · 基站 3 座 · "
                f"城际回传距离 {center.distance(b1_loc):.0f} m · t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in [cam] + vehicles:
        if a.is_alive:
            a.destroy()
    print(f"done: {rec.path}  delivered={sum(1 for d in deliveries if d.delivered)}"
          f"/{len(deliveries)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
