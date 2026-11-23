"""
City digital-twin orchestration package (`citylab/`).

Phase-by-phase home of the twin-layer pieces described in
[docs/city-digital-twin-design.md §7](../docs/city-digital-twin-design.md):
traffic coupling (Layer 0 built-in flow now; SUMO Layer 1 and CARLA
Layer 2 later), the tile-scheduled TwinWorld, TwinSync real-data
injection and CityKPI aggregation.

Currently implemented:
* :mod:`citylab.traffic_coupler` — :class:`TrafficAgent` lightweight
  street agents + :class:`BuiltinFlowCoupler`, the zero-dependency
  Layer-0 microscopic traffic flow (simplified Krauss-style following on
  road-network routes).  Traffic agents deliberately bypass robot
  dynamics — thousands of them must stay cheap — but they are visible
  to LiDAR / comm geometry through their positions.
"""

from citylab.traffic_coupler import (
    TrafficAgent,
    BuiltinFlowCoupler,
)
from citylab.sumo_coupler import (
    SumoCoupler, road_network_to_sumo, build_sumo_net,
    create_traffic_coupler,
)
from citylab.twin_world import TwinWorld
from citylab.twin_sync import TwinSync
from citylab.kpi import CityKPI

__all__ = [
    "TrafficAgent", "BuiltinFlowCoupler",
    "SumoCoupler", "road_network_to_sumo", "build_sumo_net",
    "create_traffic_coupler",
    "TwinWorld", "TwinSync", "CityKPI",
]
