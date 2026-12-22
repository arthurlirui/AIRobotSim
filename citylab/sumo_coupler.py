"""
TrafficCoupler Layer 1: SUMO TraCI adapter, with the built-in Layer 0
flow as an always-available fallback.

SUMO integration strategy (functional design §7.2):

* :func:`road_network_to_sumo` exports the platform's road network to
  SUMO plain-XML input (``.nod.xml`` + ``.edg.xml``) so ``netconvert``
  can build a network without touching the citymap.
* :class:`SumoCoupler` runs a headless ``sumo`` via :mod:`traci` and
  mirrors vehicle positions back as :class:`TrafficAgent`-compatible
  snapshots each step.
* :func:`create_traffic_coupler` picks SUMO when :mod:`traci` is
  importable **and** a ``sumo`` binary is on PATH, otherwise silently
  falls back to :class:`BuiltinFlowCoupler` (Layer 0) — the zero-
  dependency guarantee of the design.

``traci`` / SUMO are optional dependencies: nothing here is imported at
package load time.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from typing import Optional

import numpy as np

from citylab.traffic_coupler import (
    TrafficAgent, TrafficCoupler, BuiltinFlowCoupler,
)
from citymap.road_network import RoadNetwork


# ---------------------------------------------------------------------------
# Road network → SUMO plain XML export
# ---------------------------------------------------------------------------

def road_network_to_sumo(net: RoadNetwork, out_dir: str,
                         net_name: str = "city") -> str:
    """
    Export the road network as SUMO plain XML (nodes + edges).

    Writes ``<net_name>.nod.xml`` and ``<net_name>.edg.xml`` into
    ``out_dir`` and returns the nod.xml path.  Run SUMO's ``netconvert``
    on the pair to obtain a routable ``.net.xml``:

        netconvert -n city.nod.xml -e city.edg.xml -o city.net.xml
    """
    os.makedirs(out_dir, exist_ok=True)
    nod_path = os.path.join(out_dir, f"{net_name}.nod.xml")
    edg_path = os.path.join(out_dir, f"{net_name}.edg.xml")

    with open(nod_path, "w") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<nodes>\n')
        for nid, pos in net.node_pos.items():
            f.write(f'    <node id="{nid}" x="{pos[0]:.3f}" '
                    f'y="{-pos[1]:.3f}"/>\n')
        f.write("</nodes>\n")

    with open(edg_path, "w") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<edges>\n')
        seen = set()
        k = 0
        for edges in net._adj.values():
            for e in edges:
                # SUMO <edge> is *directed*: a two-way street must export
                # both (u,v) and (v,u) — only exact (u, v) duplicates are
                # skipped, never the reverse direction.
                if (e.u, e.v) in seen:
                    continue
                seen.add((e.u, e.v))
                # SUMO speed is km/h; ENU y is flipped on export so the
                # network matches SUMO's right-handed coordinate frame
                f.write(f'    <edge id="e{k}" from="{e.u}" to="{e.v}" '
                        f'numLanes="{max(1, e.lane_count)}" '
                        f'speed="{e.speed_limit * 3.6:.1f}" '
                        f'priority="{_sumo_priority(e.road_type)}"/>\n')
                k += 1
        f.write("</edges>\n")
    return nod_path


def _sumo_priority(road_type: str) -> int:
    return {"motorway": 13, "trunk": 11, "primary": 9, "secondary": 7,
            "tertiary": 5}.get(road_type, 3)


def build_sumo_net(net: RoadNetwork, out_dir: str,
                   net_name: str = "city") -> Optional[str]:
    """Export + netconvert; returns the .net.xml path or None when
    ``netconvert`` is not installed."""
    if shutil.which("netconvert") is None:
        return None
    road_network_to_sumo(net, out_dir, net_name)
    net_xml = os.path.join(out_dir, f"{net_name}.net.xml")
    subprocess.run(
        ["netconvert", "-n", os.path.join(out_dir, f"{net_name}.nod.xml"),
         "-e", os.path.join(out_dir, f"{net_name}.edg.xml"),
         "-o", net_xml],
        check=True, capture_output=True)
    return net_xml


# ---------------------------------------------------------------------------
# Layer 1 adapter
# ---------------------------------------------------------------------------

class SumoCoupler(TrafficCoupler):
    """
    SUMO TraCI adapter (Layer 1).

    Mirrors SUMO vehicle ids / positions / speeds / headings into the
    platform's :class:`TrafficAgent` snapshot format every step.  The
    route / demand modelling (``rou.xml``, flows, trips) stays on the
    SUMO side; this class only synchronises state, matching the
    Layer-0/1 contract split.
    """

    def __init__(self, sumo_binary: str = "sumo",
                 net_xml: Optional[str] = None,
                 extra_args: Optional[list[str]] = None,
                 work_dir: Optional[str] = None):
        self.sumo_binary = sumo_binary
        self.net_xml = net_xml
        self.extra_args = list(extra_args or [])
        self.work_dir = work_dir or tempfile.mkdtemp(prefix="airsim_sumo_")
        self._traci = None
        self._label = "airsim"
        self.agents: list[TrafficAgent] = []

    # ------------------------------------------------------------------

    @staticmethod
    def available() -> bool:
        """True when both :mod:`traci` and a ``sumo`` binary exist."""
        try:
            import traci  # noqa: F401
        except ImportError:
            return False
        return shutil.which("sumo") is not None

    def setup(self, road_network: RoadNetwork, n_agents: int,
              seed: int = 0) -> None:
        import traci  # optional dependency, imported here on purpose

        if self.net_xml is None:
            built = build_sumo_net(road_network, self.work_dir)
            if built is None:
                raise RuntimeError(
                    "SUMO netconvert not available — export the network "
                    "with road_network_to_sumo() and pass net_xml, or use "
                    "BuiltinFlowCoupler (Layer 0)")
            self.net_xml = built
        cmd = [self.sumo_binary, "-c", self._write_config()]
        traci.start(cmd, label=self._label)
        self._traci = traci.getConnection(self._label)
        # demand: random trips via the SUMO API would need duarouter;
        # for the live coupling we spawn vehicles directly on random
        # edges (matched to the requested agent count)
        rng = np.random.default_rng(seed)
        edges = self._traci.edge.getIDList()
        for i in range(n_agents):
            edge = edges[int(rng.integers(len(edges)))]
            veh = f"car{i}"
            self._traci.route.add(f"r{i}", [edge])
            self._traci.vehicle.add(veh, f"r{i}",
                                    typeID="DEFAULT_VEHTYPE",
                                    departSpeed="max")
            self.agents.append(TrafficAgent(
                id=veh, route=[0], desired_speed=8.0))

    def _write_config(self) -> str:
        cfg = os.path.join(self.work_dir, "city.sumocfg")
        with open(cfg, "w") as f:
            f.write(
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                "<configuration>\n"
                '  <input><net-file value="'
                + os.path.basename(self.net_xml) + '"/></input>\n'
                '  <time><step-length value="0.1"/></time>\n'
                "</configuration>\n")
        return cfg

    # ------------------------------------------------------------------

    def step(self, dt: float, active_tiles=None,
             tile_size: float = 100.0) -> list[TrafficAgent]:
        # SUMO evolves the whole network itself; the tile set is accepted
        # for interface compatibility and reported, not enforced.
        if self._traci is None:
            return self.agents
        self._traci.simulationStep()
        for a in self.agents:
            if self._traci.vehicle.getIDList() and \
                    a.id in self._traci.vehicle.getIDList():
                pos = self._traci.vehicle.getPosition(a.id)
                a.pos = np.array([pos[0], -pos[1]])   # undo the y-flip
                a.speed = self._traci.vehicle.getSpeed(a.id)
                # SUMO angle: degrees clockwise from north (SUMO y = -ENU y).
                # Platform heading: radians, atan2(dy, dx) from ENU +x.
                angle = float(self._traci.vehicle.getAngle(a.id))
                a.heading = float(np.deg2rad(angle) - np.pi / 2.0)
        return self.agents

    def close(self) -> None:
        if self._traci is not None:
            self._traci.close()
            self._traci = None


# ---------------------------------------------------------------------------
# Factory: prefer SUMO, fall back to Layer 0
# ---------------------------------------------------------------------------

def create_traffic_coupler(prefer: str = "auto",
                           **kwargs) -> TrafficCoupler:
    """
    Pick the best available traffic backend.

    ``prefer="auto"`` (default): SUMO when available, otherwise the
    built-in Layer 0 flow.  ``prefer="builtin"`` forces Layer 0.
    """
    if prefer == "auto" and SumoCoupler.available():
        # SumoCoupler 只接受它 __init__ 声明的参数；此前 **kwargs 全量
        # 转发让 create_traffic_coupler(desired_speed=...) 在装了
        # SUMO 的机器上反而 TypeError
        import inspect
        accepted = inspect.signature(SumoCoupler.__init__).parameters
        filtered = {k: v for k, v in kwargs.items() if k in accepted}
        return SumoCoupler(**filtered)
    return BuiltinFlowCoupler(
        desired_speed=kwargs.get("desired_speed", 8.0))
