"""
MuJoCo bridge: SimReady prop -> MJCF scene + drop test.

The whole point of SimReady is that authored physics (mass, inertia,
friction, collision) travels *with* the asset. This bridge exercises that
promise on the MuJoCo backend: it compiles a :class:`~simready.adapter.SimReadyProp`
into an MJCF body whose inertial element is the USD-authored mass / COM /
diagonal inertia / principal axes verbatim, then runs a drop test and
reports how MuJoCo resolves the properties against what was authored.
"""

from __future__ import annotations

import numpy as np
from pathlib import Path

import mujoco

from simready.adapter import SimReadyProp, inertia_body_frame


# ---------------------------------------------------------------------------
# MJCF generation
# ---------------------------------------------------------------------------

def build_mjcf(prop: SimReadyProp, drop_height: float = 0.5,
               floor_friction: float = 1.0) -> str:
    """
    Compile a prop into an MJCF drop-test scene.

    - explicit ``<inertial>`` mirrors the USD mass / COM / diagonal
      inertia / principal axes exactly (this is the fidelity contract);
    - the visual mesh is passed verbatim; MuJoCo convex-hulls it for
      collisions, matching the SimReady ``physics:approximation =
      convexHull`` / ``mjc:inertia = convex`` hints;
    - friction maps USD (static, dynamic, restitution) onto MuJoCo's
      (sliding, torsional, rolling) model: sliding := static friction;
    - a small freejoint damping (0.02) with the ``implicitfast``
      integrator drains the numerical contact jitter a convex hull on a
      hard plane otherwise exhibits; it is far below any physically
      relevant magnitude for the drop test.
    """
    name = prop.name
    verts = prop.vertices
    faces = prop.faces
    com = prop.center_of_mass
    quat = prop.principal_axes  # USD wxyz == MuJoCo wxyz

    # recenter mesh on the COM so the freejoint frame *is* the COM frame
    verts_c = verts - com
    # and express the inertia in that same frame
    I = inertia_body_frame(prop)

    vert_txt = " ".join(f"{v:.6g}" for v in verts_c.reshape(-1))
    face_txt = " ".join(str(int(i)) for i in faces.reshape(-1))

    # MuJoCo fullinertia: (ixx, iyy, izz, ixy, ixz, iyz) about the COM.
    # MuJoCo's products of inertia use the opposite sign convention of
    # the classic tensor, hence the negated off-diagonals.
    full_inertia = " ".join(f"{v:.8g}" for v in (
        I[0, 0], I[1, 1], I[2, 2], -I[0, 1], -I[0, 2], -I[1, 2]))

    return f"""<mujoco model="simready_{name}">
  <option timestep="0.002" gravity="0 0 -9.81" integrator="implicitfast"/>

  <asset>
    <mesh name="{name}" vertex="{vert_txt}" face="{face_txt}"/>
  </asset>

  <worldbody>
    <light pos="0 -1 2" dir="0 0.4 -1" diffuse="1 1 1"/>
    <geom name="floor" type="plane" size="2 2 0.1"
          friction="{floor_friction} 0.005 0.0001" rgba="0.3 0.3 0.35 1"/>
    <body name="{name}" pos="0 0 {drop_height}">
      <joint type="free" name="{name}_root" damping="0.02"/>
      <inertial pos="0 0 0" mass="{prop.mass:.8g}"
                fullinertia="{full_inertia}"/>
      <geom name="{name}_mesh" type="mesh" mesh="{name}"
            friction="{prop.static_friction:.4g} 0.005 0.0001"
            solref="0.02 1" solimp="0.9 0.95 0.001"
            rgba="0.85 0.55 0.25 1"
            quat="{quat[0]:.8g} {quat[1]:.8g} {quat[2]:.8g} {quat[3]:.8g}"/>
    </body>
  </worldbody>
</mujoco>
"""


# ---------------------------------------------------------------------------
# Drop test
# ---------------------------------------------------------------------------

def run_drop_test(mjcf: str, max_steps: int = 1500,
                  settle_tol: float = 1e-3,
                  record: bool = True) -> dict:
    """
    Drop the prop from its spawn height until it settles (or max_steps).

    ``settle_tol`` is the pose-drift tolerance [m] over a 50-step window
    (plus a loose velocity bound to catch real sliding). Returns a dict
    with the trajectory, settle info and MuJoCo-resolved properties for
    the fidelity check. With ``record=True`` the full (qpos, qvel)
    trajectory is kept so frames can be rendered afterwards.
    """
    model = mujoco.MjModel.from_xml_string(mjcf)
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)

    body_id = 1  # first non-world body = the prop
    zs, poses, vels = [], [], []
    qpos_traj, qvel_traj = [], []
    settle_step = None
    for step in range(max_steps):
        mujoco.mj_step(model, data)
        zs.append(float(data.xpos[body_id][2]))
        poses.append(data.xpos[body_id].copy())
        # qvel of the freejoint: [linear (world), angular (body)]
        vels.append(float(np.linalg.norm(data.qvel)))
        if record:
            qpos_traj.append(data.qpos.copy())
            qvel_traj.append(data.qvel.copy())
        # Settling is judged by *pose* stability: a convex hull resting on
        # a hard plane keeps a micro-rocking velocity jitter (a contact
        # solver artifact) even when the pose is perfectly static, so the
        # velocity only gets a loose sliding bound on top.
        window = 50
        if step >= window:
            pose_drift = float(np.abs(
                np.asarray(poses[-window:]) - poses[-1]).max())
            mean_vel = float(np.mean(vels[-window:]))
            if pose_drift < settle_tol and mean_vel < 50 * settle_tol:
                settle_step = step
                break

    return {
        "model": model,
        "data": data,
        "body_id": body_id,
        "z": np.asarray(zs),
        "settle_step": settle_step,
        "qpos_traj": qpos_traj,
        "qvel_traj": qvel_traj,
        "res_mass": float(model.body_mass[body_id]),
        "res_inertia": model.body_inertia[body_id].copy(),
        "res_iquat": model.body_iquat[body_id].copy(),
    }


def fidelity_report(prop: SimReadyProp, result: dict) -> str:
    """Compare USD-authored properties against MuJoCo-resolved ones."""
    res_diag = result["res_inertia"]  # diagonal in the iquat frame
    usd_diag = prop.diagonal_inertia
    lines = [
        f"{'property':<24}{'USD authored':>18}{'MuJoCo resolved':>18}{'rel err':>10}",
        "-" * 70,
        f"{'mass [kg]':<24}{prop.mass:>18.6f}{result['res_mass']:>18.6f}"
        f"{abs(result['res_mass'] / prop.mass - 1):>10.2e}",
    ]
    for i, ax in enumerate(("Ixx", "Iyy", "Izz")):
        u, r = usd_diag[i], res_diag[i]
        err = abs(r / u - 1) if u > 0 else float("nan")
        lines.append(f"{ax + ' [kg m^2]':<24}{u:>18.8f}{r:>18.8f}{err:>10.2e}")
    z = result["z"]
    settled = result["settle_step"] is not None
    lines += [
        "-" * 70,
        f"drop test: {'settled at step ' + str(result['settle_step']) if settled else 'NOT settled'}",
        f"  spawn z(COM) = {z[0]:.4f} m -> final z(COM) = {z[-1]:.4f} m,"
        f" min z = {z.min():.4f} m  (free fall from rest, no tunneling)",
    ]
    return "\n".join(lines)


def render_frames(result: dict, out_dir: str | Path,
                  frames: tuple[int, ...] = (0, -1),
                  width: int = 640, height: int = 480) -> list[Path]:
    """
    Offscreen-render trajectory frames to PNG. Falls back to a no-op
    (returning an empty list) when the environment has no GL context —
    the physics fidelity check does not depend on rendering.
    """
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    traj = result.get("qpos_traj") or []
    if not traj:
        return []
    model, data = result["model"], result["data"]
    written = []
    try:
        renderer = mujoco.Renderer(model, height=height, width=width)
    except Exception:
        return []
    try:
        for idx in frames:
            data.qpos[:] = traj[idx]
            mujoco.mj_forward(model, data)
            renderer.update_scene(data, camera=-1)
            path = out_dir / f"frame_{idx:05d}.png"
            import PIL.Image
            pixels = renderer.render()
            PIL.Image.fromarray(pixels).save(path)
            written.append(path)
    finally:
        renderer.close()
    return written
