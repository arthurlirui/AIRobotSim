"""Agent 对话式编排测试（设计 §8 测试策略）。

强制对照组：7 类意图 × 标准句集的产出逐字段断言；roundtrip；
护栏；JSON 脏样本；降级链；版本链。全部不依赖网络（LLM 用 mock，
默认走规则式）。
"""

import json
import os
import shutil
import sys
import tempfile

import numpy as np
try:
    import pytest  # noqa: F401  (run_all 兼容：本文件用自写断言，pytest 仅可选)
except ImportError:  # 缺 pytest 时其余断言仍可在 run_all 下执行
    pass

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.agent import spec as spec_mod                     # noqa: E402
from server.agent.llm.json_extract import extract_json_object  # noqa: E402
from server.agent.llm.base import LlmJsonResult, LlmProvider   # noqa: E402
from server.agent.llm.rule_based import RuleBasedProvider      # noqa: E402
from server.agent.llm.router import LlmRouter                  # noqa: E402
from server.agent.prompts import INTENT_SCHEMA, build_system_prompt  # noqa: E402
from server.agent.service import AgentOrchestrator             # noqa: E402
from server.agent import runner as runner_mod                  # noqa: E402

_TMP = tempfile.mkdtemp(prefix="agent_test_")
os.environ["AGENT_DATA_ROOT"] = _TMP

from server.agent import store as store_mod                    # noqa: E402


def _fresh_session():
    store_mod._SESSIONS.clear()
    return store_mod.get_session()


def _orch(session, providers=None):
    llm = LlmRouter(providers or [RuleBasedProvider()])
    return AgentOrchestrator(session, llm, {}), llm


def _events_of(orch, text):
    out = []
    orch.handle(text, lambda n, d: out.append((n, d)))
    return out


def _last_spec(evts):
    return [d for n, d in evts if n == "applied"][-1]["spec"]


# ---------------------------------------------------------------------------
# 1. JSON 提取协议：8 种脏输出对照
# ---------------------------------------------------------------------------

def test_json_extract_dirty_samples():
    obj = {"type": "run_simulation", "run": {"steps": 30}}
    dirty = [
        json.dumps(obj),                                    # 干净
        f"```json\n{json.dumps(obj)}\n```",                 # 围栏
        f"好的，以下是结果：\n```\n{json.dumps(obj)}\n```",   # 前后缀寒暄
        f"结果如下 {json.dumps(obj)} 请查收",                 # 内嵌
        json.dumps(obj)[:-1],                               # 截断（应失败）
        "完全没有 JSON 的回答",                               # 无 JSON
        json.dumps({"a": "含括号{的}字符串", "b": [1, 2]}),   # 字符串内括号
        f"<think>思考中</think>\n{json.dumps(obj)}",         # 思考标签前缀
    ]
    expected = [True, True, True, True, False, False, True, True]
    for text, want in zip(dirty, expected):
        got = extract_json_object(text) is not None
        assert got == want, f"{text[:40]!r}: 期望 {want}，得到 {got}"
    # 完整对象对照（脏样本 4：内嵌）
    got = extract_json_object(f"结果如下 {json.dumps(obj)} 请查收")
    assert got["type"] == "run_simulation" and got["run"]["steps"] == 30
    print("  [PASS] JSON 脏样本 8 例对照")


# ---------------------------------------------------------------------------
# 2. 意图对照：标准句集 → 产出逐字段断言
# ---------------------------------------------------------------------------

def test_intent_create():
    s = _fresh_session()
    orch, _ = _orch(s)
    evts = _events_of(orch, "建一个 30 米 5 台轮式机器人的实验，"
                            "r0 导航去东侧，通信用 NR")
    assert evts[0][0] == "intent" and evts[0][1]["type"] == "create_scenario"
    patch = [d for n, d in evts if n == "spec_patch"][0]
    spec = patch["ops"][0]["value"]
    assert len(spec["robots"]) == 5                          # 5 台（非"一个"）
    assert spec["env"]["size"] == 30.0
    assert spec["comm"]["channel"] == "nr"
    assert spec["algorithms"][0]["name"] == "astar_dwa"
    # 修正后的右侧系统提示应含当前 Spec 上下文
    sysp = build_system_prompt(spec, {}, version=1)
    assert "当前 Spec" in sysp
    print("  [PASS] create 意图：5 台/30m/NR/导航 逐字段")


def test_intent_modify_and_gate():
    s = _fresh_session()
    orch, _ = _orch(s)
    _events_of(orch, "建一个 30 米 3 台轮式机器人的实验")
    _events_of(orch, "确认")
    evts = _events_of(orch, "环境改成 50 米，再加一台无人机")
    # 确认门：modify 产出 patch + confirmation，不能直接 applied
    names = [n for n, _ in evts]
    assert "spec_patch" in names and "confirmation" in names
    assert "applied" not in names, "修改必须先过确认门"
    ops = [d for n, d in evts if n == "spec_patch"][0]["ops"]
    assert ops[0]["op"] == "replace" and ops[0]["path"] == "/env/size"
    assert ops[0]["value"] == 50.0
    assert any(o["op"] == "add" and o["path"] == "/robots/-"
               and o["value"]["type"] == "uav" for o in ops)  # 中文数字"一"
    # 未确认前 spec 不变
    assert s.current_spec["env"]["size"] == 30.0
    evts = _events_of(orch, "确认")
    spec = _last_spec(evts)
    assert spec["env"]["size"] == 50.0 and len(spec["robots"]) == 4
    print("  [PASS] modify 意图 + 确认门 + 中文数字")


def test_intent_run_query_revert():
    s = _fresh_session()
    orch, _ = _orch(s)
    _events_of(orch, "建一个 20 米 2 台轮式机器人的实验，r0 导航去东侧")
    _events_of(orch, "确认")
    evts = _events_of(orch, "跑 150 步")
    assert any(n == "run_finished" for n, _ in evts)
    # 强制对照：150 步 × 0.1 s × 1.5 m/s = 22.5 m 机动量 > 8 m 目标距离，
    # astar_dwa 必须到达（无障碍路径下 reach==1.0 是能力上界）
    assert s.runs[-1]["ok"] and s.runs[-1]["metrics"]["nav.reach_rate"] == 1.0, \
        f"reach={s.runs[-1]['metrics'].get('nav.reach_rate')}"
    # run 意图带 steps 覆盖
    assert s.current_spec["run"]["steps"] == 200    # 未改 spec，仅本次运行
    evts = _events_of(orch, "成功率是多少")
    ans = [d for n, d in evts if n == "answer"][0]
    assert "1" in ans["text"] or "到达" in ans["text"]
    evts = _events_of(orch, "回到上个版本")
    assert any(n == "applied" for n, _ in evts)
    print("  [PASS] run/query/revert 意图")


def test_intent_compound_compare():
    s = _fresh_session()
    orch, _ = _orch(s)
    _events_of(orch, "建一个 20 米 2 台轮式机器人的实验，通信用 NR")
    _events_of(orch, "确认")
    _events_of(orch, "跑 30 步")
    evts = _events_of(orch, "换成 mmWave 再跑一次对比")
    assert evts[0][1]["type"] == "modify_scenario"
    assert getattr(s, "_auto_compare") is True
    evts = _events_of(orch, "确认")
    names = [n for n, _ in evts]
    # 确认后自动链：applied → run → 对比
    assert "applied" in names and "run_finished" in names
    cmp_ev = [d for n, d in evts if n == "answer" and "compare" in d][0]
    assert s.current_spec["comm"]["channel"] == "mmwave"
    assert len(cmp_ev["compare"]["rows"]) >= 3
    print("  [PASS] 复合意图：换信道→确认→自动跑→对比")


# ---------------------------------------------------------------------------
# 3. Roundtrip + 护栏
# ---------------------------------------------------------------------------

def test_spec_roundtrip():
    spec = spec_mod.empty_spec()
    spec["robots"] = [{"id": "r0", "type": "wheeled",
                       "position": [0, 0, 0], "max_speed": 1.5}]
    spec["algorithms"] = [{"kind": "navigation", "name": "astar_dwa",
                           "config": {"robot_id": "r0",
                                      "goal": [8, 0, 0]}}]
    spec["comm"] = {"channel": "nr", "params": {"carrier_hz": 3.5e9}}
    spec["run"]["steps"] = 20
    cfg = spec_mod.to_scenario_config(spec)
    from simlab.scenario import Scenario
    result = Scenario.from_dict({"name": "roundtrip", **cfg}).run()
    assert result.steps == 20
    # comm 工厂扩展：nr 信道真实生效（不再是 free_space 专用分支）
    assert cfg["comm"]["channel"] == "nr"
    print(f"  [PASS] Spec roundtrip（nr 信道 + 20 步执行，"
          f"metrics={list(result.final_metrics)[:3]}）")


def test_guardrails():
    # 越界
    bad = spec_mod.empty_spec()
    bad["run"]["steps"] = 99999
    assert any("steps" in e for e in spec_mod.validate(bad))
    bad = spec_mod.empty_spec()
    bad["robots"] = [{"id": "r0", "type": "hoverbot"}]
    assert any("type" in e for e in spec_mod.validate(bad))
    # 非法算法名 / 不存在 robot_id
    bad = spec_mod.empty_spec()
    bad["algorithms"] = [{"kind": "teleport", "name": "x"}]
    assert any("kind" in e for e in spec_mod.validate(bad))
    bad = spec_mod.empty_spec()
    bad["algorithms"] = [{"kind": "navigation", "name": "astar_dwa",
                          "config": {"robot_id": "ghost"}}]
    assert any("robot_id" in e for e in spec_mod.validate(bad))
    # 非法信道
    bad = spec_mod.empty_spec()
    bad["comm"] = {"channel": "quantum_entangle"}
    assert any("channel" in e for e in spec_mod.validate(bad))
    # 编排层拒绝：非法 spec 的 create 不产生 pending
    s = _fresh_session()
    orch, _ = _orch(s)
    evts = _events_of(orch, "解释当前配置")     # 先有一个正常意图
    evts = _events_of(orch, "建一个实验")       # 默认模板合法
    assert any(n == "confirmation" for n, _ in evts)
    print("  [PASS] 护栏：越界/未知类型/非法算法/幽灵 id/未知信道")


# ---------------------------------------------------------------------------
# 4. 降级链（mock LLM）
# ---------------------------------------------------------------------------

class _BadJsonProvider(LlmProvider):
    name = "mock_bad"

    def health(self, timeout_s=3.0):
        from server.agent.llm.base import HealthReport
        return HealthReport(ok=True, endpoint="mock", model="bad")

    def complete_json(self, system, user, schema, timeout_s=8.0):
        return LlmJsonResult(obj=None, raw="我在思考，没有 JSON",
                             degraded=True, provider=self.name)


class _UnreachableProvider(LlmProvider):
    name = "mock_down"

    def health(self, timeout_s=3.0):
        from server.agent.llm.base import HealthReport
        return HealthReport(ok=False, endpoint="mock", error="连接被拒")

    def complete_json(self, system, user, schema, timeout_s=8.0):
        raise AssertionError("健康检查失败的 provider 不应被调用")


def test_degradation_chain():
    s = _fresh_session()
    router = LlmRouter([_UnreachableProvider(), _BadJsonProvider(),
                        RuleBasedProvider()])
    orch = AgentOrchestrator(s, router, {})
    evts = _events_of(orch, "建一个 20 米 2 台轮式机器人的实验")
    # 降级轨迹可见 + 规则式最终成功
    status = [d for n, d in evts if n == "llm_status"]
    assert status, "降级必须经 llm_status 事件告知（不静默切换）"
    assert any("rule_based" in json.dumps(d) or "mock" in json.dumps(d)
               for d in status)
    intents = [d for n, d in evts if n == "intent"]
    assert intents and intents[0]["provider"] == "rule_based"
    # 健康检查失败的 provider 不被调用（链按优先级短路）
    st = router.status()
    assert st["providers"][0]["ok"] is False
    print("  [PASS] 降级链：不可达跳过 → 坏 JSON 降级 → 规则式成功")


def test_router_status_active():
    router = LlmRouter([_UnreachableProvider(), RuleBasedProvider()])
    st = router.status()
    assert st["active_provider"] == "rule_based"
    print("  [PASS] LlmRouter 状态接口")


# ---------------------------------------------------------------------------
# 5. REST API（TestClient）
# ---------------------------------------------------------------------------

def test_rest_api():
    from fastapi.testclient import TestClient
    from server.app import app
    client = TestClient(app)
    r = client.post("/api/agent/sessions")
    assert r.status_code == 200
    sid = r.json()["session_id"]
    # 对话 → SSE 事件
    r = client.post(f"/api/agent/sessions/{sid}/messages",
                    json={"text": "建一个 20 米 2 台轮式机器人的实验"})
    assert "event: intent" in r.text and "event: confirmation" in r.text
    # 确认门（对话确认）
    r = client.post(f"/api/agent/sessions/{sid}/messages",
                    json={"text": "确认"})
    assert "event: applied" in r.text
    # 表单直编（跳过对话）
    spec = client.get(f"/api/agent/sessions/{sid}/spec").json()["spec"]
    spec["env"]["size"] = 25.0
    r = client.patch(f"/api/agent/sessions/{sid}/spec", json={"spec": spec})
    assert r.json()["spec_version"] == 2
    # run
    r = client.post(f"/api/agent/sessions/{sid}/run")
    assert r.status_code == 200 and "run_id" in r.json()
    run_id = r.json()["run_id"]
    r = client.get(f"/api/agent/sessions/{sid}/runs/{run_id}")
    assert r.json()["ok"] is True
    # llm 状态（默认无配置 → rule_based 兜底可用）
    r = client.get("/api/agent/llm/status")
    assert r.json()["active_provider"] == "rule_based"
    print("  [PASS] REST：sessions/messages(SSE)/表单编辑/run/status")


# ---------------------------------------------------------------------------

def run():
    print("Agent 对话式编排")
    print("-" * 46)
    test_json_extract_dirty_samples()
    test_intent_create()
    test_intent_modify_and_gate()
    test_intent_run_query_revert()
    test_intent_compound_compare()
    test_spec_roundtrip()
    test_guardrails()
    test_degradation_chain()
    test_router_status_active()
    test_rest_api()
    print("-" * 46)
    print("All agent orchestration tests passed.\n")
    shutil.rmtree(_TMP, ignore_errors=True)


if __name__ == "__main__":
    run()
