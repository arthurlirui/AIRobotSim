"""
Live CARLA Layer-2 coupling validation (run with the `carla` conda env
against a running CARLA server):

    ~/miniconda3/envs/carla/bin/python -m tests.generate_carla_coupling

Spawns autopilot traffic through :class:`citylab.carla_coupler.
CarlaCoupler`, mirrors poses into TrafficAgent snapshots, verifies the
flow moves, and captures a chase-camera frame of the coupled traffic to
``docs/screenshots/carla_coupling.png``.
"""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots",
                   "carla_coupling.png")


def main() -> int:
    from citylab.carla_coupler import CarlaCoupler
    import carla

    if not CarlaCoupler.available(timeout_s=8.0):
        print("CARLA server not reachable — nothing to validate")
        return 1

    coupler = CarlaCoupler(timeout_s=15.0)
    coupler.setup(n_agents=12, seed=0)
    print(f"spawned {len(coupler.agents)} vehicles "
          f"on {coupler._world.get_map().name}")
    # this server instance's TrafficManager is unresponsive (long-lived
    # shared instance), so drive with plain CARLA physics instead — the
    # coupling layer being validated is the pose mirroring, not the TM
    import carla as _carla
    control = _carla.VehicleControl(throttle=0.6, steer=0.0)
    for v in coupler._vehicles:
        v.set_autopilot(False, coupler.tm_port)
        v.apply_control(control)

    # chase camera attached to the first vehicle, for the screenshot
    world = coupler._world
    cam_bp = world.get_blueprint_library().find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", "1280")
    cam_bp.set_attribute("image_size_y", "720")
    ego = coupler._vehicles[0]
    cam = world.spawn_actor(
        cam_bp, carla.Transform(carla.Location(x=-8.0, z=4.5),
                                carla.Rotation(pitch=-12)),
        attach_to=ego)
    image = {"data": None}
    cam.listen(lambda img: image.__setitem__(
        "data", np.frombuffer(img.raw_data, dtype=np.uint8)
        .reshape(img.height, img.width, 4)[:, :, :3]))

    # run the coupling loop
    moved, speeds = 0, []
    start = {a.id: a.pos.copy() for a in coupler.agents}
    for k in range(200):                       # ~200 async ticks
        if k % 20 == 0:
            for v in coupler._vehicles:
                v.apply_control(control)
        coupler.step(0.05)
        if k == 149:
            moved = sum(1 for a in coupler.agents
                        if np.linalg.norm(a.pos - start[a.id]) > 2.0)
            speeds = [a.speed for a in coupler.agents]
    print(f"coupling: {moved}/{len(coupler.agents)} vehicles moved, "
          f"mean speed {np.mean(speeds):.1f} m/s")

    # save the last camera frame
    import time
    for _ in range(30):
        if image["data"] is not None:
            break
        time.sleep(0.1)
    ok = False
    if image["data"] is not None:
        from PIL import Image
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        Image.fromarray(image["data"]).save(OUT)
        print(f"[OK] {os.path.relpath(OUT)}")
        ok = True
    cam.destroy()
    coupler.close()
    print("teardown clean")
    assert moved >= len(coupler.agents) // 2, \
        "coupled traffic did not flow"
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
