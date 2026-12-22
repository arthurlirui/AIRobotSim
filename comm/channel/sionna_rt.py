"""
Layer 2 channel: Sionna RT ray tracing (NVIDIA Sionna ≥ 1.0 / 2.x).

This adapter bridges the platform's unified ``ChannelModel`` interface to
`Sionna RT <https://nvlabs.github.io/sionna/>`_, NVIDIA's differentiable
ray-tracing wireless simulator built on Mitsuba 3.  While Layer 0/1
models estimate path loss statistically (+ geometric occlusion), this
layer **computes** the channel from scene geometry: specular reflections,
diffuse scattering, diffraction and the full channel impulse response.

Design (adapter pattern, same as every other channel):

    SionnaRTChannel(env_or_scene).generate(tx_pose, rx_pose, t)
        → ChannelState(path_gain_db=…, cir=…, los=…, delay_ms=…)

Scene sources, in priority order:
  1. A Sionna ``Scene`` passed directly (advanced users — load any
     Mitsuba XML / Sionna built-in scene).
  2. The platform's :class:`GaussianSplatEnv` — the splat set is
     converted to an axis-aligned-box Mitsuba scene (one box per splat,
     scaled to 1σ) so ray tracing runs on the *same reconstruction* the
     robots walk on.  Splat materials come from
     :class:`~comm.channel.material_db.MaterialDB` (color heuristics by
     default, user-overridable, thickness calibratable).
  3. A flat-ground fallback scene (no env, no scene).

Because a Mitsuba scene rebuild is expensive, the adapter caches the
built scene and reuses it across ``generate`` calls; only the transmitter
/ receiver positions move.  For swarm simulation use
:meth:`solve_network`, which solves **all** node pairs with a single
``PathSolver`` invocation instead of one per pair.

Sionna is an optional dependency: importing this module without sionna
installed raises a helpful ImportError.  The rest of the comm stack
(Layer 0/1, THz, FSO, fiber) works without it.
"""

from __future__ import annotations

import numpy as np
from typing import Optional, TYPE_CHECKING

from comm.channel.base import ChannelModel, ChannelState, Pose
from comm.channel.material_db import (
    MaterialDB, assemble_scene_xml,
)

if TYPE_CHECKING:
    from core.gaussian_splat_env import GaussianSplatEnv

try:
    import sionna
    from sionna.rt import load_scene, PathSolver, PlanarArray, Transmitter, Receiver
    import drjit as dr
    SIONNA_AVAILABLE = True
except ImportError:  # pragma: no cover - exercised only without sionna
    sionna = None
    SIONNA_AVAILABLE = False


class SionnaRTChannel(ChannelModel):
    """
    Ray-traced channel backed by Sionna RT (Fidelity Level 2).

    Args:
        env: optional :class:`GaussianSplatEnv` — its splats become
            Mitsuba radio boxes (1σ extents, ITU material by default).
        scene: optional prebuilt Sionna ``Scene`` (overrides ``env``).
        carrier_hz: carrier frequency (Hz), default 3.5 GHz (5G NR n78).
        max_depth: maximum number of interactions per path
            (reflection / diffraction).
        scattering: enable diffuse scattering.
        diffraction: enable edge diffraction (wedge diffraction on
            Sionna ≥ 1.0).
        material_db: optional :class:`MaterialDB` for splat → ITU
            material assignment.  Built from the defaults when ``None``.
        material_classifier: convenience — ``classifier`` forwarded to a
            fresh :class:`MaterialDB` (ignored when ``material_db`` given).
        thickness_overrides: convenience — ``{material: thickness_m}``
            forwarded to a fresh :class:`MaterialDB` (ignored when
            ``material_db`` given).
    """

    FIDELITY_LEVEL = 2

    def __init__(self, env: Optional["GaussianSplatEnv"] = None,
                 scene=None, carrier_hz: float = 3.5e9,
                 max_depth: int = 2,
                 scattering: bool = False,
                 diffraction: bool = False,
                 material_db: Optional[MaterialDB] = None,
                 material_classifier=None,
                 thickness_overrides: Optional[dict] = None,
                 **kwargs):
        if not SIONNA_AVAILABLE:
            raise ImportError(
                "Sionna is not installed. Install it with "
                "`pip install sionna` (requires Python ≥ 3.10) to use "
                "SionnaRTChannel. The Layer-0/1 channel models do not "
                "need it.")
        super().__init__(**kwargs)

        self.carrier_hz = float(carrier_hz)
        self.max_depth = int(max_depth)
        self.scattering = bool(scattering)
        self.diffraction = bool(diffraction)
        self.material_db = material_db if material_db is not None else \
            MaterialDB(classifier=material_classifier,
                       thickness_overrides=thickness_overrides)

        self._mesh_records: list[tuple[str, str, str]] = []
        self._net_devices: list = []        # [(tx, rx)] pool for solve_network
        if scene is None:
            self._scene, self._mesh_dir = self._build_scene(env)
        else:
            self._scene, self._mesh_dir = scene, None
        self._configure_scene()

    # ------------------------------------------------------------------
    # Scene construction
    # ------------------------------------------------------------------

    @staticmethod
    def _write_box_ply(path: str, pos: np.ndarray, half: np.ndarray):
        """Write an axis-aligned box mesh as a binary PLY file."""
        hx, hy, hz = half
        cx, cy, cz = pos
        v = np.array([
            [cx-hx, cy-hy, cz-hz], [cx+hx, cy-hy, cz-hz],
            [cx+hx, cy+hy, cz-hz], [cx-hx, cy+hy, cz-hz],
            [cx-hx, cy-hy, cz+hz], [cx+hx, cy-hy, cz+hz],
            [cx+hx, cy+hy, cz+hz], [cx-hx, cy+hy, cz+hz],
        ], dtype=np.float32)
        # 三角形绕向使面法线（右手定则）指向盒体**外**——Sionna/
        # Mitsuba 按 face_normals 判内外，旧绕向全部朝内（几何体内外
        # 翻转），会翻转 ITU 材质板与射线求交的朝向语义。
        f = np.array([
            [0,2,1], [0,3,2],   # bottom (-z)
            [4,5,6], [4,6,7],   # top (+z)
            [0,1,5], [0,5,4],   # front (-y)
            [2,3,7], [2,7,6],   # back (+y)
            [1,2,6], [1,6,5],   # right (+x)
            [3,0,4], [3,4,7],   # left (-x)
        ], dtype=np.int32)

        header = (
            "ply\n"
            "format binary_little_endian 1.0\n"
            f"element vertex {len(v)}\n"
            "property float x\nproperty float y\nproperty float z\n"
            f"element face {len(f)}\n"
            "property list uchar int vertex_indices\n"
            "end_header\n"
        ).encode("ascii")
        with open(path, "wb") as fh:
            fh.write(header)
            fh.write(v.tobytes())
            # Per-face: uint8 count + 3×int32 indices (packed, no upcast)
            face_rec = np.empty(len(f), dtype=[("n", "u1"),
                                               ("idx", "<i4", (3,))])
            face_rec["n"] = 3
            face_rec["idx"] = f
            fh.write(face_rec.tobytes())

    def _build_scene(self, env: Optional["GaussianSplatEnv"]):
        """Build the mesh set from the 3DGS environment (or flat ground)."""
        import tempfile
        import os

        tmpdir = tempfile.mkdtemp(prefix="airobotsim_sionna_")
        self._mesh_records = []

        if env is not None and len(env.splats) > 0:
            for i, s in enumerate(env.splats):
                # GaussianSplat.scale 本身就是 1σ 半轴（core 契约），
                # 直接用作盒子半边长——旧实现再乘 0.5 让每个遮挡体
                # 缩到真实几何的 1/4，NLOS 判定系统性偏乐观
                half = np.maximum(np.abs(s.scale), 1e-3)
                mesh = os.path.join(tmpdir, f"splat_{i:05d}.ply")
                self._write_box_ply(mesh, s.position, half)
                self._mesh_records.append(
                    (mesh, f"splat_{i:05d}".replace(".", "_"),
                     self.material_db.material_for(s)))

        # Ground plane (always present — ray tracing needs a floor)
        ground = os.path.join(tmpdir, "ground_plane.ply")
        self._write_box_ply(
            ground,
            np.array([0.0, 0.0,
                      (env.ground_level if env else 0.0) - 0.5]),
            np.array([1000.0, 1000.0, 0.5]),
        )
        self._mesh_records.append(
            (ground, "ground_plane", self.material_db.ground_material))

        scene = self._load_scene_from_records()
        return scene, tmpdir

    def _load_scene_from_records(self):
        """(Re)load the Mitsuba scene from the cached mesh records.

        Reuses the PLY files on disk, so material-parameter updates
        (calibration) only reassemble the XML — no mesh rewriting.
        """
        from sionna.rt import load_scene_from_string
        xml = assemble_scene_xml(self._mesh_records, self.material_db)
        return load_scene_from_string(xml)

    def set_material_thickness(self, material: str, thickness: float):
        """Update one material's thickness and rebuild the radio scene.

        Meshes are reused; only the Mitsuba scene is reloaded, so this is
        cheap enough to sit inside a calibration loop.
        """
        self.material_db.set_thickness(material, thickness)
        self._reload_scene()

    def _reload_scene(self):
        """Rebuild scene + solver, re-attaching all radio devices."""
        self._scene = self._load_scene_from_records()
        self._configure_scene()

    def _configure_scene(self):
        arr_tx = PlanarArray(num_rows=1, num_cols=1,
                             pattern="iso", polarization="V")
        arr_rx = PlanarArray(num_rows=1, num_cols=1,
                             pattern="iso", polarization="V")
        self._scene.tx_array = arr_tx
        self._scene.rx_array = arr_rx
        self._scene.frequency = self.carrier_hz

        self._tx = Transmitter(name="_adapter_tx",
                               position=[0.0, 0.0, 1.0])
        self._rx = Receiver(name="_adapter_rx",
                            position=[10.0, 0.0, 1.0])
        self._scene.add(self._tx)
        self._scene.add(self._rx)

        # Network device pool does not survive a scene reload.
        self._net_devices = []
        self._solver = PathSolver()

    # ------------------------------------------------------------------
    # Solver plumbing
    # ------------------------------------------------------------------

    def _solve(self):
        """Run the path solver once for *all* devices in the scene.

        Returns:
            ``(a, tau, tx_index, rx_index)`` where

            - ``a``: complex path coefficients, ndarray shaped
              ``(num_rx, rx_ant, num_tx, tx_ant, num_paths, time)``;
            - ``tau``: path delays (s), shaped ``(num_rx, num_tx,
              num_paths)`` (synthetic-array layout) or
              ``(num_rx, rx_ant, num_tx, tx_ant, num_paths)``; invalid
              paths carry negative delays and zero coefficients;
            - ``tx_index``/``rx_index``: device-name → axis-index maps.
        """
        paths = self._solver(
            self._scene,
            max_depth=self.max_depth,
            los=True,
            specular_reflection=True,
            diffuse_reflection=self.scattering,
            diffraction=self.diffraction,
            edge_diffraction=self.diffraction,
        )
        # cir() returns (real, imag) components; delays are kept absolute
        # (normalize_delays=False) so LOS can be judged against d/c.
        a, tau = paths.cir(normalize_delays=False)
        a_c = np.asarray(a[0]) + 1j * np.asarray(a[1])
        tau_np = np.asarray(tau)
        tx_index = {name: i for i, name
                    in enumerate(self._scene.transmitters.keys())}
        rx_index = {name: i for i, name
                    in enumerate(self._scene.receivers.keys())}
        return a_c, tau_np, tx_index, rx_index

    @staticmethod
    def _tau_pair(tau_np: np.ndarray, ri: int, ti: int) -> np.ndarray:
        """Extract one (rx, tx) pair's delays from either tau layout."""
        if tau_np.ndim == 3:      # synthetic array: (rx, tx, paths)
            return tau_np[ri, ti, :]
        if tau_np.ndim == 5:      # per-device arrays: (rx, ant, tx, ant, paths)
            return tau_np[ri, 0, ti, 0, :]
        raise ValueError(f"Unexpected tau shape {tau_np.shape}")

    def _pair_state(self, tx_id: str, rx_id: str,
                    tx_pose: Pose, rx_pose: Pose,
                    a_pair: np.ndarray, tau_pair: np.ndarray,
                    t: float, solver_tag: str) -> ChannelState:
        """Turn one pair's complex path coefficients into a ChannelState."""
        dist = self._distance(tx_pose, rx_pose)
        doppler = self._doppler(tx_pose, rx_pose, self.carrier_hz)

        # Invalid (padding) paths: negative delay and/or zero coefficient.
        valid = (tau_pair >= 0) & (np.abs(a_pair) > 0)
        n_paths = int(np.count_nonzero(valid))

        if n_paths == 0:
            state = ChannelState(
                tx_id=tx_id, rx_id=rx_id, timestamp=t,
                path_gain_db=float("-inf"),
                los=False, distance_m=dist, doppler_hz=doppler,
                bandwidth_hz=self.radio.bandwidth_hz,
                metadata={"n_paths": 0, "solver": solver_tag,
                          "max_depth": self.max_depth},
            )
            return state

        # Aggregate power over all propagation paths (linear → dB).
        powers = np.abs(a_pair[valid]) ** 2
        delays = tau_pair[valid]
        total_power = float(np.sum(powers))
        if total_power <= 0 or not np.isfinite(total_power):
            path_gain_db = float("-inf")
        else:
            path_gain_db = 10.0 * np.log10(total_power)

        # LOS flag: the shortest path delay ≈ d/c → direct path exists
        c = 2.99792458e8
        first_delay = float(np.min(delays))
        los = bool(first_delay * c < dist * 1.02)

        # CIR: power-delay profile, zero-padded to a fixed grid
        dt = 1e-9  # 1 ns resolution
        n = int(np.ceil(delays.max() / dt)) + 1
        cir = np.zeros(n)
        for gain, delay in zip(powers, delays):
            cir[int(round(float(delay) / dt))] += float(gain)

        state = ChannelState(
            tx_id=tx_id, rx_id=rx_id, timestamp=t,
            path_gain_db=path_gain_db,
            los=los,
            distance_m=dist,
            doppler_hz=doppler,
            delay_ms=first_delay * 1e3,
            bandwidth_hz=self.radio.bandwidth_hz,
            cir=cir,
            metadata={"n_paths": n_paths, "solver": solver_tag,
                      "max_depth": self.max_depth},
        )
        from comm.phy.link_budget import fill_link_metrics
        return fill_link_metrics(state, self.radio)

    # ------------------------------------------------------------------
    # ChannelModel interface — single link
    # ------------------------------------------------------------------

    def generate(self, tx_pose: Pose, rx_pose: Pose, t: float = 0.0,
                 env: Optional["GaussianSplatEnv"] = None,
                 tx_id: str = "tx", rx_id: str = "rx") -> ChannelState:
        # Move the radio devices (mitsuba Point3f accepts numpy lists)
        self._tx.position = np.asarray(tx_pose.position, dtype=float)
        self._rx.position = np.asarray(rx_pose.position, dtype=float)

        a_c, tau_np, tx_index, rx_index = self._solve()
        ti = tx_index["_adapter_tx"]
        ri = rx_index["_adapter_rx"]
        return self._pair_state(
            tx_id, rx_id, tx_pose, rx_pose,
            a_c[ri, 0, ti, 0, :, 0], self._tau_pair(tau_np, ri, ti),
            t, "sionna-rt")

    # ------------------------------------------------------------------
    # Batch interface — whole swarm in one solver call
    # ------------------------------------------------------------------

    def _sync_net_devices(self, n: int):
        """Ensure exactly ``n`` tx/rx device pairs exist for batch solves."""
        if len(self._net_devices) == n:
            return
        for tx, rx in self._net_devices:
            self._scene.remove(tx.name)
            self._scene.remove(rx.name)
        self._net_devices = []
        for i in range(n):
            tx = Transmitter(name=f"ntx{i}", position=[0.0, 0.0, 1.0])
            rx = Receiver(name=f"nrx{i}", position=[10.0, 0.0, 1.0])
            self._scene.add(tx)
            self._scene.add(rx)
            self._net_devices.append((tx, rx))

    def solve_network(self, poses: dict[str, Pose], t: float = 0.0,
                      pair_filter=None) -> list[ChannelState]:
        """
        Ray-trace **all ordered node pairs** with a single solver call.

        One ``PathSolver`` invocation over N transmitters × N receivers
        replaces N·(N−1) separate ``generate()`` calls — the dominant
        cost for swarm simulation, since the scene BVH is traced once.
        Measured on a 300-mesh scene: 4-20× faster from 4 to 16 nodes.

        Accuracy note: with multiple sources the solver's per-source
        random ray streams differ from a single-source run, so weak
        multi-path discovery can differ slightly.  In practice the
        median deviation from per-pair ``generate()`` is 0.000 dB and
        the worst observed ~0.6 dB in cluttered scenes.  Treat
        ``generate()`` as the exact reference and this as the fast
        approximate path.

        Args:
            poses: ``node_id -> Pose`` for every node in the swarm.
            t: simulation timestamp.
            pair_filter: optional ``set`` of ``(tx_id, rx_id)``; only
                these pairs appear in the result (the solver still traces
                the full device set — filtering saves post-processing,
                the win comes from callers skipping the call entirely for
                quasi-static scenes, cf. the network simulator's
                differential-update mode).
        Returns:
            ``ChannelState`` per requested ordered pair.
        """
        ids = list(poses.keys())
        if len(ids) < 2:
            return []

        self._sync_net_devices(len(ids))
        for i, nid in enumerate(ids):
            tx, rx = self._net_devices[i]
            pos = np.asarray(poses[nid].position, dtype=float)
            tx.position = pos
            rx.position = pos

        a_c, tau_np, tx_index, rx_index = self._solve()

        states = []
        for ti, tx_id in enumerate(ids):
            for ri, rx_id in enumerate(ids):
                if tx_id == rx_id:
                    continue
                if pair_filter is not None and (tx_id, rx_id) not in pair_filter:
                    continue
                ti_ax = tx_index[f"ntx{ti}"]
                ri_ax = rx_index[f"nrx{ri}"]
                states.append(self._pair_state(
                    tx_id, rx_id, poses[tx_id], poses[rx_id],
                    a_c[ri_ax, 0, ti_ax, 0, :, 0],
                    self._tau_pair(tau_np, ri_ax, ti_ax),
                    t, "sionna-rt-batch"))
        return states
