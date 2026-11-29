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


def run():
    test_osm_loading()
    test_road_network()
    test_building_queries()
    test_gs_city_blocks()
    test_zones()
    test_citymap_facade()
    test_maxspeed_units()
    print("[OK] citymap: OSM loading / road routing / building white model / "
          "blocks / zones / facade")


if __name__ == "__main__":
    run()
