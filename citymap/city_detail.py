"""
Procedural street-level detail for the Three.js city view.

The white model (``BuildingModel`` + ``RoadNetwork``) answers *queries*;
this module adds the *dressings* a rendered city needs to read as a city:
per-building architectural styles, street trees of several species,
sidewalk pedestrian paths and street lamps — all generated deterministically
from a seed so the same city always renders the same detail, and all in the
same local-ENU frame as the rest of ``citymap``.

Consumers:

* ``server.payloads.city_payload`` — ships the detail with the `created`
  WebSocket message so the Vue/Three.js console renders it.
* ``examples/demos/make_threejs_city_demo.py`` — standalone demo page.
"""

from __future__ import annotations

from typing import Optional

import numpy as np

# ---------------------------------------------------------------------------
# Style tables
# ---------------------------------------------------------------------------

#: Carriageway width per OSM highway type (metres, incl. both directions).
ROAD_WIDTH = {
    "motorway": 22.0, "motorway_link": 10.0,
    "trunk": 18.0, "trunk_link": 9.0,
    "primary": 14.0, "primary_link": 8.0,
    "secondary": 12.0, "secondary_link": 7.0,
    "tertiary": 10.0, "tertiary_link": 6.5,
    "residential": 8.0, "living_street": 7.0,
    "unclassified": 7.0, "service": 6.0,
    "pedestrian": 5.0, "footway": 3.0, "path": 2.5, "steps": 2.5,
    "cycleway": 3.0,
}


def road_width(road_type: str) -> float:
    return ROAD_WIDTH.get(road_type, 7.0)


#: Building style palettes: [r, g, b] base colours (0-1).  The renderer
#: multiplies by a per-building brightness jitter.
STYLE_COLORS = {
    "office":      [[0.52, 0.62, 0.72], [0.44, 0.55, 0.68], [0.58, 0.64, 0.70]],
    "residential": [[0.78, 0.66, 0.55], [0.72, 0.60, 0.52], [0.80, 0.72, 0.60]],
    "commercial":  [[0.72, 0.58, 0.52], [0.66, 0.62, 0.56], [0.76, 0.64, 0.50]],
    "landmark":    [[0.62, 0.66, 0.76], [0.55, 0.60, 0.72]],
}

#: Height bands (metres) → architectural style.  Deterministic per building
#: index so the skyline is stable across reloads.
def building_style(height: float, i: int, rng: np.random.Generator) -> dict:
    if height >= 55.0:
        style = "landmark"
    elif height >= 28.0:
        style = "office"
    elif height >= 12.0:
        style = "residential"
    else:
        style = "commercial"
    palette = STYLE_COLORS[style]
    color = palette[int(rng.integers(len(palette)))]
    jitter = float(rng.uniform(0.92, 1.08))
    return {
        "style": style,
        "color": [round(c * jitter, 3) for c in color],
    }


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _offset_polyline(pts: np.ndarray, dist: float) -> np.ndarray:
    """
    Offset a 2-D polyline sideways by ``dist`` (miter join at vertices).

    ``dist > 0`` offsets to the left of the travel direction.  Keeps the
    point count of the input; degenerate segments pass through unchanged.
    """
    pts = np.asarray(pts, dtype=float)
    n = pts.shape[0]
    if n < 2:
        return pts.copy()
    seg = pts[1:] - pts[:-1]                        # (n-1, 2)
    L = np.linalg.norm(seg, axis=1)
    # left normal of (dx, dy) is (-dy, dx); degenerate segments contribute 0
    normals_seg = np.stack([-seg[:, 1], seg[:, 0]], axis=1) / \
        np.maximum(L, 1e-9)[:, None]
    # vertex normal = mean of the adjacent edge normals (miter join)
    normals = np.zeros_like(pts)
    counts = np.zeros(n)
    for i in range(n - 1):
        if L[i] <= 1e-9:
            continue
        normals[i] += normals_seg[i]
        normals[i + 1] += normals_seg[i]
        counts[i] += 1
        counts[i + 1] += 1
    lens = np.linalg.norm(normals, axis=1)
    safe = lens > 1e-9
    normals[safe] /= lens[safe][:, None]
    normals[~safe] = np.array([0.0, 1.0])
    return pts + normals * dist


# ---------------------------------------------------------------------------
# Generators
# ---------------------------------------------------------------------------

def building_styles(env) -> list[dict]:
    """Per-building ``{style, color}``, deterministic in building order."""
    rng = np.random.default_rng(1234)
    out = []
    for i, h in enumerate(env.buildings.heights):
        out.append(building_style(float(h), i, rng))
    return out


def place_trees(env, *, spacing: float = 13.0, seed: int = 7,
                max_trees: int = 400) -> list[dict]:
    """
    Street trees along both sides of every road.

    One tree every ``spacing`` metres (with jitter) on each sidewalk, skipped
    where the spot falls inside a building or too close to a previously
    placed tree.  Three species with distinct silhouettes — deciduous
    (broad crown), conifer (cone), palm (fan) — chosen deterministically.
    """
    rng = np.random.default_rng(seed)
    trees: list[dict] = []
    occupied = np.zeros((0, 2))
    seen_edges = set()
    for u, edges in env.roads._adj.items():
        for e in edges:
            if (e.v, u) in seen_edges or (u, e.v) in seen_edges:
                continue
            seen_edges.add((u, e.v))
            a = env.roads.node_pos[u]
            b = env.roads.node_pos[e.v]
            d = b - a
            L = float(np.linalg.norm(d))
            if L < 4.0:
                continue
            u_hat = d / L
            n_hat = np.array([-u_hat[1], u_hat[0]])
            half = road_width(e.road_type) / 2.0 + 1.6    # just off the curb
            n_pos = int(np.floor(L / spacing))
            for k in range(n_pos):
                s = (k + 0.5) * spacing + float(rng.uniform(-2.0, 2.0))
                if s < 1.0 or s > L - 1.0:
                    continue
                base = a + u_hat * s
                for side in (-1.0, 1.0):
                    p = base + n_hat * (side * half)
                    if env.buildings.intersects_point(
                            np.array([p[0], p[1], 0.0]), radius=1.2):
                        continue
                    if occupied.shape[0] and \
                            np.min(np.linalg.norm(occupied - p, axis=1)) < 4.0:
                        continue
                    occupied = np.vstack([occupied, p])
                    r = float(rng.random())
                    species = "deciduous" if r < 0.55 else \
                        "conifer" if r < 0.80 else "palm"
                    trees.append({
                        "pos": [round(float(p[0]), 2),
                                round(float(p[1]), 2)],
                        "species": species,
                        "scale": round(float(rng.uniform(0.8, 1.35)), 2),
                        "rot": round(float(rng.uniform(0, 6.283)), 2),
                    })
                    if len(trees) >= max_trees:
                        return trees
    return trees


def pedestrian_paths(env, *, n: int = 24, seed: int = 11) -> list[dict]:
    """
    Sidewalk walk routes for animated pedestrians.

    Routes are shortest paths on the foot-mode road subgraph, offset to the
    sidewalk; each pedestrian gets a speed, a phase along the route and a
    clothing colour index so the renderer can loop them deterministically.
    """
    rng = np.random.default_rng(seed)
    foot = env.roads.drivable_subgraph("foot")
    nodes = sorted(foot.node_pos)
    peds: list[dict] = []
    if len(nodes) < 2:
        return peds
    tries = 0
    while len(peds) < n and tries < n * 20:
        tries += 1
        src = nodes[int(rng.integers(len(nodes)))]
        dst = nodes[int(rng.integers(len(nodes)))]
        if src == dst:
            continue
        route = foot.shortest_path(src, dst)
        if not route or len(route) < 3:
            continue
        pts = foot.path_points(route)
        # only ground-level streets: skip routes that clip through buildings
        mid = pts[len(pts) // 2]
        if env.buildings.intersects_point(np.array([mid[0], mid[1], 0.0]),
                                          radius=0.6):
            continue
        side = 1.0 if rng.random() < 0.5 else -1.0
        walk = _offset_polyline(pts, side * 3.2)
        peds.append({
            "path": [[round(float(x), 2), round(float(y), 2)]
                     for x, y in walk],
            "speed": round(float(rng.uniform(0.9, 1.6)), 2),
            "phase": round(float(rng.uniform(0.0, 1.0)), 3),
            "color_idx": int(rng.integers(8)),
        })
    return peds


def place_lamps(env, *, spacing: float = 26.0, seed: int = 3,
                max_lamps: int = 200) -> list[dict]:
    """Street lamps on alternating sides of the drivable roads."""
    rng = np.random.default_rng(seed)
    lamps: list[dict] = []
    seen = set()
    for u, edges in env.roads._adj.items():
        for e in edges:
            if (e.v, u) in seen or (u, e.v) in seen:
                continue
            seen.add((u, e.v))
            a = env.roads.node_pos[u]
            b = env.roads.node_pos[e.v]
            d = b - a
            L = float(np.linalg.norm(d))
            if L < 8.0:
                continue
            u_hat = d / L
            n_hat = np.array([-u_hat[1], u_hat[0]])
            half = road_width(e.road_type) / 2.0 + 0.9
            n_pos = int(np.floor(L / spacing))
            for k in range(n_pos):
                s = (k + 0.5) * spacing
                side = 1.0 if (k % 2) == 0 else -1.0
                p = a + u_hat * s + n_hat * (side * half)
                lamps.append({"pos": [round(float(p[0]), 2),
                                      round(float(p[1]), 2)],
                              "rot": round(float(np.arctan2(d[1], d[0])), 3)})
                if len(lamps) >= max_lamps:
                    return lamps
    return lamps


def car_routes(env, *, n: int = 18, seed: int = 5) -> list[dict]:
    """
    Demo car routes (centreline polylines) for standalone playback.

    The live console streams traffic from ``citylab.BuiltinFlowCoupler``
    instead; this generator exists so the static demo page can animate cars
    without a server.  Right-hand lane offset is applied by the renderer
    from the heading, so routes stay on the centreline here.
    """
    rng = np.random.default_rng(seed)
    car = env.roads.drivable_subgraph("car")
    nodes = sorted(car.node_pos)
    routes: list[dict] = []
    if len(nodes) < 2:
        return routes
    tries = 0
    while len(routes) < n and tries < n * 30:
        tries += 1
        src = nodes[int(rng.integers(len(nodes)))]
        dst = nodes[int(rng.integers(len(nodes)))]
        if src == dst:
            continue
        route = car.shortest_path(src, dst)
        if not route or len(route) < 2:
            continue
        pts = car.path_points(route)
        if car.path_length(route) < 30.0:
            continue
        routes.append({
            "path": [[round(float(x), 2), round(float(y), 2)]
                     for x, y in pts],
            "speed": round(float(rng.uniform(5.0, 9.0)), 2),
            "phase": round(float(rng.uniform(0.0, 1.0)), 3),
            "color_idx": int(rng.integers(6)),
        })
    return routes


def city_detail(env, *, seed: int = 0, n_peds: int = 24,
                n_cars: int = 0) -> dict:
    """
    Everything the Three.js renderer needs beyond the white model.

    ``n_cars > 0`` also generates demo car routes (standalone playback);
    the live console leaves it at 0 because traffic arrives per-frame from
    the traffic coupler.
    """
    out = {
        "styles": building_styles(env),
        "trees": place_trees(env, seed=seed + 7),
        "peds": pedestrian_paths(env, n=n_peds, seed=seed + 11),
        "lamps": place_lamps(env, seed=seed + 3),
    }
    if n_cars:
        out["cars"] = car_routes(env, n=n_cars, seed=seed + 5)
    return out
