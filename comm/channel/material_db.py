"""
Radio material database for the Sionna RT scene builder.

A 3DGS reconstruction carries no radio-material ground truth — a splat is
just a position, a scale and a color.  This module maps those attributes to
ITU-R P.2040 material classes (the set understood by Sionna's
``itu-radio-material`` BSDF) through simple, documented color heuristics,
keeps per-material parameter overrides (e.g. wall thickness), and assembles
the Mitsuba XML ``<bsdf>``/``<shape>`` elements used by
:mod:`comm.channel.sionna_rt`.

Heuristic mapping is only a *prior*: real deployments should calibrate the
handful of parameters that matter (usually one thickness per dominant
material) against reference measurements.  :func:`calibrate_thickness`
provides a deterministic grid+refine search that rebuilds the ray-traced
scene per candidate and minimises the path-gain RMSE — a lightweight,
sampling-based stand-in for full differentiable calibration.

No sionna dependency: everything here is pure Python/numpy so that the
mapping and XML assembly stay unit-testable on installs without sionna.
"""

from __future__ import annotations

import math
from typing import Callable, Optional, Sequence

import numpy as np


# ---------------------------------------------------------------------------
# ITU material library (ITU-R P.2040, as implemented by Sionna RT)
# ---------------------------------------------------------------------------

#: Platform default thickness (m) per valid Sionna ITU material type.
#: Thickness is the single most impactful free parameter of the two-way
#: slab reflection model, which is why the calibration helper targets it.
DEFAULT_LIBRARY: dict[str, float] = {
    "brick":             0.30,
    "concrete":          0.30,
    "plasterboard":      0.10,
    "wood":              0.20,
    "glass":             0.01,
    "metal":             0.01,   # near-PEC; thickness barely matters
    "ceiling_board":     0.05,
    "floorboard":        0.05,
    "very_dry_ground":   0.50,
    "medium_dry_ground": 0.50,
    "wet_ground":        0.50,
}

#: Material used for the always-present ground plane.
GROUND_DEFAULT = "medium_dry_ground"


# ---------------------------------------------------------------------------
# Splat → material classification
# ---------------------------------------------------------------------------

def classify_splat(splat) -> str:
    """
    Heuristic splat → ITU material class from the splat's RGB color.

    The 3DGS optimization pipeline does not constrain colors to carry any
    radio meaning, so this is deliberately a coarse, documented prior that
    users are expected to override via a custom classifier when they know
    better:

    - achromatic (saturation < 0.12):
      dark  (luminance < 0.30) → ``metal``   (dark structural steel/objects)
      light (luminance > 0.62) → ``concrete``(bright walls, floors)
      otherwise                → ``brick``
    - warm gradient (r ≥ g ≥ b, r − b ≥ 0.15):
      strongly red (r − g ≥ 0.30) → ``brick``  (red brick)
      otherwise                   → ``wood``
    - blue-dominant and bright (b − r ≥ 0.15, b ≥ 0.35) → ``glass``
    - fallback                     → ``brick``

    Args:
        splat: an object with a ``color`` attribute (RGB, roughly [0, 1]);
            the 3DGS :class:`Splat` dataclass satisfies this.
    Returns:
        A material name present in :data:`DEFAULT_LIBRARY`.
    """
    c = np.clip(
        np.asarray(getattr(splat, "color", (0.5, 0.5, 0.5)),
                   dtype=float).ravel()[:3], 0.0, 1.0)
    r, g, b = (float(x) for x in c)
    lum = float(c.mean())
    sat = float(c.max() - c.min())

    if sat < 0.12:
        if lum < 0.30:
            return "metal"
        if lum > 0.62:
            return "concrete"
        return "brick"
    if r >= g >= b and (r - b) >= 0.15:
        return "brick" if (r - g) >= 0.30 else "wood"
    if (b - r) >= 0.15 and b >= 0.35 and lum > 0.30:
        return "glass"
    return "brick"


# ---------------------------------------------------------------------------
# MaterialDB
# ---------------------------------------------------------------------------

class MaterialDB:
    """
    Name → parameter registry + per-splat assignment for one scene.

    Args:
        thickness_overrides: ``{material: thickness_m}`` merged over
            :data:`DEFAULT_LIBRARY`.
        classifier: ``callable(splat) -> material name`` replacing
            :func:`classify_splat`.
        default: material for splats the classifier cannot resolve.
        ground_material: material of the ground plane.
    """

    def __init__(self,
                 thickness_overrides: Optional[dict[str, float]] = None,
                 classifier: Optional[Callable[[object], str]] = None,
                 default: str = "brick",
                 ground_material: str = GROUND_DEFAULT):
        self._thickness: dict[str, float] = dict(DEFAULT_LIBRARY)
        if thickness_overrides:
            self._thickness.update(thickness_overrides)
        self.classifier = classifier or classify_splat
        self.default = default if default in DEFAULT_LIBRARY else "brick"
        self.ground_material = (ground_material if ground_material
                                in DEFAULT_LIBRARY else GROUND_DEFAULT)

    # -- parameters ------------------------------------------------------

    def thickness(self, material: str) -> float:
        """Wall/slab thickness (m) configured for ``material``."""
        try:
            return self._thickness[material]
        except KeyError:
            raise KeyError(
                f"Unknown ITU material '{material}'. "
                f"Known: {sorted(DEFAULT_LIBRARY)}") from None

    def set_thickness(self, material: str, value: float) -> None:
        """Override one material's thickness (used by calibration)."""
        self.thickness(material)  # validate name
        self._thickness[material] = float(value)

    # -- assignment --------------------------------------------------------

    def material_for(self, splat) -> str:
        """Material name for one splat (classifier output, validated)."""
        name = self.classifier(splat)
        return name if name in DEFAULT_LIBRARY else self.default

    # -- Mitsuba XML -------------------------------------------------------

    def bsdf_xml(self, material: str) -> str:
        """``<bsdf>`` element (Sionna ITU radio material) for ``material``."""
        return (
            f'<bsdf type="itu-radio-material" id="mat-{material}">'
            f'<string name="type" value="{material}"/>'
            f'<float name="thickness" value="{self.thickness(material):.6g}"/>'
            f'</bsdf>'
        )


# ---------------------------------------------------------------------------
# Scene XML assembly (pure function — unit-testable without sionna)
# ---------------------------------------------------------------------------

def assemble_scene_xml(mesh_records: Sequence[tuple[str, str, str]],
                       db: MaterialDB) -> str:
    """
    Assemble a Mitsuba 2.1.0 scene XML from mesh records.

    Args:
        mesh_records: sequence of ``(absolute_ply_path, mesh_id,
            material_name)`` — one record per collision mesh (splat box or
            ground plane).  Paths must be absolute: Mitsuba resolves
            relative filenames against the process CWD, not the XML.
        db: the :class:`MaterialDB` providing per-material ``<bsdf>``.
    Returns:
        The scene XML string, ready for ``load_scene_from_string``.
    """
    materials = sorted({mat for _, _, mat in mesh_records})
    bsdfs = "".join(db.bsdf_xml(m) for m in materials)

    shapes = []
    for mesh_path, mesh_id, material in mesh_records:
        shapes.append(
            f'<shape type="ply" id="{mesh_id}">'
            f'<string name="filename" value="{mesh_path}"/>'
            f'<boolean name="face_normals" value="true"/>'
            f'<ref id="mat-{material}" name="bsdf"/>'
            f'</shape>'
        )
    return ('<scene version="2.1.0">' + bsdfs + "".join(shapes)
            + '</scene>')


# ---------------------------------------------------------------------------
# Calibration — deterministic grid + refinement search
# ---------------------------------------------------------------------------

def calibrate_param(objective: Callable[[float], float],
                    bounds: tuple[float, float],
                    n_grid: int = 9,
                    n_refine: int = 4) -> dict:
    """
    Deterministic bounded 1-D parameter search: uniform grid + golden
    refinement around the best grid point.

    Deterministic (no RNG, fixed evaluation set) so that tests can assert
    exact control groups, unlike stochastic optimisers.

    Args:
        objective: ``f(x) -> cost`` (lower is better; typically path-gain
            RMSE in dB).
        bounds: ``(lo, hi)`` search interval.
        n_grid: number of uniform grid points evaluated first.
        n_refine: number of bisection refinement steps around the best
            grid point (each halves the bracket).
    Returns:
        ``{"x": best_value, "fun": best_cost,
            "history": [(x, cost), ...], "n_evals": int}``
    """
    lo, hi = float(bounds[0]), float(bounds[1])
    if not (hi > lo):
        raise ValueError(f"Invalid bounds {bounds}")
    if n_grid < 3 or n_refine < 0:
        raise ValueError("Need n_grid >= 3 and n_refine >= 0")

    history: list[tuple[float, float]] = []

    def evaluate(x: float) -> float:
        fx = float(objective(x))
        history.append((x, fx))
        return fx

    # Stage 1 — uniform grid.
    grid = np.linspace(lo, hi, n_grid)
    costs = [evaluate(x) for x in grid]
    best_i = int(np.argmin(costs))

    # Stage 2 — bisect the bracket around the best grid point.
    left = grid[max(best_i - 1, 0)]
    right = grid[min(best_i + 1, n_grid - 1)]
    best_x, best_f = float(grid[best_i]), costs[best_i]
    for _ in range(n_refine):
        mid = 0.5 * (left + right)
        f_mid = evaluate(mid)
        if f_mid < best_f:
            best_x, best_f = mid, f_mid
        # Keep the half that contains the best point seen so far.
        if best_x <= mid:
            right = mid
        else:
            left = mid

    return {"x": best_x, "fun": best_f,
            "history": history, "n_evals": len(history)}


def calibrate_thickness(channel_factory: Callable[[float], object],
                        material: str,
                        measurements: Sequence[tuple],
                        bounds: tuple[float, float] = (0.05, 1.0),
                        n_grid: int = 9,
                        n_refine: int = 4) -> dict:
    """
    Fit one material's thickness against reference path-gain measurements.

    Builds a fresh ray-traced scene per candidate thickness (via
    ``channel_factory``), ray-traces every measurement pair and minimises
    the RMSE between ray-traced and measured path gain.  This is the
    sampling-based counterpart of gradient-based calibration via
    differentiable ray tracing (NVIDIA, "Learning Radio Environments"),
    adequate for the 1-2 free parameters that dominate a scene.

    Args:
        channel_factory: ``f(thickness_m) -> channel`` — must return an
            object exposing ``generate(tx_pose, rx_pose) -> ChannelState``
            with the candidate ``material`` thickness applied (e.g. a
            closure over ``SionnaRTChannel`` +
            :meth:`MaterialDB.set_thickness`).
        material: material whose thickness is fitted (documentation /
            caller bookkeeping; the factory decides how to apply it).
        measurements: sequence of ``(tx_position, rx_position,
            gain_db)`` reference samples.
        bounds, n_grid, n_refine: passed to :func:`calibrate_param`.
    Returns:
        See :func:`calibrate_param`; ``"fun"]`` is the best RMSE (dB).
    """
    from comm.channel.base import Pose

    refs = [(np.asarray(tp, dtype=float), np.asarray(rp, dtype=float),
             float(gdb)) for tp, rp, gdb in measurements]

    def objective(thickness: float) -> float:
        channel = channel_factory(thickness)
        sq = 0.0
        for tp, rp, ref_db in refs:
            state = channel.generate(Pose(position=tp),
                                     Pose(position=rp))
            got = state.path_gain_db \
                if math.isfinite(state.path_gain_db) else -300.0
            sq += (got - ref_db) ** 2
        return math.sqrt(sq / len(refs))

    return calibrate_param(objective, bounds, n_grid, n_refine)
