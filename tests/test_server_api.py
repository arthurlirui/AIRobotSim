"""Smoke tests for the server API layer (REST + WebSocket).

Run:  python -m tests.test_server_api
"""

import json
import sys
import unittest

from fastapi.testclient import TestClient

from server.app import app


class TestServerAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_catalog(self):
        r = self.client.get("/api/catalog")
        self.assertEqual(r.status_code, 200)
        cat = r.json()
        for key in ("robots", "terrains", "algorithms", "comm_channels"):
            self.assertIn(key, cat)
        self.assertIn("wheeled", cat["robots"]["mobile"])
        self.assertIn("flat", cat["terrains"])
        # all four algorithm families registered
        for kind in ("slam", "navigation", "detection", "swarm"):
            self.assertTrue(len(cat["algorithms"][kind]) > 0,
                            f"no {kind} algorithms registered")

    def test_scenario_run(self):
        cfg = {
            "env": {"procedural": {"n_obstacles": 4, "size": 10}},
            "robots": [{"name": "r0", "type": "wheeled",
                        "position": [-4, 0, 0]}],
            "algorithms": [
                {"kind": "navigation", "name": "potential_field",
                 "config": {"robot_id": "r0", "goal": [4, 0, 0]}},
            ],
            "steps": 20,
        }
        r = self.client.post("/api/scenarios/run", json={
            "name": "smoke", "config": cfg})
        self.assertEqual(r.status_code, 200)
        res = r.json()
        self.assertEqual(res["steps"], 20)
        self.assertTrue(len(res["history"]) > 0)
        self.assertIn("wall_time_sec", res)

    def test_comm_experiments(self):
        r = self.client.get("/api/comm/scenarios")
        self.assertEqual(r.status_code, 200)
        names = [s["name"] for s in r.json()["scenarios"]]
        self.assertIn("swarm_relay", names)
        r2 = self.client.post("/api/comm/simulate",
                              json={"experiment": "swarm_relay"})
        self.assertEqual(r2.status_code, 200)
        self.assertNotIn("error", r2.json())

    def test_design_presets_and_simulate(self):
        r = self.client.get("/api/design/presets")
        self.assertEqual(r.status_code, 200)
        presets = [p["name"] for p in r.json()["presets"]]
        self.assertIn("quadruped", presets)
        r2 = self.client.post("/api/design/simulate",
                              json={"preset": "quadruped", "steps": 10,
                                    "dt": 0.05})
        self.assertEqual(r2.status_code, 200)
        frames = r2.json()["frames"]
        self.assertEqual(len(frames), 10)
        self.assertIn("links", frames[0])

    def test_ws_sim_stream(self):
        cfg = {
            "env": {"procedural": {"n_obstacles": 3, "size": 8}},
            "robots": [
                {"name": "r0", "type": "wheeled", "position": [-3, 0, 0]},
                {"name": "r1", "type": "wheeled", "position": [-3, 1, 0]},
            ],
            "algorithms": [
                {"kind": "navigation", "name": "potential_field",
                 "config": {"robot_id": "r0", "goal": [3, 0, 0]}},
            ],
            "comm": {"channel": "free_space"},
            "world": {"seed": 1},
        }
        with self.client.websocket_connect("/ws/sim") as ws:
            ws.send_text(json.dumps({"type": "create", "config": cfg}))
            created = json.loads(ws.receive_text())
            self.assertEqual(created["type"], "created")
            self.assertEqual(len(created["robots"]), 2)
            self.assertTrue(created["has_comm"])
            self.assertTrue(len(created["terrain"]["splats"]) > 0)

            ws.send_text(json.dumps({"type": "step", "n": 3}))
            positions = []
            for _ in range(3):
                frame = json.loads(ws.receive_text())
                self.assertEqual(frame["type"], "frame")
                self.assertIn("r0", frame["robots"])
                positions.append(frame["robots"]["r0"]["position"])
            # robot should be moving toward the goal
            self.assertGreater(positions[-1][0], positions[0][0])
            # comm links present since comm configured
            self.assertTrue(len(frame["comm_links"]) > 0)

    def test_ws_city_session(self):
        """City mode: city geometry in `created`, traffic flow in frames."""
        cfg = {
            "env": {"city": {"source": "mini"}},
            "robots": [
                {"name": "r0", "type": "wheeled", "position": [-4, 0, 0]},
            ],
            "algorithms": [
                {"kind": "navigation", "name": "potential_field",
                 "config": {"robot_id": "r0", "goal": [4, 0, 0]}},
            ],
            "traffic": {"n": 12, "desired_speed": 8.0, "seed": 0},
            "world": {"seed": 0, "lidar_range": 10.0},
        }
        with self.client.websocket_connect("/ws/sim") as ws:
            ws.send_text(json.dumps({"type": "create", "config": cfg}))
            created = json.loads(ws.receive_text())
            self.assertEqual(created["type"], "created")
            # city payload: buildings + roads from the mini city
            city = created["city"]
            self.assertEqual(len(city["buildings"]), 16)
            self.assertTrue(len(city["roads"]) > 0)
            for b in city["buildings"]:
                self.assertGreater(len(b["footprint"]), 2)
                self.assertGreater(b["height"], 0.0)
            self.assertTrue(created["has_traffic"])

            ws.send_text(json.dumps({"type": "step", "n": 5}))
            frames = [json.loads(ws.receive_text()) for _ in range(5)]
            for f in frames:
                self.assertEqual(f["type"], "frame")
                # traffic field present with the requested agents
                self.assertEqual(len(f["traffic"]), 12)
                for car in f["traffic"]:
                    self.assertIn("pos", car)
                    self.assertIn("heading", car)
            # the flow must actually move over 0.5 s
            moved = any(
                frames[-1]["traffic"][i]["pos"] != frames[0]["traffic"][i]["pos"]
                for i in range(12))
            self.assertTrue(moved, "traffic agents did not move")
            # robot still simulates on the city ground
            self.assertIn("r0", frames[-1]["robots"])
            # plain (non-city) sessions must keep working: empty city dict
            ws.send_text(json.dumps({"type": "create", "config": {
                "env": {"procedural": {"n_obstacles": 2, "size": 6}},
                "robots": [{"name": "r0", "type": "wheeled",
                            "position": [-2, 0, 0]}],
            }}))
            created2 = json.loads(ws.receive_text())
            self.assertEqual(created2["type"], "created")
            self.assertEqual(created2["city"], {})
            self.assertFalse(created2["has_traffic"])
            self.assertFalse(created2["is_twin"])

    def test_ws_twin_session(self):
        """Twin mode: KPI frame field + TwinSync deviation on create."""
        cfg = {
            "env": {"city": {"source": "mini"}},
            "robots": [{"name": "ego", "type": "vehicle",
                        "position": [-200, 0, 0]}],
            "algorithms": [
                {"kind": "driving", "name": "astar_frenet",
                 "config": {"robot_id": "ego", "origin": [-200, 0, 0],
                            "destination": [200, 150, 0],
                            "cruise_speed": 9.0}}],
            "traffic": {"n": 10, "seed": 0},
            "twin": {"edges": {"1003-1004": {"speed": 4.0,
                                              "free_flow": 8.0}}},
            "world": {"seed": 0},
        }
        with self.client.websocket_connect("/ws/sim") as ws:
            ws.send_text(json.dumps({"type": "create", "config": cfg}))
            created = json.loads(ws.receive_text())
            self.assertEqual(created["type"], "created")
            self.assertTrue(created["is_twin"])
            self.assertTrue(created["has_traffic"])
            # TwinSync seeded from the config's real-world edge observation
            self.assertIn("1003-1004", created["twin_sync"]["edges"])

            ws.send_text(json.dumps({"type": "step", "n": 5}))
            for _ in range(5):
                frame = json.loads(ws.receive_text())
                self.assertEqual(frame["type"], "frame")
                kpi = frame["kpi"]
                self.assertIn("latest", kpi)
                self.assertEqual(kpi["latest"]["traffic"]["n_vehicles"], 10)
                self.assertIn("energy", kpi["latest"])
                self.assertGreater(kpi["steps"], 0)
            # the twin KPI tracks the ego mission
            last = kpi["latest"]
            self.assertGreater(last["mission"]["mean_progress"], 0.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)


def run():
    """Entry point for tests.run_all.

    不能用 unittest.main(exit=False)：失败时它既不抛异常也不退出，
    run_all 会把本模块记为通过（server 回归全部隐形）。
    """
    suite = unittest.defaultTestLoader.loadTestsFromModule(
        sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful():
        raise AssertionError(
            f"test_server_api: {len(result.failures)} failure(s), "
            f"{len(result.errors)} error(s)")
    print("test_server_api: ALL PASSED")
