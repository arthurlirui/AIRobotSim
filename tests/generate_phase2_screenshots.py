"""
Phase-2 screenshots: autonomous vehicle driving on the mini-city road
network, and the fixed-vs-adaptive signal-control comparison.

Run:  python -m tests.generate_phase2_screenshots
"""

import os
import sys

import numpy as np

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from citymap import CityMap  # noqa: E402
from robots import BicycleVehicle  # noqa: E402
from simlab.world import World, WorldConfig  # noqa: E402
from simlab.registry import registry  # noqa: E402
from algorithms.traffic import (  # noqa: E402
    FixedCycleSignal, AdaptiveSignal,
)

MINI_CITY = os.path.join(os.path.dirname(__file__), "..", "assets", "city",
                         "mini_city.osm")
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")

GROUND = "#eef1f4"
ROAD = "#e8b83a"
BUILD = "#b8c4d0"
EDGE = "#3d4756"


def _city() -> CityMap:
    return CityMap.from_osm(MINI_CITY)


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
            ax.plot([a[0], b[0]], [a[1], b[1]], color=ROAD, linewidth=3.0,
                    zorder=1, solid_capstyle="round")
    ax.set_aspect("equal")
    ax.set_xlabel("x [m]")
    ax.set_ylabel("y [m]")


def screenshot_vehicle_route():
    """Ego vehicle crossing the city: trajectory coloured by speed."""
    cm = _city()
    world = World(cm, config=WorldConfig(dt=0.1, seed=0,
                                         lidar_rays=8, lidar_range=5.0))
    vehicle = BicycleVehicle(name="ego",
                             base_position=np.array([-200.0, -150.0, 0.0]))
    world.add_robot(vehicle)
    stack = registry.create("driving", "astar_frenet")
    world.add_algorithm(stack)
    stack.setup(world, {
        "robot_id": "ego",
        "origin": [-200.0, -150.0, 0.0],
        "destination": [200.0, 150.0, 0.0],
        "cruise_speed": 9.0,
        "obstacles": [[60.0, 12.0]],          # off-route → no stop needed
    })

    traj, speeds, times, lat_err = [], [], [], []
    for k in range(2000):
        outputs = world.step()
        traj.append(vehicle.position[:2].copy())
        speeds.append(vehicle.speed)
        times.append(k * 0.1)
        if outputs and outputs[0].data.get("done"):
            break
    traj = np.array(traj)
    speeds = np.array(speeds)

    fig, (ax, ax2) = plt.subplots(
        1, 2, figsize=(13, 6.4), dpi=120,
        gridspec_kw={"width_ratios": [1.4, 1.0]})

    _draw_city(ax, cm)
    route_pts = cm.roads.path_points(stack.route)
    ax.plot(route_pts[:, 0], route_pts[:, 1], color="#3d4756",
            linewidth=1.2, linestyle="--", zorder=3, label="planned route")
    sc = ax.scatter(traj[:, 0], traj[:, 1], c=speeds, cmap="turbo",
                    s=4, zorder=4)
    ax.scatter(*traj[0], marker="*", s=220, color="#d64541", zorder=5,
               label="start")
    ax.scatter(*traj[-1], marker="X", s=160, color="#2e7d32", zorder=5,
               label="goal")
    fig.colorbar(sc, ax=ax, label="speed [m/s]", shrink=0.8)
    m = stack.metrics()
    ax.legend(loc="upper left")
    ax.set_title(f"Ego vehicle — {len(stack.route)}-hop route, "
                 f"{len(traj) * 0.1:.0f} s")

    ax2.plot(times, speeds, color="#1f77b4", linewidth=1.5)
    ax2.fill_between(times, 0, speeds, alpha=0.15)
    ax2.set_xlabel("t [s]")
    ax2.set_ylabel("speed [m/s]")
    ax2.set_title(f"Speed profile (corner slow-downs)\n"
                  f"mean lateral error {m['drive.mean_lateral_error']:.2f} m · "
                  f"max {m['drive.max_lateral_error']:.2f} m")
    ax2.grid(alpha=0.3)

    fig.suptitle("Phase 2 — Autonomous vehicle on the mini-city road "
                 "network (bicycle model + A* routing + Pure Pursuit)")
    fig.tight_layout()
    out = os.path.join(OUT_DIR, "city_vehicle_route.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def _simulate(controller, demand, horizon_s=600.0, dt=1.0, green_time=20.0,
              seed=0, collect=False):
    """Toy signalised junction (same model as the unit test)."""
    rng = np.random.default_rng(seed)
    queues = np.zeros(4)
    waited = [[] for _ in range(4)]
    phase, elapsed = 0, 0.0
    total_delay, served = 0.0, 0
    hist_q, hist_p = [], []
    t = 0.0
    while t < horizon_s:
        for i in range(4):
            for _ in range(rng.poisson(demand[i] * dt)):
                queues[i] += 1
                waited[i].append(t)
        inter_q = queues.tolist()
        inter = {"id": "i0", "queues": inter_q, "phase": phase,
                 "elapsed": elapsed, "green_time": green_time}
        out = controller.step(None, {"intersections": [inter]})
        new_phase = out.data["phase"].get("i0", phase)
        if new_phase != phase:
            phase, elapsed = new_phase, 0.0
        else:
            elapsed += dt
        for p in (phase, (phase + 2) % 4):
            if queues[p] > 0:
                queues[p] -= 1
                served += 1
                total_delay += t - waited[p].pop(0)
        if collect:
            hist_q.append(queues.copy())
            hist_p.append(phase)
        t += dt
    return total_delay / max(served, 1), served, np.array(hist_q), hist_p


def screenshot_signal_comparison():
    """Fixed vs adaptive signal control under asymmetric demand."""
    demand = [0.30, 0.06, 0.30, 0.06]     # NS arms 5× the EW load
    f_delay, f_served, f_q, f_phases = _simulate(
        FixedCycleSignal(), demand, collect=True, seed=0)
    a_delay, a_served, a_q, a_phases = _simulate(
        AdaptiveSignal(), demand, green_time=10.0, collect=True, seed=0)

    fig, axes = plt.subplots(1, 3, figsize=(15, 4.6), dpi=120)
    t = np.arange(len(f_q))

    ax = axes[0]
    ax.plot(t, f_q[:, 0], color="#d62728", label="NS queue (fixed)")
    ax.plot(t, f_q[:, 1], color="#1f77b4", label="EW queue (fixed)")
    ax.plot(t, a_q[:, 0], color="#d62728", alpha=0.45, linestyle="--",
            label="NS queue (adaptive)")
    ax.plot(t, a_q[:, 1], color="#1f77b4", alpha=0.45, linestyle="--",
            label="EW queue (adaptive)")
    ax.set_xlabel("t [s]")
    ax.set_ylabel("queue length [veh]")
    ax.set_title("Intersection queues over time")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.3)

    ax = axes[1]
    # phase timeline strips
    for row, (phases, label) in enumerate(
            ((f_phases, "fixed"), (a_phases, "adaptive"))):
        phases = np.array(phases)
        for p in range(4):
            mask = (phases == p).astype(float)
            ax.fill_between(t, row + p * 0.22, row + p * 0.22 + 0.18,
                            where=mask > 0,
                            color=["#d62728", "#1f77b4", "#ff9896", "#aec7e8"][p])
    ax.set_yticks([0.3, 1.3])
    ax.set_yticklabels(["fixed", "adaptive"])
    ax.set_xlabel("t [s]")
    ax.set_title("Green-phase timeline (red=NS, blue=EW)")

    ax = axes[2]
    bars = ax.bar(["fixed\ncycle", "adaptive\nqueue-weighted"],
                  [f_delay, a_delay], color=["#8b98a8", "#2e9e5b"],
                  width=0.55)
    for b, v in zip(bars, (f_delay, a_delay)):
        ax.text(b.get_x() + b.get_width() / 2, v + 0.1,
                f"{v:.1f} s", ha="center", fontweight="bold")
    ax.set_ylabel("mean vehicle delay [s]")
    ax.set_title(f"Adaptive saves {1 - a_delay / f_delay:.0%} delay "
                 f"(served {a_served} vs {f_served} veh)")
    ax.grid(alpha=0.3, axis="y")

    fig.suptitle("Phase 2 — Signal control comparison on a 4-arm junction "
                 "(asymmetric demand: NS 0.30 veh/s, EW 0.06 veh/s)")
    fig.tight_layout()
    out = os.path.join(OUT_DIR, "traffic_signal_comparison.png")
    fig.savefig(out)
    plt.close(fig)
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"[OK] {os.path.relpath(screenshot_vehicle_route())}")
    print(f"[OK] {os.path.relpath(screenshot_signal_comparison())}")


if __name__ == "__main__":
    main()
