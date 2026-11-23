"""
Render the Phase-1 city features to PNG screenshots under
``docs/screenshots/`` — the visible evidence that each implemented feature
works (city white model, road routing, LiDAR scan, GNSS canyon effect).

Run:  python -m tests.generate_city_screenshots
"""

import os
import sys

import numpy as np

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from sensors.gps import GpsSensor, GpsSpec  # noqa: E402
from sensors.lidar import LidarSensor, LidarSpec  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")

BUILDING_FACE = "#b8c4d0"
BUILDING_EDGE = "#3d4756"
ROAD_COLOR = "#e8b83a"
ROUTE_COLOR = "#d64541"
GROUND = "#eef1f4"


def _load_city() -> CityMap:
    cm = CityMap.from_osm(MINI_CITY)
    # a sample no-fly zone over the north-east block for the zone overlay
    cm.zones.add_rectangle("nofly", 12, 12, 138, 138,
                           min_alt=0, max_alt=80, name="park-nofly")
    return cm


def _draw_city(ax, cm: CityMap):
    """Shared 2-D top view: buildings + roads."""
    ax.set_facecolor(GROUND)
    for fp, h in zip(cm.buildings.footprints, cm.buildings.heights):
        poly = plt.Polygon(fp, closed=True, facecolor=BUILDING_FACE,
                           edgecolor=BUILDING_EDGE, linewidth=0.8, zorder=2)
        ax.add_patch(poly)
    for nid, edges in cm.roads._adj.items():
        seen = set()
        for e in edges:
            if (e.u, e.v) in seen or (e.v, e.u) in seen:
                continue
            seen.add((e.u, e.v))
            a, b = cm.roads.node_pos[e.u], cm.roads.node_pos[e.v]
            ax.plot([a[0], b[0]], [a[1], b[1]], color=ROAD_COLOR,
                    linewidth=3.2, zorder=1, solid_capstyle="round")
    ax.set_aspect("equal")
    ax.set_xlabel("x [m]")
    ax.set_ylabel("y [m]")


def screenshot_topview(cm: CityMap) -> str:
    """City plan: buildings coloured by height + road grid + Dijkstra route."""
    fig, ax = plt.subplots(figsize=(9, 9), dpi=120)
    _draw_city(ax, cm)

    # buildings shaded by height
    hmax = float(cm.buildings.heights.max())
    for fp, h in zip(cm.buildings.footprints, cm.buildings.heights):
        shade = 0.45 + 0.55 * h / hmax
        ax.add_patch(plt.Polygon(fp, closed=True,
                                 facecolor=str(min(0.92, shade * 0.7)),
                                 edgecolor=BUILDING_EDGE, linewidth=0.8,
                                 zorder=3))
    sm = plt.cm.ScalarMappable(cmap="Greys",
                               norm=plt.Normalize(0, hmax))
    fig.colorbar(sm, ax=ax, label="building height [m]", shrink=0.8)

    # route across the city (Dijkstra on the shared-intersection graph)
    src = cm.roads.nearest_node((-200.0, -150.0))
    dst = cm.roads.nearest_node((200.0, 150.0))
    path = cm.roads.shortest_path(src, dst)
    pts = cm.roads.path_points(path)
    ax.plot(pts[:, 0], pts[:, 1], color=ROUTE_COLOR, linewidth=2.5,
            zorder=4, label=f"Dijkstra route ({len(path)} nodes, "
                            f"{cm.roads.path_length(path):.0f} m)")
    ax.scatter(*pts[0], color=ROUTE_COLOR, marker="*", s=180, zorder=5)
    ax.scatter(*pts[-1], color=ROUTE_COLOR, marker="X", s=140, zorder=5)

    ax.legend(loc="upper right")
    ax.set_title("Phase 1 — Mini City: OSM white model + road network routing")
    fig.tight_layout()
    path_out = os.path.join(OUT_DIR, "city_topview.png")
    fig.savefig(path_out)
    plt.close(fig)
    return path_out


def screenshot_3d(cm: CityMap) -> str:
    """3-D view of the extruded white model."""
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection

    fig = plt.figure(figsize=(10, 8), dpi=120)
    ax = fig.add_subplot(111, projection="3d")

    tris, hmax = [], float(cm.buildings.heights.max())
    for fp, h in zip(cm.buildings.footprints, cm.buildings.heights):
        shade = 0.55 + 0.45 * h / hmax
        color = (shade * 0.75, shade * 0.80, shade * 0.92)
        n = fp.shape[0]
        # walls
        for k in range(n):
            a, b = fp[k], fp[(k + 1) % n]
            tris.append(([(a[0], a[1], 0), (b[0], b[1], 0),
                          (b[0], b[1], h)], color))
            tris.append(([(a[0], a[1], 0), (b[0], b[1], h),
                          (a[0], a[1], h)], color))
        # roof
        for k in range(1, n - 1):
            tris.append(([(fp[0][0], fp[0][1], h),
                          (fp[k][0], fp[k][1], h),
                          (fp[k + 1][0], fp[k + 1][1], h)],
                         (color[0] * 1.15, color[1] * 1.15, color[2] * 1.15)))
    coll = Poly3DCollection([t for t, _ in tris], facecolors=[c for _, c in tris],
                            edgecolor=BUILDING_EDGE, linewidths=0.4)
    ax.add_collection3d(coll)

    # ground grid
    xx, yy = np.meshgrid(np.linspace(-210, 210, 15),
                         np.linspace(-210, 210, 15))
    ax.plot_wireframe(xx, yy, np.zeros_like(xx), color=GROUND,
                      linewidth=0.4)

    ax.set_xlim(-210, 210)
    ax.set_ylim(-210, 210)
    ax.set_zlim(0, 60)
    ax.set_box_aspect((1, 1, 0.25))
    ax.view_init(elev=32, azim=-60)
    ax.set_xlabel("x [m]")
    ax.set_ylabel("y [m]")
    ax.set_zlabel("z [m]")
    ax.set_title("Phase 1 — Extruded building white model (3D)")
    fig.tight_layout()
    path_out = os.path.join(OUT_DIR, "city_3d_white_model.png")
    fig.savefig(path_out)
    plt.close(fig)
    return path_out


def screenshot_lidar(cm: CityMap) -> str:
    """LiDAR scan of a robot standing at a street intersection."""
    spec = LidarSpec(channels=16, points_per_rev=540, max_range=120.0)
    lidar = LidarSensor(spec, seed=1)
    pose = np.array([-150.0, -100.0, 1.5])
    frame = lidar.scan(cm, pose=pose, t=0.0)

    fig, axes = plt.subplots(1, 2, figsize=(13, 6.2), dpi=120)

    ax = axes[0]
    _draw_city(ax, cm)
    sc = ax.scatter(frame.points[:, 0], frame.points[:, 1],
                    c=frame.points[:, 2], cmap="viridis", s=2.5, zorder=5)
    ax.scatter(*pose[:2], color="red", marker="^", s=120, zorder=6,
               label="LiDAR (1.5 m)")
    ax.legend(loc="upper right")
    ax.set_title(f"LiDAR scan — top view ({len(frame)} returns)")
    fig.colorbar(sc, ax=ax, label="z [m]", shrink=0.8)

    ax = axes[1]
    sc = ax.scatter(frame.points[:, 0], frame.points[:, 2],
                    c=frame.ranges, cmap="plasma", s=4)
    ax.scatter(pose[0], pose[2], color="red", marker="^", s=120, zorder=6)
    ax.set_xlabel("x [m]")
    ax.set_ylabel("z [m]")
    ax.set_title("LiDAR scan — elevation view (range-coloured)")
    fig.colorbar(sc, ax=ax, label="range [m]", shrink=0.8)

    fig.suptitle("Phase 1 — City-scale LiDAR simulation (16ch × 540 pts/rev)")
    fig.tight_layout()
    path_out = os.path.join(OUT_DIR, "city_lidar_scan.png")
    fig.savefig(path_out)
    plt.close(fig)
    return path_out


def screenshot_gps(cm: CityMap) -> str:
    """GNSS: open-sky scatter vs urban-canyon degradation."""
    p_open = np.array([-150.0, -100.0, 1.0])     # on the street
    p_canyon = np.array([-110.0, -110.0, 1.0])   # inside a building block

    gps_open = GpsSensor(GpsSpec(horizontal_std=2.0), seed=3)
    gps_canyon = GpsSensor(GpsSpec(horizontal_std=2.0), env=cm, seed=3)

    n, t = 400, 0.0
    pts_open, pts_canyon, nsat = [], [], []
    for k in range(n):
        fix = gps_open.fix(t, p_open)
        pts_open.append(fix.pos_enu[:2])
        fix = gps_canyon.fix(t, p_canyon)
        if fix is not None:
            pts_canyon.append(fix.pos_enu[:2])
            nsat.append(fix.n_sat)
        t += 0.1
    pts_open = np.array(pts_open)
    pts_canyon = np.array(pts_canyon) if pts_canyon else np.zeros((0, 2))

    fig, axes = plt.subplots(1, 2, figsize=(13, 6.2), dpi=120)
    ax = axes[0]
    _draw_city(ax, cm)
    ax.scatter(pts_open[:, 0], pts_open[:, 1], s=6, c="#1f77b4",
               alpha=0.6, zorder=5, label="open sky (street)")
    if len(pts_canyon):
        ax.scatter(pts_canyon[:, 0], pts_canyon[:, 1], s=10, c="#d62728",
                   alpha=0.8, zorder=6,
                   label=f"urban canyon (mean sats "
                         f"{np.mean(nsat):.1f}, fixes {len(pts_canyon)}/{n})")
    ax.scatter(*p_canyon[:2], marker="+", s=200, c="k", zorder=7,
               label="true positions")
    ax.scatter(*p_open[:2], marker="+", s=200, c="k", zorder=7)
    ax.legend(loc="upper left", fontsize=9)
    rmse_o = float(np.sqrt(np.mean(np.sum(
        (pts_open - p_open[:2]) ** 2, axis=1))))
    ax.set_title(f"GNSS fixes — open sky RMSE {rmse_o:.2f} m")

    ax = axes[1]
    ax.hist(nsat, bins=np.arange(0.5, 13.5, 1.0),
            color="#d62728", edgecolor="white")
    ax.axvline(4.0, color="k", linestyle="--",
               label="minimum for a fix")
    ax.set_xlabel("visible satellites per fix")
    ax.set_ylabel("count")
    ax.set_title("Urban canyon: satellite visibility distribution")
    ax.legend()

    fig.suptitle("Phase 1 — GNSS sky-occlusion model (urban canyon effect)")
    fig.tight_layout()
    path_out = os.path.join(OUT_DIR, "city_gps_canyon.png")
    fig.savefig(path_out)
    plt.close(fig)
    return path_out


def screenshot_zones(cm: CityMap) -> str:
    """Semantic zones over the city (no-fly example)."""
    fig, ax = plt.subplots(figsize=(9, 9), dpi=120)
    _draw_city(ax, cm)
    for z in cm.zones.zones:
        ax.add_patch(plt.Polygon(z.polygon, closed=True,
                                 facecolor="#d62728", alpha=0.18,
                                 edgecolor="#d62728", linewidth=1.5,
                                 linestyle="--", zorder=4))
        c = z.polygon.mean(axis=0)
        ax.text(c[0], c[1], f"{z.kind}\n0–{z.max_alt:.0f} m",
                ha="center", va="center", fontsize=11, color="#8b1a1a",
                zorder=5)
    ax.set_title("Phase 1 — Semantic zones (no-fly overlay)")
    fig.tight_layout()
    path_out = os.path.join(OUT_DIR, "city_zones.png")
    fig.savefig(path_out)
    plt.close(fig)
    return path_out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    cm = _load_city()
    for fn in (screenshot_topview, screenshot_3d, screenshot_lidar,
               screenshot_gps, screenshot_zones):
        out = fn(cm)
        print(f"[OK] {os.path.relpath(out)}")


if __name__ == "__main__":
    main()
