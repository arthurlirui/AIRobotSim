"""ScenarioRunner：Spec → simlab 执行 → 指标（设计 §5.1 run 链路）。"""

from __future__ import annotations

import time
import uuid

from . import spec as spec_mod


def _jsonable(obj):
    import numpy as np
    if isinstance(obj, dict):
        return {k: _jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_jsonable(v) for v in obj]
    if isinstance(obj, np.floating):
        return float(obj)
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.ndarray):
        return obj.tolist()
    return obj


def run_spec(spec: dict, session_runs: list[dict]) -> dict:
    """按当前 Spec 执行一次仿真，返回 run 记录（含指标）。

    翻译失败（spec 非法）或执行异常都以结构化 error 返回——
    Agent 的 query/compare 依赖这些记录，不抛异常。
    """
    errors = spec_mod.validate(spec)
    if errors:
        return {"run_id": uuid.uuid4().hex[:10], "spec_version":
                spec.get("spec_version", -1), "ok": False,
                "error": "spec 校验失败: " + "; ".join(errors[:6]),
                "metrics": {}, "wall_time_sec": 0.0}
    from simlab.scenario import Scenario
    cfg = spec_mod.to_scenario_config(spec)
    t0 = time.perf_counter()
    try:
        result = Scenario.from_dict(
            {"name": spec.get("name", "agent-scenario"), **cfg}).run()
        metrics = _jsonable(result.final_metrics)
        ok = True
        error = ""
    except Exception as exc:                        # noqa: BLE001
        metrics, ok, error = {}, False, f"{type(exc).__name__}: {exc}"
    run = {
        "run_id": uuid.uuid4().hex[:10],
        "spec_version": spec.get("spec_version", -1),
        "name": spec.get("name", ""),
        "ok": ok, "error": error, "metrics": metrics,
        "wall_time_sec": round(time.perf_counter() - t0, 3),
    }
    session_runs.append(run)
    return run


def compare_runs(a: dict, b: dict) -> dict:
    """两次运行的指标对比表（compare 意图的数据源）。"""
    keys = sorted(set(a.get("metrics", {})) | set(b.get("metrics", {})))
    rows = []
    for k in keys:
        va, vb = a.get("metrics", {}).get(k), b.get("metrics", {}).get(k)
        if not isinstance(va, (int, float)) or not isinstance(vb, (int, float)):
            continue
        rows.append({"metric": k, "a": va, "b": vb,
                     "delta": round(vb - va, 6),
                     "pct": round((vb - va) / abs(va) * 100, 2)
                     if va else None})
    return {"a": {"run_id": a["run_id"], "spec_version": a["spec_version"]},
            "b": {"run_id": b["run_id"], "spec_version": b["spec_version"]},
            "rows": rows}


def answer_query(question: str, runs: list[dict]) -> str:
    """query_result 的 v0.1 实现：对运行记录做结构化问答（设计 §6.3）。

    不做通用 RAG——按问题关键词映射到最近运行的关键指标与错误原因。
    """
    if not runs:
        return "当前会话还没有运行记录。可以说「跑 200 步」先执行一次。"
    last = runs[-1]
    if not last["ok"]:
        return (f"上一次运行（版本 {last['spec_version']}）失败了："
                f"{last['error']}")
    m = last["metrics"]
    if "成功率" in question or "reach" in question:
        v = m.get("nav.reach_rate")
        return (f"最近一次运行（版本 {last['spec_version']}）的导航到达率是 "
                f"{v}。" if v is not None else
                "最近一次运行没有导航算法，因此没有到达率指标。")
    if "断" in question or "链路" in question:
        delivered = m.get("comm.delivered")
        return (f"最近一次运行投递 {delivered} 个包。链路中断的具体原因"
                f"在 comm snapshot 的 drop_reason 里（v0.2 支持逐事件查询）。"
                if delivered is not None else "该运行没有启用通信仿真。")
    if "指标" in question or "结果" in question or "怎么样" in question:
        summary = "，".join(f"{k}={round(v, 3) if isinstance(v, float) else v}"
                           for k, v in list(m.items())[:8])
        return f"最近一次运行（版本 {last['spec_version']}）指标：{summary}"
    return "可以问我：成功率多少、指标怎么样、链路为什么断。"
