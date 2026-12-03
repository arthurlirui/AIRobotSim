"""
Directed road graph with node snapping, Dijkstra routing and per-mode
drivable subgraphs.

Nodes hold ENU positions; every OSM road polyline is split at its shared
nodes so intersections emerge naturally from shared node ids.  Edges are
directed (duplicated both ways unless ``oneway``), each carrying road type,
speed limit and lane count — the substrate for ``algorithms.traffic``
routing and the future ``robots.vehicle`` driving stack.
"""

from __future__ import annotations

import heapq
from dataclasses import dataclass
from typing import Optional

import numpy as np

# Modes → which OSM highway types each may use.
_MODE_TYPES = {
    "car": {"motorway", "trunk", "primary", "secondary", "tertiary",
            "residential", "unclassified", "living_street", "service",
            "motorway_link", "trunk_link", "primary_link",
            "secondary_link", "tertiary_link"},
    "foot": {"footway", "path", "pedestrian", "steps", "living_street",
             "residential", "unclassified", "service", "tertiary"},
    "cycle": {"cycleway", "residential", "unclassified", "service",
              "living_street", "tertiary", "secondary"},
}


@dataclass
class RoadEdge:
    """One directed edge u → v."""
    u: int
    v: int
    length: float          # metres
    road_type: str
    speed_limit: float     # m/s
    lane_count: int
    oneway: bool = False   # True → the reverse (v, u) edge does not exist


class RoadNetwork:
    """Road graph over ENU node positions."""

    def __init__(self):
        self.node_pos: dict[int, np.ndarray] = {}
        self._adj: dict[int, list[RoadEdge]] = {}
        self._edge_types: set[str] = set()
        self._node_arr: Optional[np.ndarray] = None
        self._node_ids: Optional[list[int]] = None

    # ------------------------------------------------------------------
    # Construction
    # ------------------------------------------------------------------

    def add_node(self, nid: int, pos) -> None:
        self.node_pos[nid] = np.asarray(pos, dtype=float)[:2]
        self._node_arr = None

    def add_edge(self, u: int, v: int, length: float, road_type: str,
                 speed_limit: float = 8.3, lane_count: int = 1,
                 oneway: bool = False) -> None:
        self._adj.setdefault(u, []).append(
            RoadEdge(u, v, length, road_type, speed_limit, lane_count,
                     oneway=oneway))
        if not oneway:
            self._adj.setdefault(v, []).append(
                RoadEdge(v, u, length, road_type, speed_limit, lane_count,
                         oneway=oneway))
        self._edge_types.add(road_type)

    @classmethod
    def from_osm(cls, city) -> "RoadNetwork":
        """
        Build from an :class:`citymap.osm_loader.OsmCity`.

        OSM node ids are preserved; consecutive polyline vertices that are
        not shared with other ways still become graph nodes so geometry is
        kept exact.  Way crossings without a shared node do NOT create an
        intersection (matches OSM topology semantics).
        """
        net = cls()
        for road in city.roads:
            pts = road.points
            if pts.shape[0] < 2:
                continue
            # keep the OSM node ids so ways crossing at a shared node form a
            # real graph intersection
            ids = road.node_ids if len(road.node_ids) == pts.shape[0] \
                else list(range(pts.shape[0]))
            for nid, p in zip(ids, pts):
                net.add_node(nid, p)
            for k in range(pts.shape[0] - 1):
                seg = float(np.linalg.norm(pts[k + 1] - pts[k]))
                if seg < 1e-6:
                    continue
                net.add_edge(ids[k], ids[k + 1], seg, road.road_type,
                             road.speed_limit, road.lanes, road.oneway)
        net._build_index()
        return net

    def _build_index(self) -> None:
        ids = sorted(self.node_pos)
        self._node_ids = ids
        self._node_arr = (np.vstack([self.node_pos[i] for i in ids])
                          if ids else np.zeros((0, 2)))

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------

    @property
    def n_nodes(self) -> int:
        return len(self.node_pos)

    @property
    def n_edges(self) -> int:
        return sum(len(v) for v in self._adj.values())

    def neighbors(self, node: int) -> list[int]:
        return [e.v for e in self._adj.get(node, [])]

    def edges_of(self, node: int) -> list[RoadEdge]:
        return list(self._adj.get(node, []))

    def nearest_node(self, pos) -> int:
        pos = np.asarray(pos, dtype=float)[:2]
        arr, ids = self._node_arr, self._node_ids
        if arr is None or arr.shape[0] == 0:
            raise ValueError("empty road network")
        k = int(np.argmin(np.linalg.norm(arr - pos, axis=1)))
        return ids[k]

    def nearest_edge(self, pos) -> Optional[RoadEdge]:
        """Edge whose polyline (u→v segment) is closest to ``pos``."""
        pos = np.asarray(pos, dtype=float)[:2]
        best, best_d = None, np.inf
        for edges in self._adj.values():
            for e in edges:
                a, b = self.node_pos[e.u], self.node_pos[e.v]
                ab = b - a
                denom = float(ab @ ab) + 1e-12
                s = float(np.clip((pos - a) @ ab / denom, 0.0, 1.0))
                d = float(np.linalg.norm(a + s * ab - pos))
                if d < best_d:
                    best_d, best = d, e
        return best

    def drivable_subgraph(self, mode: str = "car") -> "RoadNetwork":
        """Copy of the network restricted to edges the mode may use.

        One-way restrictions survive the copy: a directed edge is re-added
        as directed, so routes never drive against traffic.
        """
        allowed = _MODE_TYPES.get(mode)
        if allowed is None:
            raise ValueError(f"unknown mode {mode!r}")
        sub = RoadNetwork()
        for nid, p in self.node_pos.items():
            sub.node_pos[nid] = p
        for edges in self._adj.values():
            for e in edges:
                if e.road_type in allowed and e.v not in sub.neighbors(e.u):
                    sub.add_edge(e.u, e.v, e.length, e.road_type,
                                 e.speed_limit, e.lane_count,
                                 oneway=e.oneway)
        sub._build_index()
        return sub

    def shortest_path(self, src: int, dst: int,
                      weight: str = "length") -> Optional[list[int]]:
        """
        Dijkstra over edge length (or travel time when ``weight="time"``).
        Returns the node sequence, or ``None`` when unreachable.
        """
        if src not in self.node_pos or dst not in self.node_pos:
            return None
        dist = {src: 0.0}
        prev: dict[int, int] = {}
        pq = [(0.0, src)]
        seen: set[int] = set()
        while pq:
            d, u = heapq.heappop(pq)
            if u in seen:
                continue
            seen.add(u)
            if u == dst:
                path = [u]
                while path[-1] in prev:
                    path.append(prev[path[-1]])
                return path[::-1]
            for e in self._adj.get(u, []):
                w = e.length if weight == "length" \
                    else e.length / max(e.speed_limit, 0.1)
                nd = d + w
                if nd < dist.get(e.v, np.inf):
                    dist[e.v] = nd
                    prev[e.v] = u
                    heapq.heappush(pq, (nd, e.v))
        return None

    def path_length(self, path: list[int]) -> float:
        return sum(float(np.linalg.norm(self.node_pos[path[k + 1]]
                                        - self.node_pos[path[k]]))
                   for k in range(len(path) - 1))

    def path_points(self, path: list[int]) -> np.ndarray:
        """Polyline (N, 2) through the path's nodes."""
        return np.vstack([self.node_pos[n] for n in path])

    def bounds(self) -> tuple[float, float, float, float]:
        arr = self._node_arr
        if arr is None or arr.shape[0] == 0:
            return (0.0, 0.0, 0.0, 0.0)
        return (float(arr[:, 0].min()), float(arr[:, 1].min()),
                float(arr[:, 0].max()), float(arr[:, 1].max()))
