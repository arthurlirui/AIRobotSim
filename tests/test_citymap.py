"""
Tests for the citymap package: OSM loading, road network routing, building
white-model queries, block-wise 3DGS city, zones and the CityMap facade.

Run standalone:  python -m tests.test_citymap
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import (  # noqa: E402
    CityMap, GaussianCity, RoadNetwork, Zone, ZoneSet,
)
from citymap.osm_loader import OsmLoader  # noqa: E402
from core.gaussian_splat_env import GaussianSplatEnv  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _load_city() -> CityMap:
    return CityMap.from_osm(MINI_CITY)


def test_osm_loading():
    city = OsmLoader().load(MINI_CITY)
    assert len(city.buildings) == 16, f"expected 16 buildings, got {len(city.buildings)}"
    assert len(city.roads) == 6, f"expected 6 roads, got {len(city.roads)}"
    # buildings carry heights derived from levels
    assert all(b.height > 0 for b in city.buildings)
    # local ENU frame: city spans roughly ±200 m
    xmin, ymin, xmax, ymax = city.bounds
    assert -210 < xmin < -190 and 190 < xmax < 210, city.bounds
    assert -210 < ymin < -190 and 190 < ymax < 210, city.bounds


def test_road_network():
    cm = _load_city()
    net = cm.roads
    # 9 shared intersections + 12 endpoints
    assert net.n_nodes == 21, f"expected 21 nodes, got {net.n_nodes}"
    # 24 segments × 2 directions (no oneway roads)
    assert net.n_edges == 48, f"expected 48 directed edges, got {net.n_edges}"

    # routing across intersections: Manhattan distance on the grid
    src = net.nearest_node((-200.0, -150.0))
    dst = net.nearest_node((200.0, 150.0))
    path = net.shortest_path(src, dst)
    assert path is not None and len(path) >= 5
    length = net.path_length(path)
    assert 650 < length < 750, f"unexpected route length {length}"
    assert length >= np.hypot(400.0, 300.0)

    # drivable subgraph keeps cars off nothing here, but must stay connected
    car_net = net.drivable_subgraph("car")
    assert car_net.n_nodes == net.n_nodes

    # nearest edge snaps to a road segment
    e = net.nearest_node((-150.0, -100.0))
    dist = float(np.linalg.norm(net.node_pos[e] - np.array([-150.0, -100.0])))
    assert dist < 60.0


def test_building_queries():
    cm = _load_city()
    # point-in-building collision
    assert cm.check_point_collision(np.array([-110.0, -110.0, 5.0]))
    assert not cm.check_point_collision(np.array([-150.0, -100.0, 5.0]))  # on road
    # roof query
    h = cm.roof_height_at(-110.0, -110.0)
    assert h > 0, "expected a roof hit inside a building footprint"
    assert cm.roof_height_at(-150.0, -100.0) == 0.0       # road: no building

    # horizontal ray hits the west wall of the first block building
    hit = cm.ray_cast(np.array([-195.0, -100.0, 1.5]),
                      np.array([1.0, 0.0, 0.0]), 400.0)
    assert hit is not None and 55 < hit < 60, f"unexpected wall hit {hit}"

    # same ray through a building gap misses
    gap = cm.ray_cast(np.array([-195.0, -75.0, 1.5]),
                      np.array([1.0, 0.0, 0.0]), 400.0)
    assert gap is None

    # batch and scalar ray casts agree
    origins = np.array([[-195.0, -100.0, 1.5], [-195.0, -75.0, 1.5]])
    dirs = np.array([[1.0, 0.0, 0.0], [1.0, 0.0, 0.0]])
    batch = cm.ray_cast_batch(origins, dirs, 400.0)
    assert np.isclose(batch[0], hit)
    assert not np.isfinite(batch[1])

    # ground plane injection gives LiDAR ground returns
    ground = cm.ray_cast_batch(
        np.array([[0.0, 0.0, 10.0]]), np.array([[0.0, 0.0, -1.0]]),
        100.0, include_ground=True)
    assert np.isclose(ground[0], 10.0)


def test_gs_city_blocks():
    env = GaussianSplatEnv.create_flat_ground(size=20.0)
    city = GaussianCity.from_env(env, size=20.0)
    assert city.blocks["b0"].contains(0.0, 0.0)
    # 地面 splat 顶面 = 0 + scale_z(0.02)。旧断言 ==0.0 恰好编码了尺度
    # 索引 bug（修复前 (0,0) 列查不到任何地面 splat，落回 ground_level）
    assert abs(city.height_at(0.0, 0.0)) < 0.1
    # cross-block ray: single block here, but the routing must not crash
    assert city.ray_cast(np.array([-5.0, 0.0, 0.5]),
                         np.array([1.0, 0.0, 0.0]), 15.0) is None


def test_zones():
    zs = ZoneSet()
    zs.add_rectangle("nofly", -50, -50, 50, 50, min_alt=0, max_alt=120)
    assert zs.zone_of(np.array([0.0, 0.0, 50.0])) == "nofly"
    assert zs.zone_of(np.array([0.0, 0.0, 200.0])) == "ground"  # above band
    assert zs.zone_of(np.array([100.0, 0.0, 50.0])) == "ground"
    with np.testing.assert_raises(ValueError):
        Zone("bogus", np.zeros((4, 2)))


def test_citymap_facade():
    cm = _load_city()
    # coordinate round trip
    lat, lon, alt = 31.2310, 121.4740, 5.0
    p = cm.to_enu(lat, lon, alt)
    back = cm.to_wgs84(p)
    assert abs(back[0] - lat) < 1e-9 and abs(back[1] - lon) < 1e-9
    assert 20 < p[0] < 40 and 60 < p[1] < 80   # ≈(29 m east, 66 m north)

    # stats + flat fallback
    stats = cm.stats()
    assert stats["buildings"] == 16 and stats["road_nodes"] == 21
    flat = CityMap.from_flat(size=50.0)
    # 地面 splat 顶面（0 + scale_z）——同 test_gs_city_blocks 的容差说明
    assert abs(flat.height_at(0, 0)) < 0.1
    assert flat.check_point_collision(np.array([0, 0, 1.0])) is False

    # facade is GaussianSplatEnv-compatible for comm LOS usage
    assert callable(cm.ray_cast) and callable(cm.collision)
    assert cm.collision(np.array([-110.0, -110.0, 5.0])) != []


def test_maxspeed_units():
    """maxspeed 单位对照组：OSM 裸数值是 km/h，字段语义是 m/s。

    旧代码把 "80" 直接当 m/s（≈288 km/h）；"50 mph" 走 float() 抛异常
    落入死分支。此处用 TR/OSM 语义真值做强制断言（审查 H14 回归）。
    """
    osm = """<osm>
<node id="1" lat="22.5" lon="114.0"/><node id="2" lat="22.5" lon="114.001"/>
<node id="3" lat="22.5001" lon="114.0"/><node id="4" lat="22.5001" lon="114.001"/>
<way id="10"><nd ref="1"/><nd ref="2"/><tag k="highway" v="trunk"/><tag k="maxspeed" v="80"/></way>
<way id="11"><nd ref="3"/><nd ref="4"/><tag k="highway" v="primary"/><tag k="maxspeed" v="50 mph"/></way>
</osm>"""
    city = OsmLoader().loads(osm)
    speeds = {r.id: r.speed_limit for r in city.roads}
    assert abs(speeds[10] - 80.0 / 3.6) < 0.01, \
        f'"80" (km/h) 应解析为 22.2 m/s，得到 {speeds[10]}'
    assert abs(speeds[11] - 50.0 * 0.44704) < 0.01, \
        f'"50 mph" 应解析为 22.4 m/s，得到 {speeds[11]}'
    print(f"  [PASS] maxspeed 单位对照组: \"80\"→{speeds[10]:.1f} m/s, "
          f"\"50 mph\"→{speeds[11]:.1f} m/s")


def test_city_detail():
    """程序化细节层：风格 / 树木 / 行人 / 路灯（确定性 + 契约）。"""
    from citymap import city_detail

    cm = _load_city()
    d1 = city_detail(cm, n_peds=24, n_cars=18)
    d2 = city_detail(cm, n_peds=24, n_cars=18)
    import json
    assert json.dumps(d1, sort_keys=True) == json.dumps(d2, sort_keys=True), \
        "city_detail 必须种子确定（同一城市重生成结果一致）"

    # 建筑风格：每栋都有，样式受高度分档
    assert len(d1["styles"]) == cm.buildings.n_buildings
    for s, h in zip(d1["styles"], cm.buildings.heights):
        assert s["style"] in ("office", "residential", "commercial",
                              "landmark")
        assert len(s["color"]) == 3 and all(0 < c <= 1 for c in s["color"])
        if h >= 55:
            assert s["style"] == "landmark"

    # 树木：三种物种都在，且不落在建筑内
    species = {t["species"] for t in d1["trees"]}
    assert species == {"deciduous", "conifer", "palm"}, species
    assert all(0.5 <= t["scale"] <= 1.5 for t in d1["trees"])
    for t in d1["trees"]:
        inside = cm.buildings.intersects_point(
            np.array([t["pos"][0], t["pos"][1], 0.0]), radius=1.0)
        assert not inside, f"tree {t['pos']} 落在建筑内"

    # 行人：路径至少 2 点、带速度与相位，路径点必须有限
    assert d1["peds"], "mini city 应生成行人路径"
    for p in d1["peds"]:
        assert len(p["path"]) >= 2
        assert 0.5 <= p["speed"] <= 2.0 and 0.0 <= p["phase"] < 1.0
        assert np.isfinite(np.asarray(p["path"])).all()

    # 路灯：在道路附近（距最近路段中线 < 12 m，即路缘之外一点）
    assert d1["lamps"]
    segs = []
    for edges in cm.roads._adj.values():
        for e in edges:
            segs.append((cm.roads.node_pos[e.u], cm.roads.node_pos[e.v]))
    def seg_dist(p):
        p = np.asarray(p)
        best = np.inf
        for a, b in segs:
            ab = b - a
            s = float(np.clip((p - a) @ ab / (ab @ ab + 1e-12), 0, 1))
            best = min(best, float(np.linalg.norm(a + s * ab - p)))
        return best
    for l in d1["lamps"][:20]:
        dmin = seg_dist(l["pos"])
        assert dmin < 12.0, f"lamp {l['pos']} 离路网太远 ({dmin:.1f} m)"

    # demo 车路线：n_cars=0 时省略（在线模式由交通流耦合器供帧）
    assert "cars" not in d1 or len(d1["cars"]) <= 18
    d0 = city_detail(cm)
    assert "cars" not in d0
    print(f"  [PASS] 城市细节层: {len(d1['styles'])} 风格 / "
          f"{len(d1['trees'])} 树 / {len(d1['peds'])} 行人 / "
          f"{len(d1['lamps'])} 灯")


def run():
    test_osm_loading()
    test_road_network()
    test_building_queries()
    test_gs_city_blocks()
    test_zones()
    test_citymap_facade()
    test_maxspeed_units()
    test_city_detail()
    print("[OK] citymap: OSM loading / road routing / building white model / "
          "blocks / zones / facade / street detail")


if __name__ == "__main__":
    run()
