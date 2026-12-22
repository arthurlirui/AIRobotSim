"""
OpenStreetMap ``.osm`` (XML) loading for the city map.

Extracts buildings (closed ways tagged ``building``), road ways (tagged
``highway``) and their node coordinates, and converts WGS84 lat/lon to a
local ENU frame anchored at the map origin.

Coordinate model: the equirectangular local approximation —
``x = (lon - lon0) * 111320 * cos(lat0)``, ``y = (lat - lat0) * 110540`` —
accurate to well under a metre inside a single city, with no projection
library required.  When pyproj is installed the loader transparently uses
a proper UTM projection instead.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

try:  # optional higher-accuracy projection
    import pyproj  # type: ignore
    _HAS_PYPROJ = True
except Exception:  # pragma: no cover - optional dependency
    _HAS_PYPROJ = False

# Road types we recognise, grouped for drivability classification.
ROAD_TYPES = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "residential", "unclassified", "living_street", "service",
    "motorway_link", "trunk_link", "primary_link", "secondary_link",
    "tertiary_link",
}
FOOT_TYPES = {"footway", "path", "pedestrian", "steps", "living_street"}
CYCLE_TYPES = {"cycleway"}
# Default speed limits per road type (m/s), used when the OSM way carries
# no ``maxspeed`` tag.
DEFAULT_SPEED = {
    "motorway": 33.3, "trunk": 27.8, "primary": 22.2, "secondary": 16.7,
    "tertiary": 13.9, "residential": 8.3, "unclassified": 11.1,
    "living_street": 4.2, "service": 5.6, "cycleway": 5.6, "footway": 1.4,
    "pedestrian": 1.4, "steps": 0.7,
}


@dataclass
class OsmBuilding:
    """One extruded building footprint in local ENU metres."""
    id: int
    footprint: np.ndarray            # (N, 2) closed polygon (not repeated)
    height: float = 10.0             # metres
    tags: dict = field(default_factory=dict)
    levels: int = 0


@dataclass
class OsmRoad:
    """One road way in local ENU metres (polyline)."""
    id: int
    points: np.ndarray               # (N, 2)
    node_ids: list = field(default_factory=list)   # OSM ids, len == N
    road_type: str = "residential"
    oneway: bool = False
    speed_limit: float = 8.3         # m/s
    name: str = ""
    lanes: int = 1


@dataclass
class OsmCity:
    """Everything extracted from one ``.osm`` file, in local ENU."""
    origin_wgs84: tuple[float, float]        # (lat0, lon0)
    buildings: list[OsmBuilding] = field(default_factory=list)
    roads: list[OsmRoad] = field(default_factory=list)
    #: projection used for WGS84 → ENU ("utm" with pyproj, else
    #: "equirect"); consumers must convert with the same one
    proj: str = "equirect"

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        """(xmin, ymin, xmax, ymax) over all geometry."""
        pts = [b.footprint for b in self.buildings] + \
              [r.points for r in self.roads]
        if not pts:
            return (0.0, 0.0, 0.0, 0.0)
        allp = np.vstack(pts)
        return (float(allp[:, 0].min()), float(allp[:, 1].min()),
                float(allp[:, 0].max()), float(allp[:, 1].max()))

    def mean_building_height(self) -> float:
        if not self.buildings:
            return 0.0
        return float(np.mean([b.height for b in self.buildings]))


def _latlon_to_enu(lat: np.ndarray, lon: np.ndarray,
                   lat0: float, lon0: float) -> tuple[np.ndarray, np.ndarray]:
    """WGS84 → local ENU metres anchored at (lat0, lon0)."""
    if _HAS_PYPROJ:
        proj = pyproj.Proj(proj="utm", zone=int((lon0 + 180) // 6) + 1,
                           ellps="WGS84", datum="WGS84")
        e, n = proj(lon, lat)
        e0, n0 = proj(lon0, lat0)
        return np.asarray(e) - e0, np.asarray(n) - n0
    x = (np.asarray(lon) - lon0) * 111320.0 * np.cos(np.deg2rad(lat0))
    y = (np.asarray(lat) - lat0) * 110540.0
    return x, y


class OsmLoader:
    """Parse an ``.osm`` XML export into an :class:`OsmCity`."""

    def load(self, path_or_bytes) -> OsmCity:
        """Load from a file path, file object, or raw XML bytes."""
        if isinstance(path_or_bytes, bytes):
            root = ET.fromstring(path_or_bytes)
        else:
            root = ET.parse(path_or_bytes).getroot()
        return self._parse_root(root)

    def loads(self, xml_text: str) -> OsmCity:
        return self._parse_root(ET.fromstring(xml_text))

    # ------------------------------------------------------------------

    def _parse_root(self, root: ET.Element) -> OsmCity:
        nodes: dict[int, tuple[float, float]] = {}
        for node in root.findall("node"):
            nid = int(node.get("id"))
            nodes[nid] = (float(node.get("lat")), float(node.get("lon")))

        if not nodes:
            return OsmCity(origin_wgs84=(0.0, 0.0))

        lat0 = float(root.get("lat0", nodes[min(nodes)][0]))
        lon0 = float(root.get("lon0", nodes[min(nodes)][1]))

        # node id → ENU position
        ids = sorted(nodes)
        lats = np.array([nodes[i][0] for i in ids])
        lons = np.array([nodes[i][1] for i in ids])
        xs, ys = _latlon_to_enu(lats, lons, lat0, lon0)
        enu = {i: (float(x), float(y)) for i, x, y in zip(ids, xs, ys)}

        city = OsmCity(origin_wgs84=(lat0, lon0),
                       proj="utm" if _HAS_PYPROJ else "equirect")
        for way in root.findall("way"):
            tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
            refs = [int(nd.get("ref")) for nd in way.findall("nd")]
            refs = [r for r in refs if r in enu]
            if len(refs) < 2:
                continue
            pts = np.array([enu[r] for r in refs])

            if "building" in tags:
                if len(pts) >= 4 and np.allclose(pts[0], pts[-1]):
                    city.buildings.append(self._building(way, pts[:-1], tags))
                elif len(pts) >= 3:
                    # closed implicitly
                    city.buildings.append(self._building(way, pts, tags))
            elif "highway" in tags and pts.shape[0] >= 2:
                city.roads.append(self._road(way, refs, pts, tags))
        return city

    def _building(self, way: ET.Element, poly: np.ndarray,
                  tags: dict) -> OsmBuilding:
        # "3.5" / "2;3" both occur in the wild — parse defensively
        try:
            levels = int(float(tags.get("building:levels", 0) or 0))
        except (TypeError, ValueError):
            levels = 0
        try:
            height = float(tags.get("height", 0) or 0)
        except ValueError:
            height = 0.0
        if height <= 0:
            height = levels * 3.2 if levels > 0 else \
                self._fallback_height(poly)
        return OsmBuilding(id=int(way.get("id")), footprint=poly,
                           height=height, tags=tags, levels=levels)

    @staticmethod
    def _fallback_height(poly: np.ndarray) -> float:
        """No height tag: estimate from footprint area (small shop ↔ tower)."""
        area = BuildingModel.polygon_area(poly)
        return float(np.clip(6.0 + 22.0 * np.sqrt(area) / 40.0, 4.0, 60.0))

    def _road(self, way: ET.Element, refs: list, pts: np.ndarray,
              tags: dict) -> OsmRoad:
        rtype = tags["highway"]
        oneway = tags.get("oneway") in ("yes", "true", "1")
        # ``maxspeed`` 的 OSM 默认单位是 km/h；字段语义是 m/s（见
        # DEFAULT_SPEED），所以数值必须除以 3.6。"50 mph" 等带单位的
        # 值解析出数字后按 mph→m/s 换算。
        speed = 0.0
        raw = tags.get("maxspeed", "")
        if raw:
            text = raw.lower().strip()
            try:
                if text.endswith("mph"):
                    speed = float(text[:-3].strip()) * 0.44704
                elif text.endswith("knots"):
                    speed = float(text[:-5].strip()) * 0.51444
                elif text[0].isdigit() or text[0] in "+-.":
                    # 裸数值（可能带 "km/h"/"kmh" 后缀）：km/h → m/s
                    digits = text.split()[0]
                    speed = float(digits) / 3.6
            except ValueError:
                speed = 0.0
        if speed <= 0:
            speed = DEFAULT_SPEED.get(rtype, 8.3)
        # OSM 的 lanes 合法地可以是 "2;1"（分方向多值）或非数字
        # （"none"/"unmarked"）——取第一个可解析的值，全失败按 1 车道
        try:
            lanes = int(str(tags.get("lanes", 1)).split(";")[0])
        except ValueError:
            lanes = 1
        if lanes <= 0:
            lanes = 1
        return OsmRoad(id=int(way.get("id")), points=pts, node_ids=list(refs),
                       road_type=rtype, oneway=oneway, speed_limit=speed,
                       name=tags.get("name", ""), lanes=lanes)


# Imported at the bottom to avoid a cycle (BuildingModel does not import us).
from citymap.building_model import BuildingModel  # noqa: E402
