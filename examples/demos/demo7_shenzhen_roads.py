"""Demo 7 —— 深圳路网城市数字孪生驾驶仿真。

真实深圳福田 CBD 路网（OSM 衍生数据 → OpenDRIVE 运行时加载）上：
  - 392 条道路 / 97.3 km 路网（含深南大道等主干道走向）
  - 1,080 栋真实建筑线框体量（含高度数据）
  - ego 车辆 + 12 辆社会车辆自动驾驶，坠落/越界自动重生看门狗
画面：高空俯瞰主视图（跟随 ego，可见路网格局与建筑体量），
下排左为追尾视角、右为路网统计面板（含实时经纬度）。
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
sys.path.insert(0, "/home/pz03-b-003-pcl/tools/carla-scripts/demos")
import demo_kit as dk  # noqa: E402
from make_xodr import load_roads  # noqa: E402

SZ_DIR = "/home/pz03-b-003-pcl/tools/shenzhen-demo"
XODR = os.path.join(SZ_DIR, "shenzhen_futian.xodr")
CITY = os.path.join(SZ_DIR, "city.json")

TITLE = "深圳路网 · 城市数字孪生驾驶仿真"
SUBTITLE = "福田 CBD · 真实路网数据"

ORIGIN_LAT, ORIGIN_LON = 22.5431, 114.0579


def local_to_latlon(x, y):
    lat = ORIGIN_LAT + y / 111_320.0
    lon = ORIGIN_LON + x / (111_320.0 * math.cos(math.radians(ORIGIN_LAT)))
    return lat, lon


def draw_buildings(world, radius_m=1300, life=100.0, batch_per_frame=80):
    """建筑轮廓 → 线框盒（最长边定向包围盒）。分批绘制避免 RPC 洪泛。"""
    with open(CITY) as f:
        data = json.load(f)
    boxes = []
    for b in data["buildings"]:
        ring = b[4][0]
        h = max(b[1], 4.0)
        pts = [(ring[i], -ring[i + 1]) for i in range(0, len(ring), 2)]
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
        if abs(cx) > radius_m or abs(cy) > radius_m:
            continue
        # 最长边方向作为建筑朝向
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
        ex = (max(rx) - min(rx)) / 2
        ey = (max(ry) - min(ry)) / 2
        boxes.append((
            carla.Location(x=cx, y=cy, z=h / 2),
            carla.Rotation(pitch=0.0, yaw=math.degrees(yaw), roll=0.0),
            carla.Vector3D(x=max(ex, 2.0), y=max(ey, 2.0), z=h / 2)))
    print(f"buildings to draw: {len(boxes)}")
    return boxes, life


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    parser.add_argument("--npc", type=int, default=12)
    parser.add_argument("--duration", type=float, default=60.0)
    args = parser.parse_args()

    random.seed(42)
    client = carla.Client(args.host, args.port)
    client.set_timeout(120.0)

    # ---- 深圳路网加载 ----------------------------------------------------
    with open(XODR) as f:
        world = client.generate_opendrive_world(f.read())
    world.set_weather(carla.WeatherParameters.ClearNoon)
    map_ = world.get_map()
    sps = map_.get_spawn_points()
    print(f"深圳路网: {len(sps)} spawn points")

    # ---- 长路优先：ego 与 NPC 放在主干道上 ------------------------------
    roads = load_roads(CITY, half_km=1.2)
    roads.sort(key=lambda r: -sum(math.dist(r[0][i], r[0][i + 1])
                                  for i in range(len(r[0]) - 1)))
    top_ids = set()
    ego_road = roads[0]
    top_ids.add(0)  # placeholder, 用 road_id 匹配
    # 映射：spawn point → 所在道路
    sp_road = {}
    for sp in sps:
        wp = map_.get_waypoint(sp.location)
        if wp is not None:
            sp_road[tuple([sp.location.x, sp.location.y, sp.location.z])] = \
                wp.road_id
    road_len = {}
    for rid, (pts, *_ ) in enumerate(roads):
        road_len[rid] = sum(math.dist(pts[i], pts[i + 1])
                            for i in range(len(pts) - 1))
    # ego：最长道路、靠近道路起点
    ego_rid = max(road_len, key=road_len.get)
    ego_cands = [sp for sp in sps
                 if sp_road.get((sp.location.x, sp.location.y,
                                 sp.location.z)) == ego_rid]
    if not ego_cands:
        ego_cands = list(sps)
    start_pt = roads[ego_rid][0][0]
    ego_sp = min(ego_cands,
                 key=lambda sp: math.hypot(sp.location.x - start_pt[0],
                                           sp.location.y - start_pt[1]))
    print(f"ego road id={ego_rid} ({roads[ego_rid][3]}), "
          f"length={road_len[ego_rid]:.0f} m")

    bp_lib = world.get_blueprint_library()
    ego_bp = bp_lib.find("vehicle.tesla.model3")
    ego_bp.set_attribute("color", "255,80,0")

    # NPC：优先长路（避开 ego 所在道路，避免与追踪驾驶的 ego 冲突）
    long_rids = [r for r in sorted(road_len, key=road_len.get,
                                   reverse=True)[:40] if r != ego_rid]
    vehicle_bps = [bp for bp in bp_lib.filter("vehicle.*")
                   if int(bp.get_attribute("number_of_wheels")) == 4]
    npcs = []

    def spawn_npc():
        cands = [sp for sp in sps if sp_road.get(
            (sp.location.x, sp.location.y, sp.location.z)) in long_rids]
        pool = cands if cands else sps
        for _ in range(20):
            v = world.try_spawn_actor(random.choice(vehicle_bps),
                                      random.choice(pool))
            if v is not None:
                v.set_autopilot(True)
                return v
        return None

    for _ in range(args.npc):
        v = spawn_npc()
        if v is not None:
            npcs.append(v)
    print(f"npcs={len(npcs)}")

    # ---- ego + 相机（整体生成，坠落重生时同样整体重建） -----------------
    bird_bp = bp_lib.find("sensor.camera.rgb")
    bird_bp.set_attribute("image_size_x", str(dk.MAIN_W))
    bird_bp.set_attribute("image_size_y", str(dk.MAIN_H))
    bird_bp.set_attribute("fov", "70")
    bird_t = carla.Transform(carla.Location(z=170.0),
                             carla.Rotation(pitch=-90))
    chase_bp = bp_lib.find("sensor.camera.rgb")
    chase_bp.set_attribute("image_size_x", str(dk.PANEL_W))
    chase_bp.set_attribute("image_size_y", str(dk.PANEL_H))
    chase_t = carla.Transform(carla.Location(x=-7.0, z=3.0),
                              carla.Rotation(pitch=-12))
    latest = {}

    def on_img(key):
        def cb(im):
            latest[key] = cv2.cvtColor(
                np.frombuffer(im.raw_data, dtype=np.uint8).reshape(
                    (im.height, im.width, 4)), cv2.COLOR_BGRA2BGR)
        return cb

    def spawn_ego_with_cams():
        e = world.try_spawn_actor(ego_bp, ego_sp) or \
            world.try_spawn_actor(ego_bp, random.choice(sps))
        # ego 不用 Traffic Manager：无 junction 的运行时路网上 TM 会
        # 冲出道路末端；改用沿中心线的手动追踪驾驶（几何完全已知）
        b = world.spawn_actor(bird_bp, bird_t, attach_to=e)
        c = world.spawn_actor(chase_bp, chase_t, attach_to=e)
        b.listen(on_img("bird"))
        c.listen(on_img("chase"))
        return e, b, c

    ego, bird, chase = spawn_ego_with_cams()

    # ego 路线：所在道路的中心线折线（追踪驾驶）
    ego_route = roads[ego_rid][0]
    route_idx = [1]          # 下一个追踪点索引（按 ego 前进方向）

    def drive_ego():
        """pursuit 控制器：朝前方 15 m 内最近的未过中心线点转向。"""
        loc = ego.get_location()
        tr = ego.get_transform()
        pts = ego_route
        i = route_idx[0]
        while i < len(pts) - 1 and math.hypot(
                loc.x - pts[i][0], loc.y - pts[i][1]) < 12.0:
            i += 1
        route_idx[0] = min(i, len(pts) - 1)
        tx, ty = pts[route_idx[0]]
        desired = math.atan2(ty - loc.y, tx - loc.x)
        err = (desired - math.radians(tr.rotation.yaw) + math.pi) \
            % (2 * math.pi) - math.pi
        steer = max(-0.8, min(0.8, 1.5 * err))
        ego.apply_control(carla.VehicleControl(throttle=0.42,
                                               steer=steer))

    # ---- 建筑线框（分批绘制） -------------------------------------------
    boxes, life = draw_buildings(world)
    box_color = carla.Color(120, 160, 255)
    box_i = [0]

    def draw_box_batch(n):
        end = min(box_i[0] + n, len(boxes))
        for c, rot, ext in boxes[box_i[0]:end]:
            world.debug.draw_box(carla.BoundingBox(c, ext), rot,
                                 thickness=0.08, color=box_color,
                                 life_time=life)
        box_i[0] = end
        return box_i[0] >= len(boxes)

    # ---- 录制主循环 ------------------------------------------------------
    fps = 15
    total = int(args.duration * fps)
    t0 = time.time()
    frame_i = 0
    all_ids = [ego.id] + [v.id for v in npcs]
    n_respawn = 0

    with dk.Recorder("demo7_shenzhen_roads.mp4", fps) as rec:
        while frame_i < total:
            if "bird" not in latest or "chase" not in latest:
                time.sleep(0.05)
                continue
            t = frame_i / fps

            # 分批画建筑（前 8 秒画完）
            if box_i[0] < len(boxes):
                draw_box_batch(30)

            # ego 追踪驾驶（含坠落/销毁即时重生）
            ego_dead = False
            try:
                if ego.get_location().z < -10:
                    ego_dead = True
                else:
                    drive_ego()
            except RuntimeError:
                ego_dead = True
            if ego_dead:
                for cam in (bird, chase):
                    try:
                        cam.stop(); cam.destroy()
                    except RuntimeError:
                        pass
                try:
                    ego, bird, chase = spawn_ego_with_cams()
                    all_ids[0] = ego.id
                    route_idx[0] = 1
                    n_respawn += 1
                except RuntimeError:
                    time.sleep(0.2)
                continue    # 不推进 frame_i，时序无漂移

            # NPC 重生看门狗（每秒）
            if frame_i % fps == 0 and frame_i > 0:
                alive = {a.id: a for a in world.get_actors(all_ids[1:])}
                for i, vid in enumerate(all_ids[1:]):
                    a = alive.get(vid)
                    if a is None or not a.is_alive or \
                            a.get_location().z < -10:
                        if a is not None and a.is_alive:
                            a.destroy()
                        nv = spawn_npc()
                        if nv is not None:
                            npcs[i] = nv
                            all_ids[i + 1] = nv.id
                            n_respawn += 1

            vel = ego.get_velocity()
            spd = 3.6 * (vel.x**2 + vel.y**2) ** 0.5
            loc = ego.get_location()
            lat, lon = local_to_latlon(loc.x, loc.y)
            heading = ego.get_transform().rotation.yaw

            online = sum(1 for a in world.get_actors(all_ids)
                         if a is not None and a.is_alive
                         and a.get_location().z > -10)

            # 路网统计面板
            stat = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
            dk.put_text(stat, "路网统计 · 福田 CBD", (12, 10), size=19,
                        bold=True)
            rows = [
                ("道路", "392 条 / 97.3 km"),
                ("建筑体量", "1,080 栋（真实轮廓与高度）"),
                ("覆盖范围", "2.4 × 2.4 km"),
                ("在线车辆", f"{online} 台"),
                ("已重生", f"{n_respawn} 次"),
            ]
            for i, (k, v) in enumerate(rows):
                dk.put_text(stat, k, (12, 42 + i * 26), size=14,
                            color=(140, 140, 140))
                dk.put_text(stat, v, (110, 42 + i * 26), size=14,
                            color=(200, 200, 200))
            dk.put_text(stat, f"位置  N{lat:.4f}°  E{lon:.4f}°",
                        (12, dk.PANEL_H - 50), size=16, color=(160, 255, 160))
            dk.put_text(stat, f"车速 {spd:4.1f} km/h · 航向 {int(heading):4d}°",
                        (12, dk.PANEL_H - 26), size=14, color=(200, 200, 200))

            canvas = dk.composite(latest["bird"], latest["chase"], stat)
            dk.title_bar(canvas, TITLE, SUBTITLE)
            dk.panel_label(canvas, "车端视角", 10, dk.MAIN_H + 6)
            dk.panel_label(canvas, "路网统计", dk.PANEL_W + 10, dk.MAIN_H + 6)
            dk.status_line(
                canvas,
                f"真实路网数据驱动 · 车速 {spd:4.1f} km/h · "
                f"在线车辆 {online} · t={t:4.1f}s")
            rec.write(canvas)
            frame_i += 1
            delay = t0 + frame_i / fps - time.time()
            if delay > 0:
                time.sleep(delay)

    for a in [bird, chase] + [v for v in npcs if v.is_alive] + \
            ([ego] if ego.is_alive else []):
        try:
            a.destroy()
        except RuntimeError:
            pass
    print(f"done: {rec.path}  respawns={n_respawn}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
