"""
Tests for the citylab traffic backends: built-in Layer 0 flow, the SUMO
plain-XML export, and the auto-fallback factory.

Run:  python -m tests.test_citylab
"""

import os
import sys
import tempfile
import xml.etree.ElementTree as ET

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from citylab import (  # noqa: E402
    BuiltinFlowCoupler, SumoCoupler, create_traffic_coupler,
    road_network_to_sumo,
)

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")


def _city() -> CityMap:
    return CityMap.from_osm(MINI_CITY)


def test_builtin_flow():
    cm = _city()
    coupler = BuiltinFlowCoupler(desired_speed=8.0)
    coupler.setup(cm.roads, n_agents=20, seed=0)
    assert len(coupler.agents) == 20

    # everyone lands on the network with a valid route
    for a in coupler.agents:
        assert len(a.route) >= 2
        assert a.segment(cm.roads) is not None

    # steady state: agents move and stay on road segments
    moved, on_road = 0, 0
    before = [a.pos.copy() for a in coupler.agents]
    for _ in range(100):
        coupler.step(0.1)
    for a, b0 in zip(coupler.agents, before):
        if np.linalg.norm(a.pos - b0) > 1.0:
            moved += 1
        e = cm.roads.nearest_edge(a.pos)
        if e is not None:
            on_road += 1
    assert moved >= 15, f"flow stalled: only {moved}/20 moved"
    assert on_road >= 18, f"agents left the road network: {on_road}/20"

    # snapshot contract (the `traffic` frame payload)
    snap = coupler.snapshot()
    assert len(snap) == 20
    assert {"id", "pos", "heading", "speed"} <= set(snap[0])
    print(f"  [1] BuiltinFlowCoupler: {moved}/20 moving, {on_road}/20 on-road")


def test_car_following():
    """Two agents on the same segment keep a safe gap."""
    cm = _city()
    coupler = BuiltinFlowCoupler(desired_speed=8.0)
    coupler.setup(cm.roads, n_agents=0, seed=0)
    # hand-place a leader and a follower on the long eastbound street
    from citylab import TrafficAgent
    net = cm.roads
    route = [net.nearest_node((-200.0, 0.0)),
             net.nearest_node((0.0, 0.0)),
             net.nearest_node((200.0, 0.0))]
    a = TrafficAgent(id="leader", route=route, seg=0, s=60.0,
                     speed=2.0, desired_speed=2.0)
    b = TrafficAgent(id="follower", route=route, seg=0, s=50.0,
                     speed=8.0, desired_speed=8.0)
    coupler.agents = [a, b]
    min_gap = np.inf
    for _ in range(200):
        coupler.step(0.1)
        min_gap = min(min_gap, (a.s - b.s) - b.length)
    assert min_gap > 0.0, "follower collided with the leader"
    assert min_gap < 12.0, "follower never caught up to the leader"
    print(f"  [2] car following: min gap {min_gap:.1f} m (safe, closes in)")


def test_sumo_export():
    cm = _city()
    with tempfile.TemporaryDirectory() as d:
        nod = road_network_to_sumo(cm.roads, d, net_name="mini")
        assert os.path.exists(nod)
        assert os.path.exists(os.path.join(d, "mini.edg.xml"))

        nodes = ET.parse(nod).getroot().findall("node")
        edges = ET.parse(os.path.join(d, "mini.edg.xml")).getroot() \
            .findall("edge")
        assert len(nodes) == cm.roads.n_nodes
        # SUMO <edge> 是有向边：双向路必须导出 (u,v) 和 (v,u) 两条
        # （旧实现按无向去重，整个 SUMO 网络被压成单行道）
        assert len(edges) == cm.roads.n_edges
        pairs = {(e.attrib["from"], e.attrib["to"]) for e in edges}
        assert len(pairs) == cm.roads.n_edges
        for u, v in list(pairs)[:20]:
            assert (v, u) in pairs, \
                f"双向路 ({u},{v}) 缺反向边——SUMO 网络会变单行道"

        # ENU y is flipped into SUMO's frame; speed converted to km/h
        n0 = nodes[0].attrib
        assert "x" in n0 and "y" in n0
        e0 = edges[0].attrib
        assert float(e0["speed"]) > 5.0      # m/s → km/h
        assert int(e0["numLanes"]) >= 1
    print(f"  [3] SUMO export: {cm.roads.n_nodes} nodes, "
          f"{cm.roads.n_edges} directed edges (双向路保留两方向)")


def test_fallback_factory():
    coupler = create_traffic_coupler(prefer="auto")
    if SumoCoupler.available():
        assert isinstance(coupler, SumoCoupler)
        print("  [4] factory: SUMO detected → SumoCoupler (Layer 1)")
    else:
        assert isinstance(coupler, BuiltinFlowCoupler)
        # forced builtin always works
        assert isinstance(create_traffic_coupler(prefer="builtin"),
                          BuiltinFlowCoupler)
        print("  [4] factory: SUMO absent → BuiltinFlowCoupler "
              "(Layer 0 fallback) as designed")

    # SumoCoupler.setup must fail with a clear message, not an import
    # crash, when the toolchain is missing
    city = _city()
    if not SumoCoupler.available() and \
            os.system("which netconvert > /dev/null") != 0:
        sc = SumoCoupler()
        try:
            sc.setup(city.roads, n_agents=2)
            raised = False
        except (RuntimeError, ModuleNotFoundError) as exc:
            raised = "sumo" in str(exc).lower() or "traci" in str(exc).lower()
        assert raised, "missing-toolchain error must be informative"
        print("  [5] SumoCoupler.setup raises an informative error "
              "when the toolchain is absent")


def run():
    test_builtin_flow()
    test_car_following()
    test_sumo_export()
    test_fallback_factory()
    print("[OK] citylab: Layer 0 flow / following / SUMO export / fallback")


if __name__ == "__main__":
    run()
