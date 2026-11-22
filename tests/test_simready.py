"""
Test 15: SimReady module — NVIDIA SimReady OpenUSD assets on MuJoCo.

Verifies the full pipeline against the vendored SimReady sample asset
(alcohol_a01 prop, CC-BY 4.0, NVIDIA):

  - adapter parses the USD interface file + MuJoCo runnable: identity
    metadata, semantic labels, rigid body, physics material, collision
    hints, mesh
  - non-SimReady USD files are rejected with ValueError
  - MuJoCo bridge compiles an MJCF that resolves the *authored* mass and
    inertia verbatim (the SimReady fidelity contract)
  - drop test: the prop falls from rest, lands without tunneling, and
    settles at the analytically expected upright COM height
"""

import sys
import os
import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

pxr = pytest.importorskip("pxr", reason="usd-core not installed")
mujoco = pytest.importorskip("mujoco", reason="mujoco not installed")

from simready.adapter import from_usd, inertia_body_frame
from simready.mujoco_bridge import build_mjcf, run_drop_test, fidelity_report

ASSET = os.path.join(
    os.path.dirname(__file__), "..", "assets", "external", "simready",
    "alcohol_a01_simready_usd", "sm_alcohol_a01_01.usd")


@pytest.fixture(scope="module")
def prop():
    return from_usd(ASSET)


@pytest.fixture(scope="module")
def drop(prop):
    return run_drop_test(build_mjcf(prop), max_steps=1200)


# ---------------------------------------------------------------------------
# adapter
# ---------------------------------------------------------------------------

def test_metadata_and_semantics(prop):
    assert prop.name == "alcohol_a01"
    assert prop.profile == "Prop-Robotics-Neutral"
    assert prop.asset_type == "prop"
    assert prop.license == "CC-BY 4.0"
    assert prop.semantic_labels.get("wikidata_class") == ["bottle"]
    passed, total = prop.passed_features()
    assert total > 0 and passed > 0
    assert "MuJoCo" in str(prop.validation)


def test_rigid_body_properties(prop):
    # values authored upstream in the SimReady asset
    assert prop.mass == pytest.approx(0.2788325, rel=1e-4)
    assert np.linalg.norm(prop.center_of_mass) < 0.01  # near geometric origin
    assert np.all(prop.diagonal_inertia > 0)
    # inertia tensor reconstructed from (diag, principalAxes) is symmetric
    I = inertia_body_frame(prop)
    assert np.allclose(I, I.T, atol=1e-12)
    assert np.all(np.linalg.eigvalsh(I) > 0)


def test_material_and_collision(prop):
    assert prop.density == pytest.approx(2500.0)
    assert prop.static_friction == pytest.approx(0.4, abs=1e-3)
    assert prop.restitution == pytest.approx(0.05, abs=1e-3)
    assert prop.collision_approximation == "convexHull"
    assert prop.mjc_inertia == "convex"


def test_mesh(prop):
    assert len(prop.vertices) > 1000
    assert len(prop.faces) > 1000
    # bbox from the mesh matches the packaged asset extents metadata
    size = prop.vertices.max(axis=0) - prop.vertices.min(axis=0)
    assert np.allclose(size, prop.extents, atol=1e-3)


def test_rejects_non_simready_usd(tmp_path):
    # a plain USD stage without SimReady metadata must be rejected
    from pxr import Usd, UsdGeom
    path = tmp_path / "plain.usda"
    stage = Usd.Stage.CreateNew(str(path))
    UsdGeom.Xform.Define(stage, "/Root")
    stage.Save()
    with pytest.raises(ValueError):
        from_usd(path)


# ---------------------------------------------------------------------------
# MuJoCo bridge
# ---------------------------------------------------------------------------

def test_authored_physics_preserved(prop, drop):
    # the whole point of SimReady: authored physics survives the backend hop
    assert drop["res_mass"] == pytest.approx(prop.mass, rel=1e-6)
    assert drop["res_inertia"] == pytest.approx(prop.diagonal_inertia, rel=1e-4)


def test_drop_test_settles(prop, drop):
    assert drop["settle_step"] is not None
    z = drop["z"]
    # free fall from rest: no energy gain, no tunneling through the floor
    assert z.max() <= z[0] + 1e-9
    assert z.min() > 0.0
    # upright rest: COM at half the bottle height + authored COM offset
    expected = prop.extents[2] / 2 + prop.center_of_mass[2]
    assert z[-1] == pytest.approx(expected, abs=5e-3)


def test_fidelity_report_renders(prop, drop):
    report = fidelity_report(prop, drop)
    assert "USD authored" in report and "MuJoCo resolved" in report


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))
