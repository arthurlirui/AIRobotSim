"""深圳路网（gtashenzhen city.json, OSM 衍生）→ OpenDRIVE .xodr 生成器。

city.json 结构：roads = [class_idx, width_m, lanes, ?, flat_xy, ?, ?]
  - class_idx → roadClasses（motorway=0 … steps=19）
  - flat_xy: 中心线扁平坐标 [x0,y0,x1,y1,...]（本地米制，原点 22.5431N 114.0579E）
  - 坐标系：x 东，z 南（游戏地面平面），转 OpenDRIVE 时 y = -z

输出：可被 CARLA generate_opendrive_world() 运行时加载的 .xodr。
道路用直线段序列逼近中心线折线；路口不建 junction（路带网格交叉即为
视觉路口），车道按宽度折算 1–2 条/向。
"""

import argparse
import json
import math
import os
from collections import Counter

DRIVABLE_CLASSES = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12}  # 机动车道
# footway/path/cycleway/steps/pedestrian/service/busway 排除

CLASS_LANES = {0: 2, 1: 2, 2: 2, 3: 2, 4: 1, 5: 1, 6: 1, 7: 1,
               8: 1, 9: 1, 10: 1, 11: 1, 12: 1}  # 每向车道数


def load_roads(city_json, half_km, min_seg_m=8.0, min_road_m=60.0):
    """按原点周围 half_km 范围过滤可驾驶道路，返回 (折线, 每向车道数, 宽度)。"""
    with open(city_json) as f:
        d = json.load(f)
    roads = []
    for rd in d["roads"]:
        cls, width, lanes = rd[0], rd[1], rd[2]
        if cls not in DRIVABLE_CLASSES:
            continue
        xy = rd[4]
        pts = [(xy[i], -xy[i + 1]) for i in range(0, len(xy), 2)]
        # bbox 过滤：至少一半点在范围内
        inside = sum(1 for x, y in pts
                     if abs(x) <= half_km * 1000 and abs(y) <= half_km * 1000)
        if inside < len(pts) * 0.5:
            continue
        # 去除过密的点（直线段最小长度）
        slim = [pts[0]]
        for p in pts[1:]:
            if math.dist(slim[-1], p) >= min_seg_m:
                slim.append(p)
        if len(slim) < 2:
            continue
        length = sum(math.dist(slim[i], slim[i + 1])
                     for i in range(len(slim) - 1))
        if length < min_road_m:
            continue
        n_lanes = CLASS_LANES.get(cls, 1)
        lane_w = min(max(width / (2 * n_lanes), 2.8), 4.2)
        roads.append((slim, n_lanes, lane_w, d["roadClasses"][cls]))
    return roads


def write_xodr(roads, out_path, name="ShenzhenFutian"):
    """折线道路 → OpenDRIVE 直线段几何（严格对齐 CARLA 可解析的格式）。"""
    Z = "0.0000000000000000e+0"
    parts = []
    parts.append(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<OpenDRIVE>\n'
        f'    <header revMajor="1" revMinor="4" name="{name}" version="1">\n'
        '        <geoReference><![CDATA[+proj=tmerc +lat_0=22.5431 '
        '+lon_0=114.0579 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m '
        '+vunits=m +no_defs ]]></geoReference>\n'
        '    </header>\n')

    def lane_xml(lid, width):
        return (
            f'                    <lane id="{lid}" type="driving" '
            f'level="false">\n'
            f'                        <width sOffset="{Z}" a="{width:.4f}" '
            f'b="{Z}" c="{Z}" d="{Z}"/>\n'
            f'                        <roadMark sOffset="{Z}" type="none" '
            f'material="standard" color="white" laneChange="none"/>\n'
            '                    </lane>')

    for rid, (pts, n_lanes, lane_w, cls_name) in enumerate(roads):
        geoms, s = [], 0.0
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            seg = math.dist(pts[i], pts[i + 1])
            hdg = math.atan2(y1 - y0, x1 - x0)
            geoms.append(
                f'            <geometry s="{s:.4f}" x="{x0:.4f}" '
                f'y="{y0:.4f}" hdg="{hdg:.6f}" length="{seg:.4f}">\n'
                '                <line/>\n'
                '            </geometry>')
            s += seg
        left = "\n".join(lane_xml(i, lane_w) for i in range(1, n_lanes + 1))
        right = "\n".join(lane_xml(-i, lane_w) for i in range(1, n_lanes + 1))
        parts.append(
            f'    <road name="{cls_name}_{rid}" length="{s:.4f}" '
            f'id="{rid}" junction="-1">\n'
            '        <type s="' + Z + '" type="town">\n'
            '            <speed max="35" unit="mph"/>\n'
            '        </type>\n'
            '        <planView>\n' + "\n".join(geoms) + '\n        </planView>\n'
            '        <elevationProfile>\n'
            f'            <elevation s="{Z}" a="{Z}" b="{Z}" c="{Z}" d="{Z}"/>\n'
            '        </elevationProfile>\n'
            '        <lateralProfile>\n'
            f'            <superelevation s="{Z}" a="{Z}" b="{Z}" c="{Z}" '
            f'd="{Z}"/>\n'
            '        </lateralProfile>\n'
            '        <lanes>\n'
            f'            <laneOffset s="{Z}" a="{Z}" b="{Z}" c="{Z}" d="{Z}"/>\n'
            f'            <laneSection s="{Z}">\n'
            '                <left>\n' + left + '\n                </left>\n'
            '                <center>\n'
            '                    <lane id="0" type="none" level="false">\n'
            f'                        <roadMark sOffset="{Z}" type="none" '
            'material="standard" color="white" laneChange="none"/>\n'
            '                    </lane>\n'
            '                </center>\n'
            '                <right>\n' + right + '\n                </right>\n'
            '            </laneSection>\n'
            '        </lanes>\n'
            '    </road>\n')

    parts.append('</OpenDRIVE>\n')
    with open(out_path, "w") as f:
        f.write("".join(parts))
    return len(roads)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--city-json",
                    default="/home/pz03-b-003-pcl/tools/shenzhen-demo/city.json")
    ap.add_argument("--half-km", type=float, default=1.2,
                    help="原点周围半边长（km）")
    ap.add_argument("--out",
                    default="/home/pz03-b-003-pcl/tools/shenzhen-demo/shenzhen_futian.xodr")
    args = ap.parse_args()

    roads = load_roads(args.city_json, args.half_km)
    n = write_xodr(roads, args.out)
    cls_count = Counter(r[3] for r in roads)
    total_km = sum(math.dist(r[0][i], r[0][i + 1])
                   for r in roads for i in range(len(r[0]) - 1)) / 1000
    print(f"roads: {n}  total length: {total_km:.1f} km")
    print("per class:", dict(cls_count.most_common()))
    print(f"written: {args.out} ({os.path.getsize(args.out)/1e6:.1f} MB)")


if __name__ == "__main__":
    main()
