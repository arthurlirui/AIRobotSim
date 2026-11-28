"""
Cluster-level network simulator.

Every simulation step the :class:`CommNetworkSimulator` recomputes the
channel state for every ordered pair of nodes, updates the
:class:`~comm.network.topology.Topology`, and emits a
:class:`CommSnapshot` describing the instantaneous state of the whole
swarm.  It also implements :meth:`send` which, given a source/destination
pair and a payload, finds a multi-hop route and reports delivery
outcome (delay, packet-error probability, drop reason).

This is the Layer-0..2 implementation: it uses whatever
:class:`~comm.channel.base.ChannelModel` each node is configured with.
Two performance paths sit on top of the naive per-pair loop:

- **Batch fast-path**: when every node shares one channel model exposing
  ``solve_network`` (e.g. :class:`~comm.channel.sionna_rt.SionnaRTChannel`),
  all pairs are solved with a single ray-tracing call.
- **Differential update**: with ``dirty_threshold_m`` set, pairs whose
  endpoints barely moved reuse their cached state instead of being
  recomputed each step.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional, Iterator, TYPE_CHECKING

import numpy as np

from comm.channel.base import ChannelModel, ChannelState, Pose
from comm.network.node import CommNode
from comm.network.topology import Topology, LinkEntry

if TYPE_CHECKING:
    from core.gaussian_splat_env import GaussianSplatEnv


# ---------------------------------------------------------------------------
# Snapshot & events
# ---------------------------------------------------------------------------

@dataclass
class LinkSnapshot:
    """A directional link as seen in one step's snapshot."""
    tx_id: str
    rx_id: str
    up: bool
    path_gain_db: float
    snr_db: float
    delay_ms: float
    capacity_bps: float
    ber: float
    distance_m: float
    los: bool


@dataclass
class CommEvent:
    """A topology event emitted during a step."""
    type: str               # "link_up", "link_down", "quality_change"
    tx_id: str
    rx_id: str
    timestamp: float
    details: dict = field(default_factory=dict)


@dataclass
class CommSnapshot:
    """Full swarm communication state at one timestep."""
    timestamp: float
    n_nodes: int
    links: list[LinkSnapshot]
    events: list[CommEvent]
    adjacency: np.ndarray   # bool matrix, node-index-ordered
    components: list[list[str]]


@dataclass
class DeliveryResult:
    """Outcome of a single :meth:`send` attempt."""
    delivered: bool
    path: list[str]
    end_to_end_delay_ms: float
    bottleneck_bps: float
    path_ber: float
    drop_reason: str = ""  # "" if delivered, else "no_route" / "link_down" / ...


# ---------------------------------------------------------------------------
# Simulator
# ---------------------------------------------------------------------------

class CommNetworkSimulator:
    """
    Drives the communication state of a robot swarm.

    Typical use::

        sim = CommNetworkSimulator(channel_model)
        sim.add_node("r1", pose1)
        sim.add_node("r2", pose2)
        snap = sim.step({"r1": pose1_new, "r2": pose2_new}, t=0.1)
    """

    def __init__(self, channel_model: Optional[ChannelModel] = None,
                 env: Optional["GaussianSplatEnv"] = None,
                 link_up_gain_db: Optional[float] = None,
                 dirty_threshold_m: Optional[float] = None):
        """
        Args:
            channel_model: default channel model used when a node has none
                of its own.  If ``None``, a FreeSpaceChannel (2.4 GHz) is
                used.
            env: optional 3DGS environment; passed to channel models that
                support geometric queries (Layer 1+).  Layer 0 ignores it.
            link_up_gain_db: override the topology's link-up threshold.
            dirty_threshold_m: differential-update displacement threshold.
                When set, a pair's channel state is only recomputed once
                either endpoint has moved more than this many metres
                since the pair was last computed; otherwise the cached
                state is reused (with an updated timestamp).  Quasi-static
                links are therefore *frozen* — fading and Doppler are not
                refreshed while nodes sit still, which is the intended
                speed/accuracy trade for ray-traced channels.  ``None``
                (default) recomputes every pair every step, exactly
                matching the pre-cache behaviour.
        """
        from comm.channel.statistical import FreeSpaceChannel
        if channel_model is None:
            channel_model = FreeSpaceChannel(carrier_hz=2.4e9)
        self.default_channel = channel_model
        self.env = env
        self.nodes: dict[str, CommNode] = {}
        self.topology: Optional[Topology] = None
        self._link_up_gain_db = link_up_gain_db
        self._prev_link_state: dict[tuple[str, str], bool] = {}
        self.last_snapshot: Optional[CommSnapshot] = None
        self.dirty_threshold_m = dirty_threshold_m
        #: Number of channel evaluations performed since construction
        #: (per-pair generate() calls, or batch states returned).  Doubles
        #: as the differential-update observability counter in tests.
        self.n_channel_evals = 0
        self._state_cache: dict[tuple[str, str], ChannelState] = {}
        self._pair_anchor: dict[tuple[str, str], tuple[np.ndarray,
                                                       np.ndarray]] = {}

    # ------------------------------------------------------------------
    # Node management
    # ------------------------------------------------------------------

    def add_node(self, node_id: str, pose: Optional[Pose] = None,
                 channel: Optional[ChannelModel] = None,
                 label: str = "") -> CommNode:
        if node_id in self.nodes:
            raise KeyError(f"Node '{node_id}' already exists")
        node = CommNode(
            node_id=node_id,
            pose=pose if pose is not None else Pose(),
            channel=channel if channel is not None else self.default_channel,
            label=label or node_id,
        )
        self.nodes[node_id] = node
        self._invalidate_cache()
        self._rebuild_topology()
        return node

    def remove_node(self, node_id: str) -> None:
        self.nodes.pop(node_id, None)
        self._invalidate_cache()
        self._rebuild_topology()

    def _rebuild_topology(self) -> None:
        ids = list(self.nodes.keys())
        self.topology = Topology(ids, link_up_gain_db=self._link_up_gain_db)

    # ------------------------------------------------------------------
    # Step — recompute every link for the current poses
    # ------------------------------------------------------------------

    def step(self, poses: Optional[dict[str, Pose]] = None,
             t: float = 0.0) -> CommSnapshot:
        """
        Advance the network by one timestep.

        Args:
            poses: mapping node_id -> new pose.  Nodes not present keep
                their previous pose.  ``None`` keeps all poses.
            t: simulation time (s).
        """
        if poses is not None:
            for nid, p in poses.items():
                if nid in self.nodes:
                    self.nodes[nid].pose = p.copy()
        if self.topology is None:
            self._rebuild_topology()
            if self.topology is None:
                raise RuntimeError("Topology not initialised")

        ids = list(self.nodes.keys())
        pair_keys = [(tx_id, rx_id) for tx_id in ids for rx_id in ids
                     if tx_id != rx_id]
        states = self._compute_states(ids, pair_keys, t)

        # Update topology.
        self.topology.update(states)

        # Detect events (link up/down transitions).
        events: list[CommEvent] = []
        new_state: dict[tuple[str, str], bool] = {}
        for st in states:
            up = self.topology.is_linked(st.tx_id, st.rx_id)
            new_state[(st.tx_id, st.rx_id)] = up
            prev = self._prev_link_state.get((st.tx_id, st.rx_id))
            if prev is None:
                if up:
                    events.append(CommEvent("link_up", st.tx_id, st.rx_id, t))
            elif prev != up:
                events.append(CommEvent(
                    "link_up" if up else "link_down",
                    st.tx_id, st.rx_id, t,
                    details={"path_gain_db": st.path_gain_db}))
        self._prev_link_state = new_state

        # Build link snapshots.
        link_snaps = [
            LinkSnapshot(
                tx_id=st.tx_id, rx_id=st.rx_id,
                up=self.topology.is_linked(st.tx_id, st.rx_id),
                path_gain_db=st.path_gain_db,
                snr_db=st.snr_db,
                delay_ms=st.delay_ms,
                capacity_bps=st.capacity_bps,
                ber=st.ber,
                distance_m=st.distance_m,
                los=st.los,
            )
            for st in states
        ]

        self.last_snapshot = CommSnapshot(
            timestamp=t,
            n_nodes=len(ids),
            links=link_snaps,
            events=events,
            adjacency=self.topology.adjacency.copy(),
            components=self.topology.connected_components(),
        )
        return self.last_snapshot

    # ------------------------------------------------------------------
    # Channel-state computation — batch fast-path + differential updates
    # ------------------------------------------------------------------

    def _invalidate_cache(self) -> None:
        self._state_cache.clear()
        self._pair_anchor.clear()

    def _moved(self, pose: Pose, anchor: np.ndarray) -> bool:
        return bool(np.linalg.norm(pose.position - anchor)
                    > self.dirty_threshold_m)

    def _remember(self, key: tuple[str, str], state: ChannelState,
                  tx_pose: Pose, rx_pose: Pose) -> ChannelState:
        """Store a freshly computed state and its position anchor."""
        self._state_cache[key] = state
        self._pair_anchor[key] = (tx_pose.position.copy(),
                                  rx_pose.position.copy())
        return state

    def _reuse(self, key: tuple[str, str], t: float) -> ChannelState:
        """Return the cached state for a quasi-static pair (new timestamp)."""
        state = self._state_cache[key]
        if state.timestamp != t:
            state = ChannelState(
                tx_id=state.tx_id, rx_id=state.rx_id, timestamp=t,
                path_gain_db=state.path_gain_db, los=state.los,
                distance_m=state.distance_m, delay_ms=state.delay_ms,
                doppler_hz=state.doppler_hz,
                bandwidth_hz=state.bandwidth_hz, snr_db=state.snr_db,
                capacity_bps=state.capacity_bps, ber=state.ber,
                cir=state.cir, metadata=state.metadata)
            self._state_cache[key] = state
        return state

    def _dirty_pairs(self, pair_keys: list[tuple[str, str]]
                     ) -> set[tuple[str, str]]:
        """Pairs whose endpoints moved beyond ``dirty_threshold_m``."""
        dirty: set[tuple[str, str]] = set()
        for key in pair_keys:
            anchor = self._pair_anchor.get(key)
            if anchor is None:
                dirty.add(key)
                continue
            tx_pose = self.nodes[key[0]].pose
            rx_pose = self.nodes[key[1]].pose
            if self._moved(tx_pose, anchor[0]) or \
                    self._moved(rx_pose, anchor[1]):
                dirty.add(key)
        return dirty

    def _compute_states(self, ids: list[str],
                        pair_keys: list[tuple[str, str]],
                        t: float) -> list[ChannelState]:
        """
        Channel states for every ordered pair, via the cheapest route:

        1. **Batch fast-path** — when all nodes share one channel model
           that exposes ``solve_network`` (e.g. SionnaRTChannel), all
           pairs are ray-traced with a *single* solver call.
        2. **Differential update** — when ``dirty_threshold_m`` is set,
           quasi-static pairs reuse their cached state instead of being
           recomputed (or batch-solved at all, if nothing moved).
        3. **Per-pair fallback** — the original behaviour: one
           ``generate()`` per ordered pair.
        """
        # Batch fast-path applicability: a single shared channel instance
        # with a batch solver (mixed per-node channels fall back to 3).
        batch_channel = None
        if ids:
            first = self.nodes[ids[0]].channel
            if all(self.nodes[i].channel is first for i in ids) and \
                    hasattr(first, "solve_network"):
                batch_channel = first

        dirty = self._dirty_pairs(pair_keys) \
            if self.dirty_threshold_m is not None else None

        if batch_channel is not None:
            poses = {i: self.nodes[i].pose for i in ids}
            if dirty is None:
                states = batch_channel.solve_network(poses, t=t)
                self.n_channel_evals += len(states)
                return states
            if not dirty:
                return [self._reuse(k, t) for k in pair_keys]
            states = batch_channel.solve_network(poses, t=t,
                                                 pair_filter=dirty)
            self.n_channel_evals += len(states)
            fresh = {(s.tx_id, s.rx_id): s for s in states}
            return [self._remember(k, fresh[k],
                                   self.nodes[k[0]].pose,
                                   self.nodes[k[1]].pose)
                    if k in fresh else self._reuse(k, t)
                    for k in pair_keys]

        # Per-pair fallback (with optional differential filtering).
        out: list[ChannelState] = []
        for key in pair_keys:
            if dirty is not None and key not in dirty:
                out.append(self._reuse(key, t))
                continue
            tx = self.nodes[key[0]]
            rx = self.nodes[key[1]]
            st = tx.channel.generate(
                tx.pose, rx.pose, t=t, env=self.env,
                tx_id=key[0], rx_id=key[1])
            self.n_channel_evals += 1
            out.append(self._remember(key, st, tx.pose, rx.pose))
        return out

    # ------------------------------------------------------------------
    # Send — multi-hop delivery
    # ------------------------------------------------------------------

    def send(self, src_id: str, dst_id: str, payload_size_bits: int = 1000,
             max_hops: int = 16) -> DeliveryResult:
        """
        Attempt delivery from ``src_id`` to ``dst_id`` over the current
        topology.  Uses Dijkstra by delay; reports end-to-end delay,
        bottleneck capacity and product BER along the chosen path.
        """
        if self.topology is None:
            return DeliveryResult(False, [], math.inf, 0.0, 1.0,
                                  drop_reason="no_topology")
        if src_id not in self.nodes or dst_id not in self.nodes:
            return DeliveryResult(False, [], math.inf, 0.0, 1.0,
                                  drop_reason="unknown_node")

        path = self.topology.route(src_id, dst_id, max_hops=max_hops)
        if path is None:
            return DeliveryResult(False, [], math.inf, 0.0, 1.0,
                                  drop_reason="no_route")

        q = self.topology.route_quality(path)
        # Per-packet delivery probability: the whole payload survives all
        # hops, i.e. (1 - path_ber) ** payload_size_bits.  For
        # deterministic reporting we flag delivered when that probability
        # is at least 50% (rather than the raw per-bit BER).
        survival = (1.0 - min(q["path_ber"], 1.0)) ** max(payload_size_bits, 1)
        delivered = survival >= 0.5
        return DeliveryResult(
            delivered=delivered,
            path=path,
            end_to_end_delay_ms=q["delay_ms"]
                + payload_size_bits / max(q["bottleneck_bps"], 1.0) * 1e3,
            bottleneck_bps=q["bottleneck_bps"],
            path_ber=q["path_ber"],
            drop_reason="" if delivered else "high_ber",
        )

    # ------------------------------------------------------------------
    # Convenience iterators
    # ------------------------------------------------------------------

    def iter_links(self) -> Iterator[LinkEntry]:
        """Yield all directional links currently in the topology table."""
        if self.topology is None:
            return iter(())
        return iter(self.topology.links.values())

    def summary(self) -> dict:
        """Compact summary string for logging."""
        if self.last_snapshot is None:
            return {"n_nodes": len(self.nodes), "n_links": 0, "n_events": 0}
        snap = self.last_snapshot
        n_up = sum(1 for lk in snap.links if lk.up)
        return {
            "n_nodes": snap.n_nodes,
            "n_links": len(snap.links),
            "n_links_up": n_up,
            "n_events": len(snap.events),
            "n_components": len(snap.components),
            "timestamp": snap.timestamp,
        }
