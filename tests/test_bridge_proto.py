"""AIRBridge proto 契约测试（desktop/ 桌面端，Phase D0）。

验证 desktop/proto/airsim_bridge.proto 与 server/app.py WebSocket 帧
契约的往返一致性：

  1. 协议可加载（生成代码与 protobuf runtime 匹配）；
  2. 合成帧 payload dict → proto → payload dict 逐字段一致
     （含 payloads._finite 的 NaN/Inf → None 语义）；
  3. 真实 SimSession（wheeled + procedural env）step 一次，全部
     payload 函数产物经桥编码解码后与 WS JSON 契约一致；
  4. D1 骨骼扩展字段（joint_angles / foot_positions / foot_contacts）
     往返保真；
  5. created / command / 信封往返。

Run:  python -m tests.test_bridge_proto
"""

import math
import sys
import unittest

_repo = (__file__.rsplit("\\tests", 1)[0] if "\\" in __file__
         else __file__.rsplit("/tests", 1)[0])
sys.path.insert(0, _repo)
sys.path.insert(0, _repo + "/desktop/kernel")

from airsim_bridge import mapping as mp  # noqa: E402

pb = mp.pb  # 生成的 protobuf 消息模块


class TestBridgeBasics(unittest.TestCase):
    def test_proto_loads(self):
        env = pb.BridgeMessage()
        self.assertIn("created", env.DESCRIPTOR.fields_by_name)


class TestFrameRoundTrip(unittest.TestCase):
    def setUp(self):
        self.frame = {
            "type": "frame", "t": 1.234, "step": 7,
            "robots": {
                "r0": {"position": [1.0, 2.0, 0.5], "yaw": 0.1,
                       "kind": "WheeledRobot"},
                "r1": {"position": [-1.0, 0.0, 0.3], "yaw": -3.0,
                       "kind": "Quadruped"},
            },
            "lidar": {
                "r0": {"rays": [[0.0, 5.0], [0.5, float("nan")],
                                [1.0, 3.25]],
                       "max_range": 5.0},
            },
            "comm_links": [
                {"tx": "r0", "rx": "r1", "up": True,
                 "snr_db": 12.5, "path_gain_db": -90.0,
                 "delay_ms": 0.2, "capacity_bps": 1e6,
                 "distance_m": 15.0, "los": True},
                # NLOS 断链：非有限值折叠为 None（payloads._finite 语义）
                {"tx": "r1", "rx": "r0", "up": False,
                 "snr_db": float("nan"), "path_gain_db": float("-inf"),
                 "delay_ms": None, "capacity_bps": float("nan"),
                 "distance_m": float("inf"), "los": False},
            ],
            "traffic": [
                {"id": "t0", "pos": [10.0, 20.0], "heading": 0.5,
                 "speed": 8.0},
            ],
            "algorithms": {"PotentialFieldNav(...)": {"dist": 3.5}},
            "kpi": {"latest": {"flow": 100.0}, "steps": 10},
            "actions": {"r0": [0.5, 0.1]},
        }

    def test_round_trip(self):
        msg = mp.encode_frame(self.frame)
        out = mp.decode_frame(msg)
        self.assertEqual(out["type"], "frame")
        self.assertEqual(out["t"], self.frame["t"])
        self.assertEqual(out["step"], self.frame["step"])
        self.assertEqual(sorted(out["robots"]), ["r0", "r1"])
        for rid, snap in self.frame["robots"].items():
            self.assertEqual(out["robots"][rid], snap)
        # lidar：NaN 距离按原样编码（payloads 不折叠 ray 内部值）
        self.assertEqual(out["lidar"]["r0"]["max_range"], 5.0)
        self.assertEqual(out["lidar"]["r0"]["rays"][0], [0.0, 5.0])
        self.assertEqual(out["lidar"]["r0"]["rays"][2], [1.0, 3.25])
        self.assertTrue(math.isnan(out["lidar"]["r0"]["rays"][1][1]))
        # comm links：有限值保真
        l0, l1 = out["comm_links"]
        self.assertEqual(l0["snr_db"], 12.5)
        self.assertEqual(l0["capacity_bps"], 1e6)
        # 非有限值 → absent → None（WS JSON 契约一致）
        self.assertIsNone(l1["snr_db"])
        self.assertIsNone(l1["path_gain_db"])
        self.assertIsNone(l1["delay_ms"])
        self.assertIsNone(l1["capacity_bps"])
        self.assertIsNone(l1["distance_m"])
        self.assertFalse(l1["up"])
        # traffic / metrics
        self.assertEqual(out["traffic"], self.frame["traffic"])
        self.assertAlmostEqual(
            out["algorithms"]["PotentialFieldNav(...)"]["dist"], 3.5)
        self.assertEqual(out["kpi"]["steps"], 10)
        self.assertEqual(out["actions"]["r0"], [0.5, 0.1])

    def test_envelope(self):
        env = mp.wrap(mp.encode_frame(self.frame))
        body = mp.unwrap(env)
        self.assertIsInstance(body, pb.SimFrame)
        self.assertEqual(body.step, 7)
        # 信封序列化尺寸有限（WAN 传输友好性冒烟）
        self.assertLess(len(env.SerializeToString()), 4096)


class TestSkeletalFields(unittest.TestCase):
    def test_joint_round_trip(self):
        snap = {
            "position": [0.0, 0.0, 0.4], "yaw": 0.0, "kind": "Go2",
            "base_orientation": [0.0, 0.05, 0.0],
            "joint_angles": {"lf_haa": 0.1, "lf_hfe": -0.8, "lf_kfe": 1.6},
            "foot_positions": {"lf": [0.3, 0.2, 0.0]},
            "foot_contacts": {"lf": True},
        }
        msg = mp.encode_robot_snapshot("go2", snap)
        out = mp.decode_robot_snapshot(msg)
        self.assertEqual(out["joint_angles"], snap["joint_angles"])
        self.assertEqual(out["foot_positions"], snap["foot_positions"])
        self.assertEqual(out["foot_contacts"], snap["foot_contacts"])
        self.assertEqual(out["base_orientation"], snap["base_orientation"])
        # 无扩展字段的旧式快照：解码不产生新键（向后兼容）
        plain = mp.decode_robot_snapshot(
            mp.encode_robot_snapshot("r0", {
                "position": [0, 0, 0], "yaw": 0.0, "kind": "Wheeled"}))
        self.assertEqual(sorted(plain), ["kind", "position", "yaw"])


class TestCreatedAndCommands(unittest.TestCase):
    def test_created_round_trip(self):
        desc = {
            "robots": [{"id": "r0", "kind": "WheeledRobot",
                        "position": [1.0, 2.0, 0.0]}],
            "algorithms": ["PotentialFieldNav(...)"],
            "dt": 0.1, "has_comm": True, "has_traffic": False,
            "is_twin": False,
        }
        terrain = {
            "splats": [{"position": [0, 0, 0], "scale": [1, 1, 1],
                        "opacity": 0.9}],
            "ground_level": 0.0,
        }
        city = {
            "buildings": [{"footprint": [[0, 0], [10, 0], [10, 10]],
                           "height": 20.0, "style": "modern"}],
            "roads": [{"points": [[0, 0], [100, 0]], "road_type": "primary",
                       "width": 12.0}],
            "detail": {"trees": [[5, 5]]},
        }
        msg = mp.encode_created(desc, terrain, city, twin_sync={"e1": 1.5})
        out = mp.decode_created(msg)
        self.assertEqual(out["type"], "created")
        self.assertEqual(out["robots"][0]["id"], "r0")
        self.assertEqual(out["dt"], 0.1)
        self.assertTrue(out["has_comm"])
        self.assertEqual(out["terrain"]["ground_level"], 0.0)
        self.assertEqual(len(out["city"]["buildings"]), 1)
        self.assertEqual(out["city"]["buildings"][0]["height"], 20.0)
        self.assertEqual(out["city"]["roads"][0]["width"], 12.0)
        self.assertAlmostEqual(out["twin_sync"]["e1"], 1.5)
        # 空城市会话：city 字段还原为 {}（payloads.city_payload 非城市为空）
        out2 = mp.decode_created(
            mp.encode_created(desc, terrain, {}, twin_sync={}))
        self.assertEqual(out2["city"], {})

    def test_command_round_trip(self):
        for d in ({"type": "pause"}, {"type": "reset"},
                  {"type": "step", "n": 3},
                  {"type": "create", "config": {"env": {"flat": {}}}}):
            out = mp.decode_command(mp.encode_command(d))
            self.assertEqual(out["type"], d["type"])
            if "n" in d:
                self.assertEqual(out["n"], d["n"])
            if "config" in d:
                self.assertIn("env", out["config"])


class TestRealSessionIntegration(unittest.TestCase):
    """真实 SimSession → payloads 产物 → 桥往返 → 与 WS 契约一致。"""

    @classmethod
    def setUpClass(cls):
        from server.sim_session import SimSession
        from server import payloads
        cls.payloads = payloads
        cfg = {
            "env": {"procedural": {"n_obstacles": 3, "size": 8}},
            "robots": [{"name": "r0", "type": "wheeled",
                        "position": [-3, 0, 0]}],
            "world": {"dt": 0.1, "lidar_rays": 12, "lidar_range": 4.0},
            "comm": {"mode": "statistical", "model": "free_space"},
        }
        cls.session = SimSession(cfg)
        cls.session.world.step()
        cls.session.step_index = 1

    def test_step_frame_round_trip(self):
        world = self.session.world
        frame = {
            "type": "frame",
            "t": world.t,
            "step": self.session.step_index,
            "robots": self.payloads.snapshot_payload(world),
            "lidar": {rid: self.payloads.lidar_payload(rid, world)
                      for rid in world.robots},
            "comm_links": self.payloads.comm_links_payload(world),
            "algorithms": self.payloads.algorithm_metrics_payload(world),
            "traffic": self.session.step_traffic(),
            "kpi": self.session.kpi_payload(),
            "actions": {},
        }
        out = mp.decode_frame(mp.encode_frame(frame))
        self.assertEqual(out["t"], frame["t"])
        self.assertEqual(sorted(out["robots"]),
                         sorted(frame["robots"]))
        for rid, snap in frame["robots"].items():
            self.assertEqual(out["robots"][rid], snap)
        for rid in frame["lidar"]:
            self.assertEqual(out["lidar"][rid]["max_range"],
                             frame["lidar"][rid]["max_range"])
            self.assertEqual(len(out["lidar"][rid]["rays"]),
                             len(frame["lidar"][rid]["rays"]))
        self.assertEqual(len(out["comm_links"]), len(frame["comm_links"]))

    def test_created_round_trip(self):
        s = self.session
        desc = s.describe()
        terrain = self.payloads.terrain_payload(s.env)
        city = self.payloads.city_payload(s.env)
        out = mp.decode_created(
            mp.encode_created(desc, terrain, city, s.twin_sync_payload()))
        self.assertEqual(out["type"], "created")
        self.assertEqual(out["dt"], desc["dt"])
        self.assertEqual(len(out["robots"]), len(desc["robots"]))
        self.assertEqual(out["city"], {})  # procedural env 非 CityMap
        self.assertGreaterEqual(len(out["terrain"]["splats"]), 0)


def run():
    suite = unittest.TestSuite([
        unittest.defaultTestLoader.loadTestsFromTestCase(TestBridgeBasics),
        unittest.defaultTestLoader.loadTestsFromTestCase(TestFrameRoundTrip),
        unittest.defaultTestLoader.loadTestsFromTestCase(TestSkeletalFields),
        unittest.defaultTestLoader.loadTestsFromTestCase(
            TestCreatedAndCommands),
        unittest.defaultTestLoader.loadTestsFromTestCase(
            TestRealSessionIntegration),
    ])
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    if not result.wasSuccessful():
        # 不能 raise SystemExit：run_all 只 except Exception，
        # SystemExit 会直接炸掉整个剩余测试套件
        raise AssertionError(
            f"test_bridge_proto: {len(result.failures)} failure(s), "
            f"{len(result.errors)} error(s)")
    print("test_bridge_proto: ALL PASSED")


if __name__ == "__main__":
    run()
