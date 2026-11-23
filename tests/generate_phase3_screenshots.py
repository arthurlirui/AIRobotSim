"""
Phase-3 screenshots: the digital-twin run (TwinWorld + traffic + KPI
dashboard) and the sensor-planning family (NBV exploration + cooperative
coverage).

Run:  python -m tests.generate_phase3_screenshots
"""

import os
import sys

import numpy as np

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from citylab import TwinWorld, BuiltinFlowCoupler  # noqa: E402
from robots import BicycleVehicle, UAV  # noqa: E402
from simlab.world import World, WorldConfig  # noqa: E402
from simlab.registry import registry  # noqa: E402
from core.gaussian_splat_env import GaussianSplatEnv  # noqa: E402

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")

GROUND = "#eef1f4"
ROAD = "#e8b83a"
BUILD = "#b8c4d0"
EDGE = "#3d4756"


def _draw_city(ax, cm: CityMap):
    ax.set_facecolor(GROUND)
    for fp in cm.buildings.footprints:
        ax.add_patch(plt.Polygon(fp, closed=True, facecolor=BUILD,
                                 edgecolor=EDGE, linewidth=0.7, zorder=2))
    seen = set()
    for edges in cm.roads._adj.values():
        for e in edges:
            if (e.u, e.v) in seen or (e.v, e.u) in seen:
                continue
            seen.add((e.u, e.v))
            a, b = cm.roads.node_pos[e.u], cm.roads.node_pos[e.v]
            ax.plot([a[0], b[0]], [a[1], b[1]], color=ROAD, linewidth=2.4,
                    zorder=1, solid_capstyle="round")
    ax.set_aspect("equal")


def screenshot_twin_dashboard():
    """Digital-twin run: city + active tiles + calibrated traffic + KPIs."""
    cm = CityMap.from_osm(MINI_CITY)
    traffic = BuiltinFlowCoupler(desired_speed=8.0)
    traffic.setup(cm.roads, n_agents=50, seed=0)
    tw = TwinWorld(cm, config=WorldConfig(dt=0.1, seed=0,
                                          lidar_rays=16, lidar_range=10.0),
                   traffic=traffic)
    v = BicycleVehicle(name="ego", base_position=np.array([-200.0, 0.0, 0.0]))
    tw.add_robot(v)
    stack = registry.create("driving", "astar_frenet")
    tw.add_algorithm(stack)
    stack.setup(tw, {"robot_id": "ego", "origin": [-200.0, 0.0, 0.0],
                     "destination": [200.0, 150.0, 0.0], "cruise_speed": 9.0})
    # real-world injections: two congested edges (half / third free-flow)
    tw.sync.update_traffic_state("1003-1004", speed=4.0, free_flow_speed=8.0)
    tw.sync.update_traffic_state("1004-1005", speed=2.7, free_flow_speed=8.0)

    ego_traj = []
    for _ in range(150):                    # 15 s of twin time
        tw.step()
        ego_traj.append(v.position[:2].copy())
    ego_traj = np.array(ego_traj)
    tiles = tw.active_tiles()
    rep = tw.kpi_report()
    diff = tw.sync_diff()

    fig = plt.figure(figsize=(16, 7.6), dpi=120)
    gs = fig.add_gridspec(2, 3, width_ratios=[1.5, 1.0, 1.0],
                          height_ratios=[1.6, 1.0])

    # ---- city view with tiles + traffic + ego ------------------------
    ax = fig.add_subplot(gs[:, 0])
    _draw_city(ax, cm)
    # active tile overlay
    for (i, j) in sorted(tiles):
        x0, y0 = i * tw.tile_size, j * tw.tile_size
        ax.add_patch(plt.Rectangle((x0, y0), tw.tile_size, tw.tile_size,
                                   facecolor="#4d9fff", alpha=0.10,
                                   edgecolor="#4d9fff", linewidth=1.0,
                                   linestyle="--", zorder=3))
    # traffic: frozen agents dim, moving agents bright
    frozen_tiles = set()
    snap = np.array([a.pos for a in traffic.agents])
    speeds = np.array([a.speed for a in traffic.agents])
    active_mask = np.array([tw.tile_of(p) in tiles for p in snap])
    ax.scatter(snap[~active_mask, 0], snap[~active_mask, 1], s=9,
               c="#9aa3b0", zorder=4, label=f"frozen (outside tiles)")
    sc = ax.scatter(snap[active_mask, 0], snap[active_mask, 1], s=12,
                    c=speeds[active_mask], cmap="plasma", vmin=0, vmax=9,
                    zorder=5, label="active traffic")
    ax.plot(ego_traj[:, 0], ego_traj[:, 1], color="#36d1dc", linewidth=2.2,
            zorder=6, label="ego vehicle")
    ax.scatter(*ego_traj[-1], marker="^", s=140, color="#36d1dc", zorder=7)
    ax.legend(loc="upper left", fontsize=8)
    ax.set_title("TwinWorld — active-tile scheduling (dashed) with "
                 "traffic flow and ego route")
    fig.colorbar(sc, ax=ax, label="traffic speed [m/s]", shrink=0.7)

    # ---- KPI time series ---------------------------------------------
    hist = tw.kpi.history
    t = [h["t"] for h in hist]
    ax2 = fig.add_subplot(gs[0, 1])
    ax2.plot(t, [h["traffic"]["mean_speed"] for h in hist],
             color="#7b4dd9", label="traffic mean speed")
    ax2.plot(t, [h["traffic"]["flow_fraction"] * 10 for h in hist],
             color="#2e9e5b", label="flow fraction ×10")
    ax2.set_xlabel("t [s]")
    ax2.set_title("Traffic KPIs")
    ax2.legend(fontsize=8)
    ax2.grid(alpha=0.3)

    ax3 = fig.add_subplot(gs[0, 2])
    ax3.plot(t, [h["mission"]["mean_progress"] for h in hist],
             color="#d64541", label="ego mission progress")
    ax3.plot(t, [h["energy"]["co2_kg"] for h in hist],
             color="#5c6b85", label="CO₂ [kg]")
    ax3.set_xlabel("t [s]")
    ax3.set_title("Mission / energy KPIs")
    ax3.legend(fontsize=8)
    ax3.grid(alpha=0.3)

    # ---- TwinSync deviation table --------------------------------------
    ax4 = fig.add_subplot(gs[1, 1:])
    ax4.axis("off")
    rows = [("edge", "real [m/s]", "twin [m/s]", "|diff|")]
    for edge, d in diff["edges"].items():
        rows.append((edge,
                     f"{d['real_speed']:.1f}",
                     "—" if d["twin_speed"] is None
                     else f"{d['twin_speed']:.1f}",
                     "—" if d["abs_diff"] is None
                     else f"{d['abs_diff']:.2f}"))
    rows.append(("summary", "", "",
                 f"mean |diff| = {diff['mean_abs_diff']:.2f} m/s"))
    table = ax4.table(cellText=rows[1:], colLabels=rows[0],
                      loc="center", cellLoc="center")
    table.scale(1.0, 1.5)
    ax4.set_title("TwinSync — real vs twin deviation on calibrated edges",
                  pad=18)

    fig.suptitle("Phase 3 — City digital twin: TwinWorld × TwinSync × CityKPI "
                 "(50 traffic agents, 15 s run)", fontsize=13)
    fig.tight_layout()
    out = os.path.join(OUT_DIR, "twin_dashboard.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def screenshot_sensor_planning():
    """NBV exploration coverage + cooperative 3-robot partition coverage."""
    env = GaussianSplatEnv.create_flat_ground(size=50.0, resolution=8)

    # ---- NBV ----------------------------------------------------------
    w = World(env, config=WorldConfig(dt=0.2, seed=0,
                                      lidar_rays=24, lidar_range=12.0))
    uav = UAV(name="u0", base_position=np.array([-10.0, -10.0, 5.0]))
    w.add_robot(uav)
    nbv = registry.create("sensorplan", "nbv")
    w.add_algorithm(nbv)
    nbv.setup(w, {"robot_id": "u0", "region_size": 40.0,
                  "region_origin": [-20.0, -20.0], "grid_res": 2.0})
    traj, coverage = [], []
    for _ in range(150):
        w.step()
        traj.append(uav.position[:2].copy())
        coverage.append(nbv.coverage())
    traj = np.array(traj)

    # ---- cooperative coverage -----------------------------------------
    w2 = World(env, config=WorldConfig(dt=0.2, seed=0,
                                       lidar_rays=8, lidar_range=5.0))
    colors = ["#d62728", "#1f77b4", "#2e9e5b"]
    trajs = [[] for _ in range(3)]
    for k in range(3):
        w2.add_robot(UAV(name=f"u{k}",
                         base_position=np.array([-10.0 + 10 * k, -10.0, 5.0])))
    coop = registry.create("sensorplan", "coop_sensing")
    w2.add_algorithm(coop)
    coop.setup(w2, {"region": (-15, -15, 15, 15), "speed": 3.0})
    coop_progress = []
    for _ in range(500):
        w2.step()
        for k in range(3):
            trajs[k].append(w2.robots[f"u{k}"].position[:2].copy())
        coop_progress.append(coop.progress())
    trajs = [np.array(t) for t in trajs]

    fig, axes = plt.subplots(1, 3, figsize=(16, 4.8), dpi=120)

    ax = axes[0]
    ax.set_facecolor("#20242c")
    grid = nbv.grid.cells
    ax.imshow(grid.T, origin="lower",
              extent=[-20, 20, -20, 20], cmap="YlGn", alpha=0.85,
              vmin=0, vmax=1.4)
    ax.plot(traj[:, 0], traj[:, 1], color="#36d1dc", linewidth=1.2,
            label="UAV path")
    ax.scatter(*traj[0], marker="*", s=160, color="white", zorder=5)
    ax.legend(fontsize=8, loc="upper right")
    ax.set_title(f"NextBestViewPlanner — explored cells "
                 f"({coverage[-1]:.0%} covered)")
    ax.set_xlabel("x [m]")

    ax = axes[1]
    ax.plot(np.arange(len(coverage)) * 0.2, coverage, color="#7b4dd9")
    ax.set_xlabel("t [s]")
    ax.set_ylabel("coverage fraction")
    ax.set_title("NBV coverage growth over time")
    ax.grid(alpha=0.3)
    ax.set_ylim(0, 1)

    ax = axes[2]
    ax.add_patch(plt.Rectangle((-15, -15), 30, 30, fill=False,
                               edgecolor="#3d4756", linestyle="--"))
    for k, tr in enumerate(trajs):
        ax.plot(tr[:, 0], tr[:, 1], color=colors[k], linewidth=1.0)
        ax.scatter(*tr[0], marker="o", s=60, color=colors[k])
        ax.scatter(*tr[-1], marker="X", s=80, color=colors[k])
    ax.set_xlim(-17, 17)
    ax.set_ylim(-17, 17)
    ax.set_aspect("equal")
    ax.set_title(f"CooperativeSensingSwarm — 3-robot partition "
                 f"({coop_progress[-1]:.0%} swept)")
    ax.set_xlabel("x [m]")

    fig.suptitle("Phase 3 — Sensor planning: NBV exploration + cooperative "
                 "coverage (registered: sensorplan/nbv, coverage, coop_sensing)")
    fig.tight_layout()
    out = os.path.join(OUT_DIR, "sensor_planning.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"[OK] {os.path.relpath(screenshot_twin_dashboard())}")
    print(f"[OK] {os.path.relpath(screenshot_sensor_planning())}")


if __name__ == "__main__":
    main()
