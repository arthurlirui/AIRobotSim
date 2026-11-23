"""
Generate ``assets/city/mini_city.osm`` — a small synthetic OSM city used by
tests and screenshots.

Layout (local metres, origin at the city centre):
  * 3 horizontal + 3 vertical roads on a 150 m grid, each running
    -200…200 m.  Road ways share OSM nodes at the 9 grid intersections,
    exactly like real OSM topology, so routing across roads works through
    :class:`citymap.road_network.RoadNetwork`.
  * 16 rectangular buildings placed inside the inner road blocks with a
    setback from every road, heights 2–17 levels.

Run:  python -m tests.generate_mini_city
"""

import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

LAT0, LON0 = 31.2304, 121.4737          # anchor (arbitrary, Shanghai)
KX = 111320.0 * math.cos(math.radians(LAT0))
KY = 110540.0

GRID = (-150.0, 0.0, 150.0)             # road centre lines
EXTENT = 200.0                          # roads span ±EXTENT
ROAD_TYPE = ("primary", "residential", "residential")
NODE_OFFSET = 1000                       # OSM node ids start here
BUILDING_WAY_OFFSET = 5000

# building strips inside each block: (x_lo, x_hi) fractions are fixed, the
# same four bands apply to x and y; bands 0/3 are the outer ring (kept free)
BANDS = ((-185.0, -162.0), (-138.0, -12.0), (12.0, 138.0), (162.0, 185.0))


def m2ll(x: float, y: float) -> tuple[float, float]:
    return (LAT0 + y / KY, LON0 + x / KX)


def main() -> str:
    nodes: dict[int, tuple[float, float]] = {}       # id -> (x, y) metres
    ways: list[dict] = []

    def add_node(x: float, y: float) -> int:
        nid = NODE_OFFSET + len(nodes)
        nodes[nid] = (x, y)
        return nid

    # ---- intersections first so all roads share those ids ----------------
    inter: dict[tuple[int, int], int] = {}
    for ix, x in enumerate(GRID):
        for iy, y in enumerate(GRID):
            inter[(ix, iy)] = add_node(x, y)

    def add_road(refs: list[int], rtype: str, name: str) -> None:
        ways.append({"refs": refs, "type": rtype, "name": name})

    # ---- horizontal roads --------------------------------------------------
    for iy, y in enumerate(GRID):
        refs = [add_node(-EXTENT, y)]
        refs += [inter[(ix, iy)] for ix in range(len(GRID))]
        refs.append(add_node(EXTENT, y))
        add_road(refs, ROAD_TYPE[iy], f"H{iy}")

    # ---- vertical roads ------------------------------------------------------
    for ix, x in enumerate(GRID):
        refs = [add_node(x, -EXTENT)]
        refs += [inter[(ix, iy)] for iy in range(len(GRID))]
        refs.append(add_node(x, EXTENT))
        add_road(refs, ROAD_TYPE[ix], f"V{ix}")

    # ---- buildings inside the inner blocks ----------------------------------
    buildings = []
    n = 0
    for bx in (1, 2):
        for by in (1, 2):
            x0, x1 = BANDS[bx]
            y0, y1 = BANDS[by]
            for k, (fx, fy, fw, fh) in enumerate(
                    ((0.0, 0.0, 0.45, 0.45),
                     (0.55, 0.0, 0.35, 0.45),
                     (0.0, 0.55, 0.45, 0.35),
                     (0.55, 0.55, 0.35, 0.35))):
                cx0 = x0 + (x1 - x0) * fx
                cy0 = y0 + (y1 - y0) * fy
                cx1 = cx0 + (x1 - x0) * fw
                cy1 = cy0 + (y1 - y0) * fh
                refs = [add_node(cx0, cy0), add_node(cx1, cy0),
                        add_node(cx1, cy1), add_node(cx0, cy1),
                        None]  # placeholder, closed below
                refs[4] = refs[0]
                buildings.append({
                    "refs": refs,
                    "levels": 2 + (n * 7) % 16,
                })
                n += 1

    # ---- emit OSM XML ---------------------------------------------------------
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           f'<osm version="0.6" generator="AIRobotSim mini-city" '
           f'lat0="{LAT0}" lon0="{LON0}">']
    for nid, (x, y) in nodes.items():
        lat, lon = m2ll(x, y)
        out.append(f'  <node id="{nid}" lat="{lat:.7f}" lon="{lon:.7f}"/>')

    for i, w in enumerate(ways):
        out.append(f'  <way id="{100 + i}">')
        for r in w["refs"]:
            out.append(f'    <nd ref="{r}"/>')
        out.append(f'    <tag k="highway" v="{w["type"]}"/>')
        out.append(f'    <tag k="name" v="{w["name"]}"/>')
        out.append("  </way>")

    for i, b in enumerate(buildings):
        out.append(f'  <way id="{BUILDING_WAY_OFFSET + i}">')
        for r in b["refs"]:
            out.append(f'    <nd ref="{r}"/>')
        out.append('    <tag k="building" v="yes"/>')
        out.append(f'    <tag k="building:levels" v="{b["levels"]}"/>')
        out.append("  </way>")

    out.append("</osm>")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    path = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                        "mini_city.osm")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    xml = main()
    with open(path, "w") as f:
        f.write(xml)
    print(f"wrote {path} ({len(xml)} bytes)")
