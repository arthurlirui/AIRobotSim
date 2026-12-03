"""/api/agent/* REST + SSE 路由（设计 §5.1/5.2）。"""

from __future__ import annotations

import asyncio
import json
import os
from typing import Optional

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .llm.json_extract import validate_schema
from .llm.openai_compat import build_providers, load_llm_config
from .llm.router import LlmRouter
from . import context as context_mod
from .service import AgentOrchestrator
from .skills.registry import get_default_registry
from .store import get_session, list_sessions
from .skills.artifacts import ArtifactStore

router = APIRouter(prefix="/api/agent")

_llm_router: Optional[LlmRouter] = None


def _get_llm_router() -> LlmRouter:
    global _llm_router
    if _llm_router is None:
        _llm_router = LlmRouter(build_providers(load_llm_config()))
    return _llm_router


def _catalog() -> dict:
    """复用主应用的 catalog（避免循环导入，惰性取）。"""
    from server.app import get_catalog
    return get_catalog()


def _sse(events: list[tuple[str, dict]]) -> StreamingResponse:
    def gen():
        for name, data in events:
            yield f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
    return StreamingResponse(gen(), media_type="text/event-stream")


# -- 会话 -----------------------------------------------------------------

class CreateSessionRequest(BaseModel):
    spec: Optional[dict] = None


@router.post("/sessions")
def create_session(req: CreateSessionRequest = None):
    s = get_session()
    if req and req.spec:
        from . import spec as spec_mod
        new = spec_mod.bump_version(req.spec, 1)
        errors = spec_mod.validate(new)
        if errors:
            return {"error": "spec 校验失败: " + "; ".join(errors[:6])}
        s.commit(new, None, "会话初始化（携带 Spec）")
    return {"session_id": s.id, "spec_version": s.version}


@router.get("/sessions")
def get_sessions():
    return {"sessions": list_sessions()}


@router.get("/sessions/{sid}")
def get_session_info(sid: str):
    s = get_session(sid)
    return {"session_id": s.id, "spec_version": s.version,
            "n_messages": len(s.messages), "n_runs": len(s.runs),
            "pending_patch": bool(s.pending_patch)}


# -- 消息（SSE 事件流） -----------------------------------------------------

class MessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


@router.post("/sessions/{sid}/messages")
def post_message(sid: str, req: MessageRequest):
    """发送用户消息；同步执行编排并按序回放 SSE 事件。

    v0.1 用"收集后回放"而非真流式——编排器本身是纯 CPU 快路径
    （规则式 <10ms；LLM 的等待期事件在完整事件序列里）。真正的
    边生成边推送留给 v0.2（asyncio 任务 + asyncio.Queue）。
    """
    s = get_session(sid)
    events: list[tuple[str, dict]] = []

    def emit(name: str, data: dict):
        events.append((name, data))

    orch = AgentOrchestrator(s, _get_llm_router(), _catalog())
    orch.handle(req.text, emit)
    return _sse(events)


# -- Spec 版本链 -------------------------------------------------------------

@router.get("/sessions/{sid}/spec")
def get_spec(sid: str, version: Optional[int] = None):
    s = get_session(sid)
    if version is None:
        return {"version": s.version, "spec": s.current_spec,
                "chain": [{"version": e["version"], "msg": e["msg"]}
                          for e in s.spec_chain]}
    if not 0 <= version < len(s.spec_chain):
        return {"error": f"版本 {version} 不存在"}
    return {"version": version, "spec": s.spec_chain[version]["spec"]}


class SpecEditRequest(BaseModel):
    """前端表单直接编辑（跳过对话，同样产出新版本，设计 §5.1）。"""

    spec: dict


@router.patch("/sessions/{sid}/spec")
def patch_spec(sid: str, req: SpecEditRequest):
    from . import spec as spec_mod
    s = get_session(sid)
    new = spec_mod.bump_version(req.spec, s.version + 1)
    errors = spec_mod.validate(new)
    if errors:
        return {"error": "spec 校验失败: " + "; ".join(errors[:6])}
    entry = s.commit(new, None, "表单编辑")
    return {"spec_version": entry["version"]}


class ApplyRequest(BaseModel):
    """确认门 HTTP 入口（设计 §8.2）。kind=skill 时可用 param_overrides。"""

    patch_id: Optional[str] = None
    kind: str = "patch"                  # patch | skill
    invocation_id: Optional[str] = None
    param_overrides: dict = Field(default_factory=dict)


@router.post("/sessions/{sid}/apply")
def apply_patch(sid: str, req: ApplyRequest):
    s = get_session(sid)
    events: list[tuple[str, dict]] = []
    orch = AgentOrchestrator(s, _get_llm_router(), {},
                             get_default_registry())

    def emit(n, d):
        events.append((n, d))

    if req.kind == "skill" or req.invocation_id:
        if not orch.confirm_skill(req.invocation_id or "",
                                  req.param_overrides, emit):
            err = next((d for n, d in events if n == "error"), {})
            return {"error": err.get("detail", "确认失败")}
        result = next((d for n, d in events if n == "skill_result"), None)
        if result is None:
            err = next((d for n, d in events if n == "error"), {})
            return {"error": err.get("detail", "技能执行失败")}
        return {"applied": True, **result}

    pending = s.pending_patch
    if not pending or (req.patch_id and pending["patch_id"] != req.patch_id):
        return {"error": "没有匹配的待确认 patch"}
    orch.handle("确认", emit)
    applied = [d for n, d in events if n == "applied"]
    if not applied:
        err = next((d for n, d in events if n == "error"), {})
        return {"error": err.get("detail", "应用失败")}
    return {"applied": True, **applied[0]}


@router.post("/sessions/{sid}/revert/{version}")
def revert(sid: str, version: int):
    s = get_session(sid)
    entry = s.revert_to(version)
    if entry is None:
        return {"error": f"版本 {version} 不存在"}
    return {"applied": True, "spec_version": entry["version"],
            "spec": entry["spec"]}


# -- 运行 --------------------------------------------------------------------

@router.post("/sessions/{sid}/run")
def run(sid: str):
    """按当前 Spec 运行（Agent 的 run 意图最终也走这里）。"""
    from . import runner as runner_mod
    s = get_session(sid)
    if s.pending_patch:
        return {"error": "存在未确认的场景变更，请先确认或取消"}
    run = runner_mod.run_spec(s.current_spec)
    s.save_run(run)
    if not run["ok"]:
        return {"error": run["error"]}
    return {"run_id": run["run_id"], "spec_version": run["spec_version"],
            "metrics": run["metrics"], "wall_time_sec": run["wall_time_sec"]}


@router.get("/sessions/{sid}/runs")
def list_runs(sid: str):
    s = get_session(sid)
    return {"runs": [{"run_id": r["run_id"], "ok": r["ok"],
                      "spec_version": r["spec_version"],
                      "wall_time_sec": r["wall_time_sec"]}
                     for r in s.runs]}


@router.get("/sessions/{sid}/runs/{run_id}")
def get_run(sid: str, run_id: str):
    for r in get_session(sid).runs:
        if r["run_id"] == run_id:
            return r
    return {"error": f"run {run_id} 不存在"}


@router.get("/sessions/{sid}/runs/{run_id}/compare")
def compare_run(sid: str, run_id: str, with_: str):
    from . import runner as runner_mod
    runs = {r["run_id"]: r for r in get_session(sid).runs}
    if run_id not in runs or with_ not in runs:
        return {"error": "run_id 不存在"}
    if not (runs[run_id]["ok"] and runs[with_]["ok"]):
        return {"error": "参与对比的运行至少一次失败"}
    return runner_mod.compare_runs(runs[run_id], runs[with_])


# -- 技能（能力面，设计 §8.1） --------------------------------------------------

@router.get("/skills")
def list_skills():
    reg = get_default_registry()
    reg.refresh()                       # mtime 热重载（设计 §6.3）
    return {"skills": reg.list_summaries()}


@router.get("/skills/{name}")
def skill_detail(name: str):
    reg = get_default_registry()
    skill = reg.get(name)
    if skill is None:
        return {"error": f"技能 {name!r} 不存在",
                "available": [s.name for s in reg.list_all()]}
    return skill.detail()


class DryrunRequest(BaseModel):
    """参数试算：只解析 source + 校验 schema，不执行（设计 §8.1）。"""

    params: dict = Field(default_factory=dict)


@router.post("/sessions/{sid}/skills/{name}/dryrun")
def skill_dryrun(sid: str, name: str, req: DryrunRequest):
    s = get_session(sid)
    orch = AgentOrchestrator(s, _get_llm_router(), {},
                             get_default_registry())
    skill = orch.skills.get(name)
    if skill is None:
        return {"error": f"技能 {name!r} 不存在"}
    if not skill.available:
        return {"error": f"技能 {name} 缺依赖 {skill.missing}",
                "install_hint": skill.install_hint()}
    params, errors = orch._resolve_source(req.params, "")
    verrs = (validate_schema(params, skill.param_schema)
             if skill.param_schema else [])
    # 长数组只回预览（resolved values 可能是几千点）
    preview = {k: ({"n": len(v), "head": v[:5]} if k == "values" else v)
               for k, v in params.items()}
    return {"skill": name, "resolved_params": preview,
            "errors": errors + verrs,
            "executable": not errors and not verrs}


@router.get("/sessions/{sid}/artifacts/{artifact_id}")
def get_artifact(sid: str, artifact_id: str):
    s = get_session(sid)
    art = ArtifactStore(s.dir).get(artifact_id)
    if art is None or not os.path.exists(art["path"]):
        return {"error": f"产物 {artifact_id} 不存在"}
    from fastapi.responses import FileResponse
    return FileResponse(art["path"], filename=art["name"])


@router.get("/sessions/{sid}/skills")
def list_session_skill_runs(sid: str):
    s = get_session(sid)
    return {"skill_runs": [{k: r.get(k) for k in
                            ("invocation_id", "skill", "ok", "code",
                             "elapsed_s", "artifacts")}
                           for r in s.skill_runs]}


# -- 观测面 Context（只读，设计 §5.1） -------------------------------------------

@router.get("/context")
def get_context(sid: Optional[str] = None):
    s = get_session(sid) if sid else None
    return context_mod.snapshot(get_default_registry(), s,
                                lambda: _get_llm_router().status())


@router.get("/context/{source}")
def get_context_source(source: str, sid: Optional[str] = None):
    reg = get_default_registry()
    if source == "software":
        return context_mod.software(reg)
    if source == "user":
        if sid:
            return context_mod.user(get_session(sid))
        from .store import DATA_ROOT
        return {"user": "local-user",
                "sessions": list_sessions()[:20],
                "note": f"携带 ?sid= 可附当前会话详情（{DATA_ROOT}）"}
    if source == "backend":
        return context_mod.backend(lambda: _get_llm_router().status())
    return {"error": f"未知源 {source!r}，可用：software/user/backend"}


# -- LLM 运维（设计 §6.1.6） ---------------------------------------------------

@router.get("/llm/status")
def llm_status():
    return _get_llm_router().status()


@router.post("/llm/probe")
def llm_probe():
    return _get_llm_router().status(force=True)
