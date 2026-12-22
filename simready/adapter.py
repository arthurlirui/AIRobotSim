"""
SimReady asset adapter: OpenUSD -> structured property record.

NVIDIA's SimReady standard (https://github.com/NVIDIA/simready-foundation)
defines *profiles* — bundles of requirements — that an OpenUSD asset must
satisfy to be usable in a simulation workflow. A SimReady prop carries
authored physics (mass, inertia, center of mass, collision approximation,
friction, restitution), semantic labels (Wikidata classes), packaging
metadata, and per-runtime (PhysX / MuJoCo / Newton) variant payloads.

This module parses one SimReady prop into a plain :class:`SimReadyProp`
record that backend bridges (``simready.mujoco_bridge``) can consume
without knowing anything about USD. It needs only ``usd-core`` (``pxr``),
so it runs in the plain rtg132 environment — no Isaac Sim / Kit required.
"""

from __future__ import annotations

import numpy as np
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from pxr import Gf, Usd, UsdGeom, UsdPhysics


# ---------------------------------------------------------------------------
# Property record
# ---------------------------------------------------------------------------

@dataclass
class SimReadyProp:
    """Structured view of a SimReady prop (single rigid body)."""

    # -- identity / packaging -------------------------------------------
    name: str = ""
    profile: str = ""
    asset_type: str = ""
    license: str = ""
    author: str = ""
    category: str = ""
    source_file: str = ""

    # -- authored rigid body (body frame = USD object frame, Z-up, m) ---
    mass: float = 0.0
    center_of_mass: np.ndarray = field(default_factory=lambda: np.zeros(3))
    diagonal_inertia: np.ndarray = field(default_factory=lambda: np.zeros(3))
    principal_axes: np.ndarray = field(default_factory=lambda: np.array([1.0, 0.0, 0.0, 0.0]))  # wxyz
    extents: np.ndarray = field(default_factory=lambda: np.zeros(3))  # bbox size (m)

    # -- physics material ------------------------------------------------
    density: float = 0.0
    static_friction: float = 0.0
    dynamic_friction: float = 0.0
    restitution: float = 0.0

    # -- collision ---------------------------------------------------------
    collision_approximation: str = ""       # physics:approximation
    mjc_inertia: str = ""                   # mjc:inertia (e.g. "convex")

    # -- semantics ---------------------------------------------------------
    semantic_labels: dict = field(default_factory=dict)

    # -- geometry ----------------------------------------------------------
    vertices: np.ndarray = field(default_factory=lambda: np.zeros((0, 3)))
    faces: np.ndarray = field(default_factory=lambda: np.zeros((0, 3), dtype=int))

    # -- validation summary (SimReady_Metadata.validation) ---------------
    validation: dict = field(default_factory=dict)

    def passed_features(self) -> tuple[int, int]:
        """(passed, total) over the latest validation features, all runtimes."""
        feats = self.validation.get("profiles", {})
        # 逐 profile 聚合各自最新一轮验证结果（docstring 的 "all
        # runtimes"）。旧写法 max(..., key=返回 dict) 在多 profile 资产
        # 上直接 TypeError（dict 之间不可比较）。
        passed = total = 0
        for prof in feats.values():
            results = prof.get("validated_features", {})
            if not results:
                continue
            entries = results[max(results)].values()
            passed += sum(1 for e in entries if e.get("passed"))
            total += sum(1 for e in entries)
        return passed, total

    def summary(self) -> str:
        """Human-readable one-line-per-field report."""
        passed, total = self.passed_features()
        lines = [
            f"asset        : {self.name}  ({self.asset_type}, profile {self.profile})",
            f"license      : {self.license}  author {self.author}  category {self.category}",
            f"validation   : {passed}/{total} features passed (incl. MuJoCo runtime)",
            f"semantics    : {self.semantic_labels}",
            f"mass         : {self.mass:.6f} kg",
            f"center of mass (m): {np.round(self.center_of_mass, 6).tolist()}",
            f"diag inertia (kg m^2): {np.round(self.diagonal_inertia, 8).tolist()}",
            f"material     : rho={self.density:.0f}  mu_s={self.static_friction:.3f}"
            f"  mu_d={self.dynamic_friction:.3f}  e={self.restitution:.3f}",
            f"collision    : {self.collision_approximation}"
            + (f"  (mjc:inertia={self.mjc_inertia})" if self.mjc_inertia else ""),
            f"mesh         : {len(self.vertices)} verts / {len(self.faces)} tris,"
            f" bbox {np.round(self.extents, 4).tolist()} m",
        ]
        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

def _first_mesh_with_transform(stage: Usd.Stage) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Return (vertices, triangles, local_to_world) of the first Mesh prim.

    SimReady props reference their geometry through *instanceable* prims,
    so the actual ``UsdGeomMesh`` lives under a stage prototype. We read
    points/faces from the prototype and take the world transform from the
    instance prim that uses it, which keeps the body frame correct even
    when the instance carries an Xform.
    """
    instance_xf = None
    for prim in stage.Traverse():
        if prim.IsInstance() and instance_xf is None:
            instance_xf = UsdGeom.Xformable(prim).ComputeLocalToWorldTransform(
                Usd.TimeCode.Default())

    for proto in stage.GetPrototypes():
        for prim in Usd.PrimRange(proto):
            if prim.GetTypeName() != "Mesh":
                continue
            mesh = UsdGeom.Mesh(prim)
            points = np.asarray(
                [tuple(p) for p in mesh.GetPointsAttr().Get()], dtype=float)
            counts = mesh.GetFaceVertexCountsAttr().Get() or []
            indices = mesh.GetFaceVertexIndicesAttr().Get() or []
            # fan-triangulate polygons (USD meshes are usually already tris)
            tris = []
            base = 0
            for n in counts:
                for k in range(1, int(n) - 1):
                    tris.append((indices[base], indices[base + k], indices[base + k + 1]))
                base += int(n)
            tris = np.asarray(tris, dtype=int).reshape(-1, 3)
            xf = instance_xf if instance_xf is not None else Gf.Matrix4d(1)
            pts_h = np.hstack([points, np.ones((len(points), 1))])
            world = pts_h @ np.asarray(xf).T
            return world[:, :3] / world[:, 3:4], tris, np.asarray(xf)
    raise ValueError("no UsdGeomMesh found in any prototype of this asset")


def _np(value) -> np.ndarray:
    """Gf.Vec*/Quat* / tuple -> plain float ndarray (quat keeps wxyz order)."""
    if isinstance(value, (Gf.Quatf, Gf.Quatd, Gf.Quaternion)):
        if isinstance(value, Gf.Quaternion):
            return np.array([value.real] + list(value.imaginary), dtype=float)
        return np.array([value.real, value.imaginary[0],
                         value.imaginary[1], value.imaginary[2]], dtype=float)
    return np.array(list(value), dtype=float)


def _quat_to_matrix(q: np.ndarray) -> np.ndarray:
    """USD quaternion (wxyz) -> 3x3 rotation matrix."""
    w, x, y, z = q / np.linalg.norm(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def inertia_body_frame(prop: SimReadyProp) -> np.ndarray:
    """
    Full 3x3 inertia tensor in the body frame.

    USD stores the inertia as (diagonal, principalAxes): the tensor is
    diagonal in the principal-axes frame, so ``I = R diag R^T``.
    """
    R = _quat_to_matrix(prop.principal_axes)
    return R @ np.diag(prop.diagonal_inertia) @ R.T


def from_usd(usd_path: str | Path) -> SimReadyProp:
    """
    Parse a SimReady prop's USD *interface file* (e.g. ``sm_*.usd``)
    into a :class:`SimReadyProp`.

    Raises ``ValueError`` for obviously non-prop assets (missing
    SimReady metadata) so callers can filter directories.
    """
    usd_path = Path(usd_path)
    stage = Usd.Stage.Open(str(usd_path))

    # SimReady props ship runtime-specific *runnables*; the MuJoCo one
    # composes the same asset with mjc:* hints (convex hull settings,
    # collision groups). Prefer it when present — that is the stage our
    # MuJoCo bridge is meant to consume.
    scan_stage = stage
    mujoco_runnable = usd_path.parent / "runnables" / "physics" / "mujoco.usd"
    if mujoco_runnable.exists():
        scan_stage = Usd.Stage.Open(str(mujoco_runnable))

    root_data = dict(stage.GetRootLayer().customLayerData or {})
    meta = dict(root_data.get("SimReady_Metadata") or {})
    if not meta and "asset_name" not in root_data:
        raise ValueError(f"{usd_path} carries no SimReady metadata — not a SimReady asset")

    def mget(key, default=None):
        return meta.get(key, root_data.get(key, default))

    prop = SimReadyProp(
        name=str(mget("asset_name", usd_path.stem)),
        profile=str(mget("profile", "")),
        asset_type=str(mget("asset_type", "")),
        license=str(mget("asset_license", "")),
        author=str(mget("author", "")),
        category=str(mget("category", "")),
        source_file=str(mget("source_file", "")),
        extents=_np(mget("asset_extents", (0.0, 0.0, 0.0))),
        validation=dict(meta.get("validation") or {}),
    )

    # -- rigid body + collision + semantics from composed prims ----------
    # SimReady props reference geometry through *instanceable* prims, so
    # collision hints (physics:approximation, mjc:*) and per-mesh mass
    # overrides are applied inside stage prototypes. The interface file
    # carries rigid body + physics materials; the MuJoCo runnable carries
    # the runtime hints — scan the interface stage plus the runnable's
    # prims and prototypes, first hit wins.
    prims = list(stage.Traverse())
    for proto in stage.GetPrototypes():
        prims.extend(Usd.PrimRange(proto))
    if scan_stage is not stage:
        prims = prims + list(scan_stage.Traverse())
        for proto in scan_stage.GetPrototypes():
            prims.extend(Usd.PrimRange(proto))
    for prim in prims:
        schemas = prim.GetAppliedSchemas()
        if "PhysicsRigidBodyAPI" in schemas or "PhysicsMassAPI" in schemas:
            # the interface file carries mass on the rigid-body Xform (as
            # pxr:usd:physics_*); runtime runnables carry it on the mesh
            # via PhysicsMassAPI (physics:mass etc.) — accept both.
            mass_api = UsdPhysics.MassAPI(prim)
            mass = (mass_api.GetMassAttr().Get()
                    or prim.GetAttribute("pxr:usd:physics_mass").Get())
            if mass:
                prop.mass = float(mass)
            com = (mass_api.GetCenterOfMassAttr().Get()
                   or prim.GetAttribute("pxr:usd:physics_centerofmass").Get())
            if com is not None:
                prop.center_of_mass = _np(com)
            diag = (mass_api.GetDiagonalInertiaAttr().Get()
                    or prim.GetAttribute("pxr:usd:physics_inertia").Get())
            if diag is not None:
                prop.diagonal_inertia = _np(diag)
            axes = mass_api.GetPrincipalAxesAttr().Get()
            if axes is not None:
                prop.principal_axes = _np(axes)
        if "PhysicsMaterialAPI" in schemas:
            mat = UsdPhysics.MaterialAPI(prim)
            prop.density = float(mat.GetDensityAttr().Get() or 0.0)
            prop.static_friction = float(mat.GetStaticFrictionAttr().Get() or 0.0)
            prop.dynamic_friction = float(mat.GetDynamicFrictionAttr().Get() or 0.0)
            prop.restitution = float(mat.GetRestitutionAttr().Get() or 0.0)
        # collision hints live on the mesh instance (incl. MuJoCo variant)
        approx = prim.GetAttribute("physics:approximation").Get()
        if approx:
            prop.collision_approximation = str(approx)
        mjc = prim.GetAttribute("mjc:inertia").Get()
        if mjc:
            prop.mjc_inertia = str(mjc)
        # semantic labels: semantics:labels:<taxonomy>
        for attr in prim.GetAttributes():
            name = attr.GetName()
            if name.startswith("semantics:labels:"):
                labels = attr.Get()
                if labels:
                    prop.semantic_labels[name.split(":", 2)[2]] = list(labels)

    # -- geometry ----------------------------------------------------------
    prop.vertices, prop.faces, _ = _first_mesh_with_transform(stage)

    # last-resort fallback: SimReady_Metadata carries the curated mass
    if prop.mass <= 0.0 and mget("mass"):
        prop.mass = float(mget("mass"))
    if prop.mass <= 0.0:
        raise ValueError(f"{usd_path}: SimReady rigid body has no positive mass")
    return prop
