"""
Test 14: Radio material database (splat classification, scene XML, and
thickness calibration).

The classification/XML parts are pure numpy and always run.  The
calibration control group needs Sionna RT and is skipped gracefully when
it is not installed — it ray-traces a flat-ground scene whose ground
thickness was set to a known value, then checks that the grid+refine
search recovers it (RMSE → ~0 at the true parameter).
"""

import sys
import os
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from comm.channel import SIONNA_AVAILABLE
from comm.channel.material_db import (
    MaterialDB, classify_splat, assemble_scene_xml,
    calibrate_param, calibrate_thickness,
)


def _splat(color):
    return SimpleNamespace(position=np.zeros(3),
                           scale=np.ones(3),
                           color=np.asarray(color, dtype=float))


# ---------------------------------------------------------------------------
# Splat → material classification heuristics
# ---------------------------------------------------------------------------

def test_classify_splat():
    cases = [
        (((0.10, 0.10, 0.10),), "metal"),      # dark achromatic
        (((0.80, 0.80, 0.80),), "concrete"),   # light achromatic
        (((0.45, 0.45, 0.45),), "brick"),      # mid achromatic
        (((0.60, 0.40, 0.20),), "wood"),       # warm brown gradient
        (((0.80, 0.20, 0.20),), "brick"),      # strongly red → brick
        (((0.50, 0.70, 0.90),), "glass"),      # bright bluish
        (((0.55, 0.20, 0.60),), "brick"),      # purple → fallback
    ]
    for (color,), expected in cases:
        got = classify_splat(_splat(color))
        assert got == expected, \
            f"classify({color}) = {got}, expected {expected}"
    # Colors outside [0,1] are clamped, not fatal (magenta → fallback).
    assert classify_splat(_splat((2.0, -1.0, 2.0))) == "brick"
    print("  [PASS] classify_splat: 7 heuristic cases + clamping")


def test_material_db_params_and_xml():
    db = MaterialDB(thickness_overrides={"brick": 0.45},
                    default="concrete")
    assert db.thickness("brick") == 0.45
    assert db.thickness("glass") == 0.01          # library default
    db.set_thickness("brick", 0.50)
    assert db.thickness("brick") == 0.50

    xml = db.bsdf_xml("brick")
    assert 'id="mat-brick"' in xml
    assert 'value="brick"' in xml
    assert 'value="0.5"' in xml
    try:
        db.thickness("unobtainium")
        raise AssertionError("unknown material must raise")
    except KeyError:
        pass
    # Classifier returning an unknown name falls back to the default.
    db2 = MaterialDB(classifier=lambda s: "not_a_material",
                     default="concrete")
    assert db2.material_for(_splat((1, 0, 0))) == "concrete"
    print("  [PASS] MaterialDB: overrides, XML, validation, fallback")


def test_assemble_scene_xml():
    """XML assembly is pure and sionna-free; shapes reference per-material
    bsdfs and every referenced material has a definition."""
    db = MaterialDB()
    records = [
        (r"C:\meshes\a.ply", "splat_00000", "brick"),
        (r"C:\meshes\b.ply", "splat_00001", "glass"),
        (r"C:\meshes\c.ply", "splat_00002", "brick"),
        (r"C:\meshes\g.ply", "ground_plane", db.ground_material),
    ]
    xml = assemble_scene_xml(records, db)
    assert xml.startswith('<scene version="2.1.0">')
    # One bsdf per distinct material, defined before the shapes use them.
    assert xml.count('<bsdf type="itu-radio-material"') == 3
    assert xml.index('id="mat-brick"') < xml.index('id="splat_00000"')
    assert xml.index('id="mat-glass"') < xml.index('id="splat_00001"')
    assert '<ref id="mat-brick" name="bsdf"/>' in xml
    assert '<ref id="mat-glass" name="bsdf"/>' in xml
    assert f'<ref id="mat-{db.ground_material}" name="bsdf"/>' in xml
    assert xml.endswith('</scene>')
    print("  [PASS] assemble_scene_xml: 3 materials, refs resolve, "
          "bsdfs precede shapes")


# ---------------------------------------------------------------------------
# Deterministic grid+refine search (sionna-free)
# ---------------------------------------------------------------------------

def test_calibrate_param_recovers_minimum():
    """The deterministic search must find the minimum of a known
    unimodal objective on the grid, then refine below grid resolution."""
    calls = []

    def objective(x):
        calls.append(x)
        return (x - 0.42) ** 2

    res = calibrate_param(objective, bounds=(0.1, 0.9),
                          n_grid=9, n_refine=4)
    assert abs(res["x"] - 0.42) < 0.05, f"recovered {res['x']}"
    assert res["fun"] < 1e-3
    assert res["n_evals"] == len(calls) == 9 + 4, \
        "deterministic search: fixed evaluation budget"
    assert res["fun"] == min(f for _, f in res["history"]), \
        "returned cost must be the best evaluated"
    print(f"  [PASS] calibrate_param: recovered x={res['x']:.4f} "
          f"for true 0.42 in {res['n_evals']} evals")


# ---------------------------------------------------------------------------
# Thickness calibration against ray tracing (needs Sionna)
# ---------------------------------------------------------------------------

def test_calibrate_thickness_control_group():
    """Control group: measurements generated by the model itself at
    ground thickness 0.30 m must be fit with RMSE ≈ 0 at 0.30 m."""
    if not SIONNA_AVAILABLE:
        print("  [SKIP] sionna not installed — calibration test skipped")
        return

    from comm.channel.base import Pose
    from comm.channel.sionna_rt import SionnaRTChannel

    def make(thickness):
        db = MaterialDB(thickness_overrides={"medium_dry_ground":
                                             thickness})
        return SionnaRTChannel(carrier_hz=3.5e9, material_db=db)

    # "Measured" path gains at three ranges, generated at t* = 0.30 m.
    t_star = 0.30
    ref_channel = make(t_star)
    measurements = []
    for d in (30.0, 60.0, 90.0):
        st = ref_channel.generate(
            Pose(position=np.array([0.0, 0.0, 1.0])),
            Pose(position=np.array([d, 0.0, 1.0])))
        measurements.append((np.array([0.0, 0.0, 1.0]),
                             np.array([d, 0.0, 1.0]),
                             st.path_gain_db))

    res = calibrate_thickness(make, "medium_dry_ground", measurements,
                              bounds=(0.10, 0.90), n_grid=9, n_refine=4)
    assert res["fun"] < 0.5, \
        f"self-consistent measurements must fit to ~0 dB RMSE, " \
        f"got {res['fun']:.3f} dB at x={res['x']:.3f}"
    assert abs(res["x"] - t_star) < 0.15, \
        f"calibrated thickness {res['x']:.3f} vs true {t_star}"
    print(f"  [PASS] calibration control group: recovered ground "
          f"thickness {res['x']:.3f} m (true {t_star}), "
          f"RMSE {res['fun']:.4f} dB in {res['n_evals']} evals")


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

def run():
    # Pose needed by the calibration helper is imported lazily there;
    # this import also exercises the public export surface.
    from comm import Pose  # noqa: F401

    print("Test: Radio Material DB (classification / XML / calibration)")
    test_classify_splat()
    test_material_db_params_and_xml()
    test_assemble_scene_xml()
    test_calibrate_param_recovers_minimum()
    test_calibrate_thickness_control_group()
    print()


if __name__ == "__main__":
    run()
