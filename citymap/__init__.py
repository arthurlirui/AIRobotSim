"""
City map package: city-scale spatial foundation for the digital twin.

Turns public GIS data (OpenStreetMap) plus optional block-wise 3DGS
reconstructions into one queryable city model:

* :mod:`citymap.osm_loader`     — parse ``.osm`` XML into buildings / roads.
* :mod:`citymap.road_network`   — directed road graph with routing.
* :mod:`citymap.building_model` — extruded white-model meshes with ray /
                                  collision queries.
* :mod:`citymap.gs_city`        — block-partitioned 3DGS city (LoD-ready).
* :mod:`citymap.semantics`      — zones (nofly / corridor / work / comm_weak).
* :mod:`citymap.citymap_api`    — :class:`CityMap`, the unified facade whose
                                  query surface mirrors
                                  :class:`core.gaussian_splat_env.GaussianSplatEnv`
                                  so existing callers (comm Layer-1 LOS,
                                  interaction, sensors) upgrade to the city
                                  scale by swapping the env reference.

Zero hard dependencies beyond numpy: WGS84→ENU uses the local equirectangular
approximation (fine for a single city), and every query works on the
procedurally generated fallback city so the pipeline runs end to end without
any downloaded data.
"""

from citymap.osm_loader import OsmLoader, OsmCity, OsmBuilding
from citymap.road_network import RoadNetwork, RoadEdge
from citymap.building_model import BuildingModel
from citymap.gs_city import Block, GaussianCity
from citymap.semantics import Zone, ZoneSet
from citymap.citymap_api import CityMap
from citymap.city_detail import city_detail

__all__ = [
    "OsmLoader", "OsmCity", "OsmBuilding",
    "RoadNetwork", "RoadEdge",
    "BuildingModel",
    "Block", "GaussianCity",
    "Zone", "ZoneSet",
    "CityMap",
    "city_detail",
]
