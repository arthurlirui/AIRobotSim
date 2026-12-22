"""编排器：用户消息 → SSE 事件序列（设计 §8.2 协议 + 确认门）。

三平面（设计 §3）：编排（Spec patch）+ 能力（技能调用）+ 观测
（Context 问答）。不依赖 FastAPI——产出事件字典列表，HTTP 层负责
流式传输；这样整条编排链可以脱离网络做对照测试（test_agent 的基础）。
"""

from __future__ import annotations

import json
import uuid
from typing import Callable, Optional

from . import context as context_mod
from . import prompts, runner as runner_mod, spec as spec_mod
from .llm.json_extract import validate_schema
from .llm.router import LlmRouter
from .skills.artifacts import ArtifactStore
from .skills.registry import SkillRegistry, get_default_registry
from .skills.sandbox import run_skill
from .store import AgentSession

EventCb = Callable[[str, dict], None]


class AgentOrchestrator:
    def __init__(self, session: AgentSession, llm: LlmRouter,
                 catalog: Optional[dict] = None,
                 skills: Optional[SkillRegistry] = None):
        self.session = session
        self.llm = llm
        self.catalog = catalog or {}
        self.skills = skills or get_default_registry()

    # ------------------------------------------------------------------

    def handle(self, user_text: str, emit: EventCb) -> None:
        """处理一条用户消息，按协议发事件。"""
        s = self.session
        s.add_message("user", user_text)
        base_spec = s.current_spec
        system = prompts.build_system_prompt(base_spec, self.catalog,
                                             s.version,
                                             self.skills.list_summaries())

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
            "invoke_skill": self._invoke_skill,
            "query_result": self._query,
            "query_context": self._query_context,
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
            # 确认门对技能同样生效（设计 §6.3）：pending_skill → 执行
            if self.session.pending_skill:
                inv = self.session.pending_skill
                self._execute_skill(inv, {}, emit)
                return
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
        self.session.pending_skill = None
        emit("answer", {"text": "已取消待确认的变更。"})

    def _run(self, obj, emit):
        if self.session.pending_patch or self.session.pending_skill:
            emit("answer", {"text": "有未确认的场景变更或技能调用，请先"
                                    "「确认」或「取消」。"})
            return
        spec = self.session.current_spec
        steps = (obj.get("run") or {}).get("steps")
        if steps:
            spec = json.loads(json.dumps(spec))
            spec["run"]["steps"] = int(steps)
        run = runner_mod.run_spec(spec)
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
        # _run 可能有 pending patch/skill 而提前返回（未追加新记录），
        # 此时不足两条，不能盲取 runs[-2]
        if len(self.session.runs) < 2:
            emit("answer", {"text": "对比需要两次运行记录；先「确认」"
                                    "或「取消」待处理变更后再试。"})
            return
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
        # `if target` 会把 revert_to=0（回到版本 0）当 falsy 吞掉
        entry = self.session.revert_to(
            int(target) if target is not None else -1)
        if entry is None:
            emit("answer", {"text": f"版本 {target} 不存在。"})
            return
        emit("applied", {"spec_version": entry["version"],
                         "spec": entry["spec"]})

    # -- 技能调用（能力面，设计 §6） ------------------------------------

    def _resolve_source(self, params: dict, note: str) -> tuple[dict, list]:
        """把 params.source 解析为具体 values（技能本体只收数值）。

        返回 (resolved_params, errors)。source 缺省时自动取最近一次
        成功运行的时序（note 说明选择，用户可下一轮指定）。
        """
        params = dict(params or {})
        if "values" in params or "image" in params:
            return params, []
        source = params.pop("source", None)
        if source is not None and source.get("kind") != "run_series":
            return params, [f"不支持的 source.kind={source.get('kind')!r}"]
        runs = [r for r in self.session.runs if r.get("ok")]
        if source:                                   # 显式引用
            run_id = source.get("run_id")
            run = next((r for r in runs if r["run_id"] == run_id), None)
            if run is None:
                return params, [f"run {run_id} 不存在或未成功"]
            key = source.get("key")
            if key and key not in run.get("series", {}):
                return params, [f"run {run_id} 没有时序 {key}"]
            key = key or _auto_series_key(run)
        elif runs:                                   # 自动选最近成功 run
            run = runs[-1]
            key = _auto_series_key(run)
        else:
            return params, ["没有可用的运行数据——先跑一次仿真，"
                            "或在 params 里直接提供 values/image"]
        series = run.get("series", {})
        if not series or key is None or key not in series:
            return params, ["最近的运行没有可用时序数据，请先跑一次仿真"]
        params["values"] = series[key]
        params["_source_note"] = (f"数据取自 run {run['run_id']} 的时序 "
                                  f"{key}（{len(series[key])} 点）")
        return params, []

    def _invoke_skill(self, obj, emit):
        name = obj.get("skill", "")
        skill = self.skills.get(name)
        if skill is None:
            emit("error", {"code": "SKILL_UNKNOWN",
                           "detail": f"技能 {name!r} 不存在，可用："
                                     f"{[s.name for s in self.skills.list_all()]}",
                           "recoverable": True})
            return
        if not skill.available:
            emit("error", {"code": "SKILL_UNAVAILABLE",
                           "detail": f"技能 {name} 缺依赖 "
                                     f"{skill.missing}；安装："
                                     f"{skill.install_hint()}",
                           "recoverable": False})
            return
        params, errors = self._resolve_source(obj.get("params"),
                                              obj.get("note", ""))
        if errors and "values" not in params and "image" not in params:
            emit("error", {"code": "SKILL_BAD_SOURCE",
                           "detail": errors[0], "recoverable": True})
            return
        if skill.param_schema:
            verrs = validate_schema(params, skill.param_schema)
            if verrs:
                emit("error", {"code": "SKILL_BAD_PARAMS",
                               "detail": "; ".join(verrs[:4]),
                               "recoverable": True})
                return
        invocation_id = uuid.uuid4().hex[:8]
        summary = (obj.get("note") or f"调用技能 {name}") + \
                  ("；" + params["_source_note"] if "_source_note" in params else "")
        self.session.pending_skill = {
            "invocation_id": invocation_id, "skill": name,
            "params": params, "summary": summary}
        emit("skill_call", {"invocation_id": invocation_id, "skill": name,
                            "params": params, "summary": summary})
        emit("confirmation", {"kind": "skill", "id": invocation_id,
                              "prompt": f"确认执行技能 {name}？"
                                        f"（回复「确认」或「取消」）"})

    def confirm_skill(self, invocation_id: str, overrides: dict,
                      emit: EventCb) -> bool:
        """REST 确认入口（设计 §8.1 apply 的 kind=skill 分支）。

        支持 param_overrides：用户在确认卡片上改参数后应用。
        返回是否成功进入执行。
        """
        inv = self.session.pending_skill
        if not inv or inv["invocation_id"] != invocation_id:
            emit("error", {"code": "NO_PENDING_SKILL",
                           "detail": "没有匹配的待确认技能调用",
                           "recoverable": True})
            return False
        self._execute_skill(inv, overrides, emit)
        return True

    def _execute_skill(self, inv: dict, overrides: dict, emit: EventCb):
        """确认门之后真正执行：沙箱跑技能 → 产物入库 → 事件回传。"""
        skill = self.skills.get(inv["skill"])
        self.session.pending_skill = None
        if skill is None or not skill.available:     # 确认间隙清单可能变化
            emit("error", {"code": "SKILL_UNAVAILABLE",
                           "detail": f"技能 {inv['skill']} 不可用",
                           "recoverable": True})
            return
        params = {**inv["params"], **(overrides or {})}
        params.pop("_source_note", None)
        store = ArtifactStore(self.session.dir)
        outdir = store.new_outdir(inv["invocation_id"])
        workdir = store.new_workdir(inv["invocation_id"])
        emit("skill_progress", {"invocation_id": inv["invocation_id"],
                                "stage": "running"})
        rec = run_skill(skill, params, outdir, workdir)
        rec.update({"invocation_id": inv["invocation_id"],
                    "skill": skill.name, "params": params})
        if not rec["ok"]:
            # 审计入消息流后按失败语义回传（设计 §6.4）
            self.session.add_message("agent", f"技能失败: {rec['error']}",
                                     meta={"skill": skill.name,
                                           "code": rec["code"]})
            emit("error", {"code": rec["code"], "detail": rec["error"],
                           "recoverable": True})
            self.session.save_skill_run(rec)
            return
        artifacts = store.register(inv["invocation_id"], outdir)
        rec["artifacts"] = [{"artifact_id": a["artifact_id"],
                             "name": a["name"], "kind": a["kind"]}
                            for a in artifacts]
        self.session.save_skill_run(rec)
        self.session.add_message("agent", inv["summary"],
                                 meta={"skill": skill.name,
                                       "invocation_id": inv["invocation_id"]})
        emit("skill_result", {"invocation_id": inv["invocation_id"],
                              "output": rec["output"],
                              "artifacts": rec["artifacts"],
                              "elapsed_s": rec["elapsed_s"]})

    # -- 上下文问答（观测面，设计 §5） ----------------------------------

    def _query_context(self, obj, emit):
        text = obj.get("answer") or context_mod.answer_context(
            obj.get("note", ""), self.skills, self.session)
        emit("answer", {"text": text})


def _auto_series_key(run: dict) -> Optional[str]:
    """自动选一条时序：优先导航距离类（滤波的典型对象），否则最长的一条。"""
    series = run.get("series", {})
    for k in sorted(series):
        if "distance" in k and len(series[k]) >= 12:
            return k
    best = None
    for k, v in sorted(series.items()):
        if len(v) >= 12 and (best is None
                             or len(v) > len(series[best])):
            best = k
    return best
