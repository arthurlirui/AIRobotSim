"""编排器：用户消息 → SSE 事件序列（设计 §5.2 协议 + 确认门）。

不依赖 FastAPI——产出事件字典列表，HTTP 层负责流式传输；这样
整条编排链可以脱离网络做对照测试（test_agent 的基础）。
"""

from __future__ import annotations

import json
import uuid
from typing import Callable, Optional

from . import prompts, runner as runner_mod, spec as spec_mod
from .llm.router import LlmRouter
from .store import AgentSession

EventCb = Callable[[str, dict], None]


class AgentOrchestrator:
    def __init__(self, session: AgentSession, llm: LlmRouter,
                 catalog: Optional[dict] = None):
        self.session = session
        self.llm = llm
        self.catalog = catalog or {}

    # ------------------------------------------------------------------

    def handle(self, user_text: str, emit: EventCb) -> None:
        """处理一条用户消息，按协议发事件。"""
        s = self.session
        s.add_message("user", user_text)
        base_spec = s.current_spec
        system = prompts.build_system_prompt(base_spec, self.catalog,
                                             s.version)

        result, trail = self.llm.complete_json(system, user_text,
                                               prompts.INTENT_SCHEMA)
        for line in trail:
            emit("llm_status", {"stage": "degraded", "detail": line})
        if result.obj is None:
            emit("error", {"code": "INTENT_FAILED",
                           "detail": result.raw[:400],
                           "recoverable": True})
            return
        obj = result.obj
        # 审计：LLM 原始输出入消息流（设计 §6.2 之 5）
        s.add_message("agent", obj.get("note", ""), meta={
            "intent": obj.get("type"), "llm_raw": result.raw,
            "provider": result.provider})
        emit("intent", {"type": obj["type"],
                        "provider": result.provider})

        handler = {
            "create_scenario": self._create,
            "modify_scenario": self._modify,
            "run_simulation": self._run,
            "compare_runs": self._compare,
            "query_result": self._query,
            "explain_spec": self._explain,
            "revert": self._revert,
            "__confirm__": self._confirm,
            "__cancel__": self._cancel,
        }.get(obj["type"])
        if handler is None:
            emit("error", {"code": "UNKNOWN_INTENT",
                           "detail": obj["type"], "recoverable": True})
            return
        handler(obj, emit)

    # -- 各意图处理（确认门在这里） --------------------------------------

    def _gate_patch(self, ops: list[dict], emit: EventCb) -> bool:
        """生成 patch 事件并停机等待确认。返回 True 表示已设 pending。"""
        pid = uuid.uuid4().hex[:8]
        self.session.pending_patch = {
            "patch_id": pid, "ops": ops,
            "base_version": self.session.version}
        emit("spec_patch", {"patch_id": pid, "ops": ops,
                            "base_version": self.session.version})
        emit("confirmation", {"patch_id": pid,
                              "prompt": f"确认应用以上 {len(ops)} 处变更？"
                                        f"（回复「确认」或「取消」）"})
        return True

    def _create(self, obj, emit):
        spec = spec_mod.bump_version(obj["spec"], self.session.version + 1)
        errors = spec_mod.validate(spec)
        if errors:
            emit("error", {"code": "SPEC_INVALID",
                           "detail": "; ".join(errors[:6]),
                           "recoverable": True})
            return
        # create 是整体替换：patch 即"新 spec 全量"（1 个 replace 根）
        self._gate_patch([{"op": "replace", "path": "",
                           "value": spec,
                           "reason": obj.get("note", "创建场景")}], emit)

    def _modify(self, obj, emit):
        ops = obj.get("patch") or []
        if not ops:
            emit("answer", {"text": obj.get("note", "没有可应用的变更")})
            return
        # 试应用 + 校验（原子性：失败不产生 pending）
        base = self.session.current_spec
        trial, errs = spec_mod.apply_patch(base, ops)
        if errs:
            emit("error", {"code": "PATCH_INVALID",
                           "detail": "; ".join(errs[:4]), "recoverable": True})
            return
        verrs = spec_mod.validate(trial)
        if verrs:
            emit("error", {"code": "SPEC_INVALID",
                           "detail": "; ".join(verrs[:6]), "recoverable": True})
            return
        if obj.get("auto_compare"):
            self.session._auto_compare = True
        self._gate_patch(ops, emit)

    def _confirm(self, obj, emit):
        pending = self.session.pending_patch
        if not pending:
            emit("answer", {"text": "当前没有待确认的变更。"})
            return
        base = self.session.current_spec
        if pending["ops"][0].get("path") == "":      # create：全量替换
            new_spec = pending["ops"][0]["value"]
        else:
            new_spec, errs = spec_mod.apply_patch(base, pending["ops"])
            if errs:                                  # 理论不可达（已试应用）
                emit("error", {"code": "PATCH_INVALID",
                               "detail": "; ".join(errs), "recoverable": False})
                return
        new_spec = spec_mod.bump_version(new_spec, self.session.version + 1)
        entry = self.session.commit(new_spec, pending["ops"],
                                    "对话确认应用")
        self.session.pending_patch = None
        emit("applied", {"spec_version": entry["version"],
                         "spec": entry["spec"]})
        # 复合意图（"换成 X 再跑一次对比"）：确认后自动运行 + 对比
        if getattr(self.session, "_auto_compare", False):
            self.session._auto_compare = False
            self._run({"run": {}}, emit)
            if len(self.session.runs) >= 2:
                a, b = self.session.runs[-2], self.session.runs[-1]
                if a.get("ok") and b.get("ok"):
                    emit("answer", {
                        "text": f"运行 {a['spec_version']} 版 vs "
                                f"{b['spec_version']} 版对比：",
                        "compare": runner_mod.compare_runs(a, b)})

    def _cancel(self, obj, emit):
        self.session.pending_patch = None
        emit("answer", {"text": "已取消待确认的变更。"})

    def _run(self, obj, emit):
        if self.session.pending_patch:
            emit("answer", {"text": "有未确认的场景变更，请先「确认」或"
                                    "「取消」。"})
            return
        spec = self.session.current_spec
        steps = (obj.get("run") or {}).get("steps")
        if steps:
            spec = json.loads(json.dumps(spec))
            spec["run"]["steps"] = int(steps)
        run = runner_mod.run_spec(spec, self.session.runs)
        self.session.save_run(run)
        emit("run_started", {"run_id": run["run_id"],
                             "spec_version": run["spec_version"]})
        if run["ok"]:
            emit("run_finished", {"run_id": run["run_id"],
                                  "metrics": run["metrics"],
                                  "wall_time_sec": run["wall_time_sec"]})
        else:
            emit("error", {"code": "RUN_FAILED", "detail": run["error"],
                           "recoverable": True})

    def _compare(self, obj, emit):
        if len(self.session.runs) < 1:
            emit("answer", {"text": "还没有可对比的运行记录。"})
            return
        if len(self.session.runs) < 2:
            # 与上次对比 = 先再跑一次当前 spec，然后对比
            emit("answer", {"text": "只有一次运行记录，先按当前配置再跑"
                                    "一次用于对比。"})
            self._run({"run": {}}, emit)
        a, b = self.session.runs[-2], self.session.runs[-1]
        if not (a.get("ok") and b.get("ok")):
            emit("answer", {"text": "两次运行中至少一次失败，无法对比。"})
            return
        emit("answer", {"text": f"运行 {a['spec_version']} 版 vs "
                                f"{b['spec_version']} 版对比：",
                        "compare": runner_mod.compare_runs(a, b)})

    def _query(self, obj, emit):
        # LLM 版可直接给 answer；规则式 note 携带原始问题，
        # 由 answer_query 按关键词检索运行记录
        text = obj.get("answer") or runner_mod.answer_query(
            obj.get("note", ""), self.session.runs)
        emit("answer", {"text": text})

    def _explain(self, obj, emit):
        spec = self.session.current_spec
        n_alg = len(spec.get("algorithms", []))
        n_rob = len(spec.get("robots", []))
        comm = (spec.get("comm") or {}).get("channel", "无")
        text = obj.get("answer") or (
            f"当前场景（版本 {spec['spec_version']}）：环境 "
            f"{spec['env']['size']} m / {spec['env'].get('n_obstacles')} 障碍，"
            f"{n_rob} 台机器人，{n_alg} 个算法，信道 {comm}，"
            f"计划 {spec['run']['steps']} 步（seed={spec['run']['seed']}）。"
            f"robots/algorithms/comm 均可通过对话或表单调整。")
        emit("answer", {"text": text})

    def _revert(self, obj, emit):
        target = obj.get("revert_to", -1)
        entry = self.session.revert_to(int(target) if target else -1)
        if entry is None:
            emit("answer", {"text": f"版本 {target} 不存在。"})
            return
        emit("applied", {"spec_version": entry["version"],
                         "spec": entry["spec"]})
