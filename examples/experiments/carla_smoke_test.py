"""CARLA 冒烟测试：服务端连通性 + 生成车辆 + 传感器一帧数据。

用法（先启动 CARLA 服务端）:
    conda activate carla
    python carla_smoke_test.py [--host 127.0.0.1] [--port 2000]

验证项：
  1. 客户端能连上服务端，打印双方版本
  2. 加载当前地图，生成一辆特斯拉 Model3
  3. 挂一个 RGB 相机，同步模式下收到一帧图像
  4. 销毁演员，干净退出
"""

import argparse

import carla


def main() -> int:
    parser = argparse.ArgumentParser(description="CARLA smoke test")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=2000)
    args = parser.parse_args()

    # 1. 连接
    client = carla.Client(args.host, args.port)
    client.set_timeout(20.0)
    print(f"server version : {client.get_server_version()}")
    print(f"client version : {client.get_client_version()}")

    # 2. 地图 + 生成车辆
    world = client.get_world()
    print(f"map            : {world.get_map().name}")
    bp_lib = world.get_blueprint_library()
    spawn_points = world.get_map().get_spawn_points()
    vehicle_bp = bp_lib.find("vehicle.tesla.model3")
    vehicle = world.try_spawn_actor(vehicle_bp, spawn_points[0])
    if vehicle is None:
        raise RuntimeError("failed to spawn vehicle")
    print(f"spawned        : {vehicle.type_id} (id={vehicle.id})")

    # 3. 相机收一帧
    cam_bp = bp_lib.find("sensor.camera.rgb")
    cam_bp.set_attribute("image_size_x", "320")
    cam_bp.set_attribute("image_size_y", "240")
    cam = world.spawn_actor(
        cam_bp,
        carla.Transform(carla.Location(x=1.5, z=2.5)),
        attach_to=vehicle,
    )
    frame = {}
    cam.listen(lambda image: frame.setdefault("data", image))

    settings = world.get_settings()
    original_sync = settings.synchronous_mode
    original_dt = settings.fixed_delta_seconds
    settings.synchronous_mode = True
    settings.fixed_delta_seconds = 0.05
    world.apply_settings(settings)

    for _ in range(20):
        world.tick()
        if "data" in frame:
            break
    if "data" not in frame:
        raise RuntimeError("no camera frame received")
    img = frame["data"]
    print(f"camera frame   : {img.width}x{img.height}, fov={img.fov}")

    # 4. 清理
    cam.stop()
    cam.destroy()
    vehicle.destroy()
    settings.synchronous_mode = original_sync
    settings.fixed_delta_seconds = original_dt
    world.apply_settings(settings)
    print("smoke test PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
