"""
CityKPI: city-level metric aggregation over the twin (functional design
§7.4).

Groups (all computed from the live :class:`~citylab.twin_world.TwinWorld`):

* **traffic** — mean agent speed, flow (moving fraction), throughput.
* **mission** — per-robot algorithm progress (driving-stack progress,
  navigation goal distance).
* **comm** — link availability + mean SNR from the latest snapshot.
* **perception** — SLAM / detection / driving metric aggregation from
  the registered algorithms.
* **energy** — Σ½·m·v²·dt proxy over robots and traffic (kWh) plus a
  CO₂ equivalent at a nominal grid intensity.

:meth:`CityKPI.update` is called once per twin tick; :meth:`report`
returns the latest snapshot plus time series for the dashboard.
"""

from __future__ import annotations

from typing import Any

import numpy as np

#: kg CO2 per kWh (nominal urban grid intensity — documentation value,
#: replace with regional data for real deployments)
CO2_KG_PER_KWH = 0.5
#: rolling-resistance coefficient (passenger-car typical)
CRR = 0.01
#: aerodynamic factor ½ρ·Cd·A in kW/(m/s)³ (passenger car, ~2.2 m² front)
AERO_KW_PER_MS3 = 0.4 / 1000.0


def _motion_power(mass_kg: float, v_ms: float) -> float:
    """Instantaneous motion power [kW]: rolling + aero, zero at standstill."""
    v = max(float(v_ms), 0.0)
    return CRR * mass_kg * 9.81 * v / 1000.0 + AERO_KW_PER_MS3 * v ** 3


class CityKPI:
    """Aggregates twin state into city-level KPIs each tick."""

    def __init__(self, history_len: int = 600):
        self._history_len = history_len
        self._t = 0.0
        self._steps = 0
        self._energy_kwh = 0.0
        self._throughput = 0            # vehicles that completed routes
        self.latest: dict[str, Any] = {}
        self.history: list[dict] = []

    # ------------------------------------------------------------------

    def update(self, twin) -> None:
        """One aggregation tick.  Cheap by design: O(robots + agents)."""
        dt = twin.cfg.dt
        self._t += dt
        self._steps += 1

        kpi: dict[str, Any] = {"t": round(self._t, 3)}

        # ---- traffic ---------------------------------------------------
        agents = getattr(twin.traffic, "agents", []) if twin.traffic else []
        if agents:
            speeds = np.array([a.speed for a in agents])
            kpi["traffic"] = {
                "n_vehicles": len(agents),
                "mean_speed": float(speeds.mean()),
                "flow_fraction": float((speeds > 0.5).mean()),
            }
        else:
            kpi["traffic"] = {"n_vehicles": 0, "mean_speed": 0.0,
                              "flow_fraction": 0.0}

        # ---- mission: per-robot algorithm progress -----------------------
        mission = {}
        for rid, robot in twin.robots.items():
            m = {"kind": type(robot).__name__,
                 "speed": float(np.linalg.norm(robot.state.base_velocity))}
            for alg in twin.algorithms:
                prog = getattr(alg, "_progress", None)
                if prog is not None and \
                        getattr(alg, "robot_id", rid) == rid:
                    m["progress"] = float(prog)
            mission[rid] = m
        kpi["mission"] = mission
        kpi["mission"]["mean_progress"] = float(np.mean(
            [m.get("progress", 0.0) for m in mission.values()])) \
            if mission else 0.0

        # ---- comm --------------------------------------------------------
        snap = twin.last_snapshot
        if snap is not None and getattr(snap, "links", None):
            links = snap.links
            up = [l for l in links if l.up]
            kpi["comm"] = {
                "n_links": len(links),
                "availability": len(up) / max(len(links), 1),
                "mean_snr_db": float(np.mean([l.snr_db for l in up]))
                if up else None,
            }
        else:
            kpi["comm"] = {"n_links": 0, "availability": None,
                           "mean_snr_db": None}

        # ---- perception: aggregate registered algorithm metrics -----------
        perception = {}
        for alg in twin.algorithms:
            try:
                metrics = alg.metrics()
            except Exception:
                continue
            for key, value in metrics.items():
                if isinstance(value, (int, float)):
                    perception[key] = float(value)
        kpi["perception"] = perception

        # ---- energy --------------------------------------------------------
        # physical proxy per moving body: rolling resistance + aerodynamic
        # drag, P = Crr·m·g·v + ½ρ·Cd·A·v³  (kW)
        power_kw = 0.0
        for robot in twin.robots.values():
            v = float(np.linalg.norm(robot.state.base_velocity))
            power_kw += _motion_power(robot.mass, v)
        for a in agents:
            power_kw += _motion_power(1500.0, a.speed)
        self._energy_kwh += power_kw * dt / 3600.0
        kpi["energy"] = {
            "kwh": float(self._energy_kwh),
            "co2_kg": float(self._energy_kwh * CO2_KG_PER_KWH),
        }

        self.latest = kpi
        self.history.append(kpi)
        if len(self.history) > self._history_len:
            self.history.pop(0)

    # ------------------------------------------------------------------

    def report(self) -> dict:
        """Latest KPI snapshot + short time series for the dashboard."""
        series = {}
        if self.history:
            keys = ("traffic.mean_speed", "traffic.flow_fraction",
                    "mission.mean_progress", "comm.availability")
            for key in keys:
                group, _, leaf = key.partition(".")
                series[key] = [
                    (h["t"], h[group].get(leaf))
                    for h in self.history[-120:]
                    if h.get(group) and h[group].get(leaf) is not None]
        return {"latest": self.latest, "series": series,
                "steps": self._steps, "energy_total": float(self._energy_kwh)}
