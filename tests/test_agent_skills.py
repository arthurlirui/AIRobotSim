"""Agent 技能系统 + 观测面测试（设计 §9.1.7 / §11）。

强制对照：技能契约（固定输入 → 逐字段断言输出）、沙箱隔离（超时/
错误契约/依赖探测）、invoke_skill 意图全链路（触发词 → 确认门 →
沙箱执行 → 产物入库）、query_context、REST 端点。全部不依赖网络
（默认走规则式 provider）。
"""

import json
import math
import os
import shutil
import sys
import tempfile

import pytest  # noqa: F401  (run_all 兼容：本文件用自写断言，pytest 仅可选)

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.agent import spec as spec_mod                     # noqa: E402
from server.agent.llm.router import LlmRouter                 # noqa: E402
from server.agent.llm.rule_based import RuleBasedProvider     # noqa: E402
from server.agent.service import AgentOrchestrator            # noqa: E402
from server.agent.skills.registry import (                    # noqa: E402
    SkillRegistry, parse_frontmatter)
from server.agent.skills.sandbox import run_skill             # noqa: E402
from server.agent.skills.artifacts import ArtifactStore       # noqa: E402

_TMP = tempfile.mkdtemp(prefix="agent_skill_test_")
os.environ["AGENT_DATA_ROOT"] = _TMP

from server.agent import store as store_mod                   # noqa: E402
from server.agent import context as context_mod               # noqa: E402

_OUT = tempfile.mkdtemp(prefix="agent_skill_out_")

_HAS_SCIPY = True
try:
    import scipy  # noqa: F401
except ImportError:
    _HAS_SCIPY = False
_HAS_CV2 = True
try:
    import cv2  # noqa: F401
except ImportError:
    _HAS_CV2 = False


def _fresh_session():
    store_mod._SESSIONS.clear()
    return store_mod.get_session()


def _orch(session):
    llm = LlmRouter([RuleBasedProvider()])
    return AgentOrchestrator(session, llm, {}, SkillRegistry()), llm


def _events_of(orch, text):
    out = []
    orch.handle(text, lambda n, d: out.append((n, d)))
    return out


def _sine_noisy(n=200, noise=0.3, seed=7):
    import random
    rng = random.Random(seed)
    return [math.sin(i * 0.15) + rng.uniform(-noise, noise)
            for i in range(n)]


# ---------------------------------------------------------------------------
# 1. Registry：frontmatter 解析 + 依赖探测 + 热扫描
# ---------------------------------------------------------------------------

def test_frontmatter_parse():
    meta, body = parse_frontmatter("---\nname: x\ntimeout_s: 30\n"
                                  "requires: [numpy, scipy]\n"
                                  "network: false\n---\n# 正文")
    assert meta["name"] == "x" and meta["timeout_s"] == 30
    assert meta["requires"] == ["numpy", "scipy"]
    assert meta["network"] is False and body.startswith("# 正文")


def test_registry_builtin_skills():
    reg = SkillRegistry()
    names = [s.name for s in reg.list_all()]
    assert "signal.lowpass_filter" in names
    assert "traj.smooth_resample" in names
    assert "cv.contour_detect" in names
    low = reg.get("signal.lowpass_filter")
    assert low.available == _HAS_SCIPY, "scipy 缺失时 lowpass 应标不可用"
    assert low.param_schema and "values" in low.param_schema["properties"]
    assert "滤波" in low.triggers
    print(f"  [PASS] Registry：内置 {len(names)} 技能，"
          f"lowpass available={low.available}")


def test_registry_dependency_probe():
    """缺依赖的用户技能注册为 unavailable + 安装指引（设计 §6.5）。"""
    d = os.path.join(_TMP, "user_skills")
    os.makedirs(os.path.join(d, "fake.dep_skill"), exist_ok=True)
    with open(os.path.join(d, "fake.dep_skill", "SKILL.md"), "w") as f:
        f.write("---\nname: fake.dep_skill\ndescription: 测试\n"
                "triggers: [测试触发]\nrequires: [definitely_missing_pkg]\n"
                "---\n正文\n")
    with open(os.path.join(d, "fake.dep_skill", "run.py"), "w") as f:
        f.write("print('{}')\n")
    reg = SkillRegistry(dirs=[(d, "user")])
    s = reg.get("fake.dep_skill")
    assert s is not None and not s.available
    assert s.missing == ["definitely_missing_pkg"]
    assert "definitely_missing_pkg" in s.install_hint()
    print("  [PASS] Registry：缺依赖技能 → unavailable + 安装指引")


# ---------------------------------------------------------------------------
# 2. Sandbox：契约执行 + 隔离语义
# ---------------------------------------------------------------------------

def test_sandbox_lowpass_contract():
    if not _HAS_SCIPY:
        print("  [SKIP] scipy 缺失，跳过低通滤波契约")
        return
    reg = SkillRegistry()
    skill = reg.get("signal.lowpass_filter")
    values = _sine_noisy()
    outdir = os.path.join(_OUT, "lp1")
    rec = run_skill(skill, {"values": values, "cutoff_hz": 1.0}, outdir)
    assert rec["ok"], rec.get("error")
    out = rec["output"]
    # 强制对照：长度保持、零相位（同形状）、抖动单调下降、缺省产物在
    assert len(out["filtered"]) == len(values)
    assert out["metrics"]["cutoff_hz"] == 1.0 and out["metrics"]["order"] == 4
    assert out["metrics"]["jitter_rms_after"] \
        < out["metrics"]["jitter_rms_before"]
    files = {a["name"] for a in ArtifactStore(_OUT).register("lp1", outdir)}
    assert "filtered.json" in files
    print(f"  [PASS] 沙箱契约：lowpass 200 点，抖动 "
          f"{out['metrics']['jitter_rms_before']:.3f} → "
          f"{out['metrics']['jitter_rms_after']:.3f}")


def test_sandbox_traj_contract():
    reg = SkillRegistry()
    skill = reg.get("traj.smooth_resample")
    traj = [[0.0, 0.0], [1.0, 0.1], [2.0, -0.1], [3.0, 0.2],
            [4.0, 0.0], [5.0, 0.3], [6.0, 0.0], [7.0, 0.2],
            [8.0, 0.0], [9.0, 0.1], [10.0, 0.0], [11.0, 0.2],
            [12.0, 0.0], [13.0, 0.1], [14.0, 0.0]]
    outdir = os.path.join(_OUT, "traj1")
    rec = run_skill(skill, {"values": traj, "n_points": 50,
                            "smooth_window": 5}, outdir)
    assert rec["ok"], rec.get("error")
    m = rec["output"]["metrics"]
    assert m["n_in"] == 15 and m["n_out"] == 50
    assert 13.0 < m["path_length"] < 16.0      # 折线长 ≈ 14.3
    assert len(rec["output"]["resampled"]) == 50
    print(f"  [PASS] 沙箱契约：traj 15→50 点，"
          f"path_length={m['path_length']:.2f}")


def test_sandbox_contour_contract():
    if not _HAS_CV2:
        print("  [SKIP] cv2 缺失，跳过轮廓检测契约")
        return
    reg = SkillRegistry()
    skill = reg.get("cv.contour_detect")
    # 32×32 深度图：背景 1.0，两个 6×6 高值块
    img = [[1.0] * 32 for _ in range(32)]
    for y in range(4, 10):
        for x in range(5, 11):
            img[y][x] = 5.0
    for y in range(20, 26):
        for x in range(22, 28):
            img[y][x] = 8.0
    outdir = os.path.join(_OUT, "cv1")
    rec = run_skill(skill, {"image": img}, outdir)
    assert rec["ok"], rec.get("error")
    out = rec["output"]
    assert out["n_contours"] == 2
    # cv2.contourArea 按边界多边形（Green 公式）计面积：6×6 实心块 = 5²
    areas = sorted(c["area"] for c in out["contours"])
    assert areas == [25.0, 25.0]
    print(f"  [PASS] 沙箱契约：contour 检出 2 块，面积 {areas}")


def test_sandbox_timeout_and_error_contract():
    """超时杀进程 + stderr JSON 错误契约 + 非 JSON 错误兜底（§6.4）。"""
    d = os.path.join(_TMP, "edge_skills")
    # ① 超时技能
    os.makedirs(os.path.join(d, "edge.sleep"), exist_ok=True)
    with open(os.path.join(d, "edge.sleep", "SKILL.md"), "w") as f:
        f.write("---\nname: edge.sleep\ndescription: 睡眠\n"
                "triggers: [睡眠测试]\nrequires: []\ntimeout_s: 1\n---\nx\n")
    with open(os.path.join(d, "edge.sleep", "run.py"), "w") as f:
        f.write("import time\ntime.sleep(30)\n")
    reg = SkillRegistry(dirs=[(d, "platform")])
    outdir = os.path.join(_OUT, "sleep1")
    rec = run_skill(reg.get("edge.sleep"), {}, outdir)
    assert not rec["ok"] and rec["code"] == "SKILL_TIMEOUT"
    # ② 结构化错误契约（stderr 最后一行 JSON）
    os.makedirs(os.path.join(d, "edge.fail"), exist_ok=True)
    with open(os.path.join(d, "edge.fail", "SKILL.md"), "w") as f:
        f.write("---\nname: edge.fail\ndescription: 失败\n---\nx\n")
    with open(os.path.join(d, "edge.fail", "run.py"), "w") as f:
        f.write("import sys\n"
                "print('boom', file=sys.stderr)\n"
                "print('{\"code\": \"MY_CODE\", \"message\": \"预期失败\"}',"
                " file=sys.stderr)\n"
                "sys.exit(3)\n")
    # ③ 坏输出（stdout 非 JSON）
    os.makedirs(os.path.join(d, "edge.junk"), exist_ok=True)
    with open(os.path.join(d, "edge.junk", "SKILL.md"), "w") as f:
        f.write("---\nname: edge.junk\ndescription: 垃圾输出\n---\nx\n")
    with open(os.path.join(d, "edge.junk", "run.py"), "w") as f:
        f.write("print('not json at all')\n")
    reg.scan()                          # 新增技能后重扫（热重载语义）
    rec = run_skill(reg.get("edge.fail"), {}, os.path.join(_OUT, "fail1"))
    assert not rec["ok"] and rec["code"] == "MY_CODE"
    assert "预期失败" in rec["error"]
    rec = run_skill(reg.get("edge.junk"), {}, os.path.join(_OUT, "junk1"))
    assert not rec["ok"] and rec["code"] == "SKILL_BAD_OUTPUT"
    print("  [PASS] 沙箱隔离：超时/JSON 错误契约/坏输出")


# ---------------------------------------------------------------------------
# 3. invoke_skill 意图全链路（触发词 → 确认门 → 执行 → 产物）
# ---------------------------------------------------------------------------

def test_invoke_skill_flow():
    s = _fresh_session()
    orch, _ = _orch(s)
    _events_of(orch, "建一个 20 米 2 台轮式机器人的实验，r0 导航去东侧")
    _events_of(orch, "确认")
    _events_of(orch, "跑 60 步")
    assert s.runs and s.runs[-1]["ok"] and s.runs[-1]["series"]
    # 触发词命中（规则式从 system prompt 清单通用匹配，不写死技能名）
    evts = _events_of(orch, "帮我做个低通滤波")
    assert evts[0][0] == "intent" \
        and evts[0][1]["type"] == "invoke_skill"
    names = [n for n, _ in evts]
    assert "skill_call" in names and "confirmation" in names
    assert "skill_result" not in names, "技能必须先过确认门"
    call = [d for n, d in evts if n == "skill_call"][0]
    assert call["skill"] == "signal.lowpass_filter"
    assert call["summary"].startswith("调用技能")
    assert s.current_spec["spec_version"] == 1   # 技能不动 Spec
    # 确认 → 沙箱执行 → 产物入库
    evts = _events_of(orch, "确认")
    result = [d for n, d in evts if n == "skill_result"]
    assert result, [d for n, d in evts if n == "error"]
    out = result[0]["output"]
    assert out["metrics"]["jitter_rms_after"] \
        <= out["metrics"]["jitter_rms_before"]
    assert any(a["name"] == "filtered.json"
               for a in result[0]["artifacts"])
    assert s.skill_runs and s.skill_runs[-1]["ok"]
    # 产物可经 ArtifactStore 取回
    art = ArtifactStore(s.dir).get(result[0]["artifacts"][0]["artifact_id"])
    assert art and os.path.exists(art["path"])
    print("  [PASS] invoke_skill 全链路：触发词→确认门→沙箱→产物入库")


def test_invoke_skill_no_data_guard():
    s = _fresh_session()
    orch, _ = _orch(s)
    evts = _events_of(orch, "做个低通滤波")
    err = [d for n, d in evts if n == "error"]
    assert err and err[0]["code"] == "SKILL_BAD_SOURCE"
    assert err[0]["recoverable"] is True
    print("  [PASS] 护栏：无运行数据时技能调用给出可恢复指引")


def test_invoke_skill_cancel():
    s = _fresh_session()
    orch, _ = _orch(s)
    _events_of(orch, "建一个 20 米 2 台轮式机器人的实验")
    _events_of(orch, "确认")
    _events_of(orch, "跑 60 步")
    _events_of(orch, "做个低通滤波")
    assert s.pending_skill is not None
    _events_of(orch, "取消")
    assert s.pending_skill is None and not s.skill_runs
    print("  [PASS] 技能确认门：取消路径")


def test_query_context_intent():
    s = _fresh_session()
    orch, _ = _orch(s)
    evts = _events_of(orch, "能用哪些技能")
    ans = [d for n, d in evts if n == "answer"][0]
    assert "signal.lowpass_filter" in ans["text"]
    evts = _events_of(orch, "后端状态怎么样")
    ans = [d for n, d in evts if n == "answer"][0]
    assert "后端状态" in ans["text"]
    # ContextProvider 快照三源
    snap = context_mod.snapshot(orch.skills, s)
    assert "platform_version" in snap["software"]
    assert snap["user"]["current_session"]["session_id"] == s.id
    assert "backend" in snap
    print("  [PASS] query_context：技能清单/后端状态/三源快照")


# ---------------------------------------------------------------------------
# 4. REST API（TestClient）
# ---------------------------------------------------------------------------

def test_rest_skill_flow():
    from fastapi.testclient import TestClient
    from server.app import app
    client = TestClient(app)
    # 技能清单
    r = client.get("/api/agent/skills")
    names = [s["name"] for s in r.json()["skills"]]
    assert "signal.lowpass_filter" in names
    # 技能详情（渐进披露：schema + 正文）
    r = client.get("/api/agent/skills/signal.lowpass_filter")
    assert r.json()["param_schema"]["required"] == ["values"]
    assert "低通滤波" in r.json()["body"]
    # 会话 → 运行 → dryrun（source 解析预览，不执行）
    sid = client.post("/api/agent/sessions").json()["session_id"]
    client.post(f"/api/agent/sessions/{sid}/messages",
                json={"text": "建一个 20 米 2 台轮式机器人的实验"})
    client.post(f"/api/agent/sessions/{sid}/messages",
                json={"text": "确认"})
    run = client.post(f"/api/agent/sessions/{sid}/run").json()
    assert "run_id" in run
    r = client.post(f"/api/agent/sessions/{sid}/skills/"
                    f"signal.lowpass_filter/dryrun",
                    json={"params": {"source": {"kind": "run_series",
                                                "run_id": run["run_id"]}}})
    dr = r.json()
    assert dr["executable"] and dr["resolved_params"]["values"]["n"] >= 12
    # 对话触发 → HTTP 确认（kind=skill）→ 产物下载
    r = client.post(f"/api/agent/sessions/{sid}/messages",
                    json={"text": "做个低通滤波"})
    assert "event: skill_call" in r.text
    inv_id = None
    for line in r.text.splitlines():
        if line.startswith("data: ") and "invocation_id" in line:
            inv_id = json.loads(line[6:])["invocation_id"]
            break
    assert inv_id
    r = client.post(f"/api/agent/sessions/{sid}/apply",
                    json={"kind": "skill", "invocation_id": inv_id})
    body = r.json()
    assert body.get("applied") is True, body
    art_id = body["artifacts"][0]["artifact_id"]
    r = client.get(f"/api/agent/sessions/{sid}/artifacts/{art_id}")
    assert r.status_code == 200 and len(r.content) > 0
    # 观测面
    r = client.get("/api/agent/context/software")
    assert "platform_version" in r.json()
    r = client.get("/api/agent/context")
    assert "software" in r.json() and "backend" in r.json()
    # 会话技能历史
    r = client.get(f"/api/agent/sessions/{sid}/skills")
    assert r.json()["skill_runs"][0]["skill"] == "signal.lowpass_filter"
    print("  [PASS] REST：skills/dryrun/apply(skill)/artifacts/context")


# ---------------------------------------------------------------------------

def run():
    print("Agent 技能系统 + 观测面（M5+M6）")
    print("-" * 46)
    test_frontmatter_parse()
    test_registry_builtin_skills()
    test_registry_dependency_probe()
    test_sandbox_lowpass_contract()
    test_sandbox_traj_contract()
    test_sandbox_contour_contract()
    test_sandbox_timeout_and_error_contract()
    test_invoke_skill_flow()
    test_invoke_skill_no_data_guard()
    test_invoke_skill_cancel()
    test_query_context_intent()
    test_rest_skill_flow()
    print("-" * 46)
    print("All agent skill/context tests passed.\n")
    shutil.rmtree(_TMP, ignore_errors=True)
    shutil.rmtree(_OUT, ignore_errors=True)


if __name__ == "__main__":
    run()
