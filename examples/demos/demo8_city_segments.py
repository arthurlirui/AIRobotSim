"""Demo 8 —— 十类机器人任务全景 · 城市与社区段（1–8 段）。

8 种不同形态的机器人（乘用/重货/轻货/应急/消防/警务/微型四轮/两轮）在
真实深圳福田路网上完成各自任务：每段约 20 s——段落卡 → 前往 → 作业停靠
→ 完成返程；pursuit 追踪驾驶沿真实道路中心线（Demo 7 已验证方案）。
家庭段（人形/无人机，第 9–10 段）由 demo8_home_robots.py 单独渲染，
最终由 demo8_merge.py 拼合成完整成片。
"""

import argparse
import json
import math
import os
import random
import sys
import time

import carla
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import demo_kit as dk  # noqa: E402
from make_xodr import load_roads  # noqa: E402

SZ_DIR = "/home/pz03-b-003-pcl/tools/shenzhen-demo"
XODR = os.path.join(SZ_DIR, "shenzhen_futian.xodr")
CITY = os.path.join(SZ_DIR, "city.json")

ORIGIN_LAT, ORIGIN_LON = 22.5431, 114.0579
FPS = 15
SEG_SEC = 20.0
CARD_SEC = 2.0          # 段落卡时长

# 8 个城市/社区机器人段：形态 → 任务 → 适配道路等级
SEGMENTS = [
    dict(idx=1, name="Robotaxi 自动驾驶出租车", env="城市", form="乘用车",
         task="CBD 载客运营", bp="vehicle.taxi.ford", color="255,220,60",
         phases=["前往乘客上车点", "乘客上车 · 送往目的地", "乘客下车 · 订单完成"],
         road_classes=("primary", "secondary", "trunk")),
    dict(idx=2, name="干线物流货车", env="城市", form="重型卡车",
         task="城际干线货运", bp="vehicle.fuso.mitsubishi", color="200,60,60",
         phases=["驶入干线货运通道", "场站装卸 · 干线转运", "满载出发 · 驶向城际"],
         road_classes=("trunk", "primary")),
    dict(idx=3, name="末端配送车", env="城市", form="厢式货车",
         task="商圈末端集散配送", bp="vehicle.sprinter.mercedes", color="240,240,240",
         phases=["前往商圈集散点", "分拣装载 · 末端派送", "配送完成 · 前往下一站"],
         road_classes=("primary", "secondary", "tertiary")),
    dict(idx=4, name="应急救护机器人", env="城市", form="救护车",
         task="应急医疗出动", bp="vehicle.ambulance.ford", color="250,250,250",
         phases=["接到呼叫 · 紧急出动", "抵达现场 · 伤员处置", "转运医院 · 任务移交"],
         road_classes=("primary", "trunk")),
    dict(idx=5, name="消防机器人", env="城市", form="消防车",
         task="火警出动与部署", bp="vehicle.firetruck.actors", color="220,40,40",
         phases=["火警接入 · 紧急出动", "抵达火场 · 展开部署", "压制火情 · 现场戒备"],
         road_classes=("trunk", "primary")),
    dict(idx=6, name="安防巡逻机器人", env="社区", form="警务车",
         task="社区治安巡逻", bp="vehicle.dodgecop.charger", color="60,60,60",
         phases=["开始巡逻路线", "盘查登记 · 异常上报", "巡逻完成 · 返回驻点"],
         road_classes=("secondary", "tertiary", "primary")),
    dict(idx=7, name="社区配送机器人", env="社区", form="微型四轮",
         task="无人配送上门", bp="vehicle.mini.cooper", color="255,80,0",
         phases=["前往取货驿站", "装载包裹 · 楼栋派送", "送达签收 · 返回驿站"],
         road_classes=("tertiary", "secondary", "residential")),
    dict(idx=8, name="即时配送机器人", env="社区", form="两轮踏板车",
         task="社区即时配送", bp="vehicle.vespa.zx125", color="60,180,80",
         phases=["接单取餐 · 即时出动", "穿行街区 · 送达楼下", "送达完成 · 接下一单"],
         road_classes=("tertiary", "secondary", "residential")),
]


def local_to_latlon(x, y):
    lat = ORIGIN_LAT + y / 111_320.0
    lon = ORIGIN_LON + x / (111_320.0 * math.cos(math.radians(ORIGIN_LAT)))
    return lat, lon


def pick_roads():
    """为每段选一条适配等级、够长、尽量不同的道路。"""
    roads = load_roads(CITY, half_km=1.2)
    by_len = sorted(
        [(sum(math.dist(p[0][i], p[0][i + 1]) for i in range(len(p[0]) - 1)),
         i, p) for i, p in enumerate(roads)], key=lambda t: -t[0])
    used = set()
    picked = []
    for seg in SEGMENTS:
        road = None
        for length, i, p in by_len:
            if p[3] in seg["road_classes"] and length > 450 and i not in used:
                road = (length, i, p)
                break
        if road is None:                       # 放宽：任何长路
            for length, i, p in by_len:
                if length > 450 and i not in used:
                    road = (length, i, p)
                    break
        used.add(road[1])
        picked.append(road)
    return picked


def draw_buildings(world, radius_m=1000, life=1200.0):
    with open(CITY) as f:
        data = json.load(f)
    n = 0
    for b in data["buildings"]:
        ring = b[4][0]
        h = max(b[1], 4.0)
        pts = [(ring[i], -ring[i + 1]) for i in range(0, len(ring), 2)]
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
        if abs(cx) > radius_m or abs(cy) > radius_m:
            continue
        best_len, yaw = 0.0, 0.0
        for i in range(len(pts)):
            dx = pts[(i + 1) % len(pts)][0] - pts[i][0]
            dy = pts[(i + 1) % len(pts)][1] - pts[i][1]
            if dx * dx + dy * dy > best_len:
                best_len = dx * dx + dy * dy
                yaw = math.atan2(dy, dx)
        c, s = math.cos(-yaw), math.sin(-yaw)
        rx = [p[0] * c - p[1] * s for p in pts]
        ry = [p[0] * s + p[1] * c for p in pts]
        ext = carla.Vector3D(x=max((max(rx) - min(rx)) / 2, 2.0),
                             y=max((max(ry) - min(ry)) / 2, 2.0), z=h / 2)
        world.debug.draw_box(
            carla.BoundingBox(carla.Location(x=cx, y=cy, z=h / 2), ext),
            carla.Rotation(pitch=0.0, yaw=math.degrees(yaw), roll=0.0),
            thickness=0.08, color=carla.Color(120, 160, 255), life_time=life)
        n += 1
        if n % 200 == 0:
            time.sleep(0.05)                    # 分批节流，避免 RPC 洪泛
    return n


def title_card(canvas, seg):
    """段落卡：序号 + 机器人名 + 环境与任务。"""
    card = np.zeros_like(canvas)
    dk.put_text(card, f"{seg['idx']:02d} / 10", (60, 110), size=40,
                color=(120, 200, 120), bold=True)
    dk.put_text(card, seg["name"], (60, 190), size=52, bold=True)
    dk.put_text(card, f"环境  {seg['env']}   ·   形态  {seg['form']}",
                (60, 300), size=26, color=(200, 200, 200))
    dk.put_text(card, f"任务  {seg['task']}", (60, 345), size=26,
                color=(160, 255, 160))
    cv2.rectangle(card, (48, 96), (48 + 620, 96 + 250), (90, 90, 90), 1)
    dk.put_text(card, dk.BRAND, (dk.CANVAS_W - 14 - len(dk.BRAND) * 11,
                                 dk.CANVAS_H - 30), size=18, bold=True)
    return card


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--only", type=int, default=0,
                        help="只录制指定段（调试用，0=全部）")
    args = parser.parse_args()

    random.seed(8)
    client = carla.Client(args.host, args.port)
    client.set_timeout(120.0)
    with open(XODR) as f:
        world = client.generate_opendrive_world(f.read())
    world.set_weather(carla.WeatherParameters.ClearSunset)
    map_ = world.get_map()
    sps = map_.get_spawn_points()
    print(f"深圳路网: {len(sps)} spawn points")

    n_b = draw_buildings(world)
    print(f"buildings drawn: {n_b}")

    roads = pick_roads()
    bp_lib = world.get_blueprint_library()

    seg_total = int(SEG_SEC * FPS)
    card_frames = int(CARD_SEC * FPS)

    with dk.Recorder("demo8_city_segments.mp4", FPS) as rec:
        for si, seg in enumerate(SEGMENTS):
            if args.only and seg["idx"] != args.only:
                continue
            length, rid, road = roads[si]
            pts, n_lanes, lane_w, cls_name = road
            print(f"segment {seg['idx']}: {seg['name']}  road={cls_name}"
                  f"({length:.0f}m)")

            # spawn 点：该道路上最靠近起点的地图生成点
            wp_sp = {}
            for sp in sps:
                wp = map_.get_waypoint(sp.location)
                if wp is not None and wp.road_id == rid:
                    wp_sp[math.hypot(sp.location.x - pts[0][0],
                                     sp.location.y - pts[0][1])] = sp
            if wp_sp:
                sp = wp_sp[min(wp_sp)]
            else:
                sp = carla.Transform(
                    carla.Location(x=pts[0][0], y=pts[0][1], z=0.4),
                    carla.Rotation(yaw=math.degrees(math.atan2(
                        pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]))))

            bp = bp_lib.find(seg["bp"])
            if bp.has_attribute("color"):
                try:
                    bp.set_attribute("color", seg["color"])
                except ValueError:
                    pass
            veh = world.try_spawn_actor(bp, sp)
            if veh is None:                     # 大车 spawn 失败时顺移重试
                for off in (3.0, 6.0, 10.0):
                    sp2 = carla.Transform(
                        carla.Location(sp.location.x, sp.location.y,
                                       sp.location.z + off),
                        sp.rotation)
                    veh = world.try_spawn_actor(bp, sp2)
                    if veh is not None:
                        break
            if veh is None:
                print(f"  spawn FAILED, skip segment {seg['idx']}")
                continue
            time.sleep(0.8)                     # 等物理稳定

            # 相机
            big = seg["form"] in ("重型卡车", "消防车")
            chase_t = carla.Transform(carla.Location(x=-11.0 if big else -6.5,
                                                     z=3.6 if big else 2.4),
                                      carla.Rotation(pitch=-13))
            cam_bp = bp_lib.find("sensor.camera.rgb")
            cam_bp.set_attribute("image_size_x", str(dk.MAIN_W))
            cam_bp.set_attribute("image_size_y", str(dk.MAIN_H))
            chase = world.spawn_actor(cam_bp, chase_t, attach_to=veh)
            bird_bp = bp_lib.find("sensor.camera.rgb")
            bird_bp.set_attribute("image_size_x", str(dk.PANEL_W))
            bird_bp.set_attribute("image_size_y", str(dk.PANEL_H))
            bird = world.spawn_actor(
                bird_bp, carla.Transform(carla.Location(z=70.0),
                                         carla.Rotation(pitch=-90)),
                attach_to=veh)
            latest = {}

            def on_img(key):
                def cb(im):
                    latest[key] = cv2.cvtColor(np.frombuffer(
                        im.raw_data, dtype=np.uint8).reshape(
                        (im.height, im.width, 4)), cv2.COLOR_BGRA2BGR)
                return cb
            chase.listen(on_img("chase"))
            bird.listen(on_img("bird"))

            # pursuit 追踪
            route_idx = [1]

            def drive():
                loc = veh.get_location()
                tr = veh.get_transform()
                i = route_idx[0]
                while i < len(pts) - 1 and math.hypot(
                        loc.x - pts[i][0], loc.y - pts[i][1]) < 12.0:
                    i += 1
                route_idx[0] = min(i, len(pts) - 1)
                tx, ty = pts[route_idx[0]]
                desired = math.atan2(ty - loc.y, tx - loc.x)
                err = ((desired - math.radians(tr.rotation.yaw) + math.pi)
                       % (2 * math.pi)) - math.pi
                veh.apply_control(carla.VehicleControl(
                    throttle=0.38, steer=max(-0.7, min(0.7, 1.4 * err))))

            # 阶段节奏：卡片 → 前往 → 作业 → 返程
            ph1_end = card_frames + int(5.5 * FPS)
            ph2_end = ph1_end + int(3.0 * FPS)

            t0 = time.time()
            for f in range(seg_total):
                t = f / FPS
                # 驾驶/停靠
                try:
                    if f < ph1_end:
                        drive()
                    elif f < ph2_end:
                        veh.apply_control(carla.VehicleControl(hand_brake=True))
                    else:
                        drive()
                except RuntimeError:
                    break

                phase_i = 0 if f < ph1_end else (1 if f < ph2_end else 2)
                vel = veh.get_velocity()
                spd = 3.6 * (vel.x ** 2 + vel.y ** 2) ** 0.5
                loc = veh.get_location()
                lat, lon = local_to_latlon(loc.x, loc.y)

                panel = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
                dk.put_text(panel, "任务阶段", (12, 10), size=20, bold=True)
                for k, ph in enumerate(seg["phases"]):
                    tag = "●" if k == phase_i else ("✓" if k < phase_i else "○")
                    color = (255, 220, 90) if k == phase_i else (
                        (120, 220, 120) if k < phase_i else (150, 150, 150))
                    dk.put_text(panel, f"{tag} {ph}", (12, 44 + k * 30),
                                size=15, color=color)
                dk.put_text(panel, f"形态  {seg['form']}", (12, 152),
                            size=14, color=(160, 160, 160))
                dk.put_text(panel, f"位置  N{lat:.4f}°  E{lon:.4f}°",
                            (12, dk.PANEL_H - 48), size=15,
                            color=(160, 255, 160))
                dk.put_text(panel, f"车速 {spd:4.1f} km/h · 深圳福田路网",
                            (12, dk.PANEL_H - 24), size=13,
                            color=(180, 180, 180))

                if "chase" in latest and "bird" in latest:
                    canvas = dk.composite(latest["chase"], latest["bird"],
                                          panel)
                    dk.title_bar(canvas,
                                 f"{seg['idx']}/10 · {seg['name']}",
                                 f"{seg['env']} · {seg['task']}")
                    dk.panel_label(canvas, "俯瞰视角", 10, dk.MAIN_H + 6)
                    dk.panel_label(canvas, "任务阶段", dk.PANEL_W + 10,
                                   dk.MAIN_H + 6)
                    dk.status_line(
                        canvas, f"{seg['phases'][phase_i]} · {spd:4.1f} km/h"
                                f" · t={t:4.1f}s")
                    if f < card_frames:
                        canvas = title_card(canvas, seg)
                    rec.write(canvas)

                delay = t0 + (f + 1) / FPS - time.time()
                if delay > 0:
                    time.sleep(delay)

            for a in (chase, bird):
                try:
                    a.stop(); a.destroy()
                except RuntimeError:
                    pass
            try:
                veh.destroy()
            except RuntimeError:
                pass
            print(f"  segment {seg['idx']} done ({time.time()-t0:.1f}s)")

    print(f"done: {rec.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
