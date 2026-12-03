"""观测面 ContextProvider：软件/用户/后端三源只读聚合（设计 §5）。

全部为只读快照：数据来自现有模块的内存状态与落盘文件，无副作用、
不要求各模块改造。psutil 为可选依赖（缺失时退化为 resource 内置
信息）；用户身份 v0.1 单用户（local-user），设计 §5.2 的脱敏策略
在多用户接入时生效。
"""

from __future__ import annotations

import os
import platform
import sys
from typing import Callable, Optional

from .skills.registry import SkillRegistry

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__),
                                          "..", ".."))

# 注入 LLM / 回答前对每源的预算裁剪上限（设计 §5.2 token 预算）
_MAX_SESSIONS = 20


def software(skills: SkillRegistry) -> dict:
    """平台版本、模块健康与技能/依赖可用性。"""
    version = "unknown"
    vpath = os.path.join(_REPO_ROOT, "VERSION")
    if os.path.exists(vpath):
        with open(vpath) as f:
            version = f.read().strip()
    summaries = skills.list_summaries()
    return {
        "platform_version": version,
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "n_skills": len(summaries),
        "skills_available": [s["name"] for s in summaries
                             if s["available"]],
        "skills_unavailable": {s["name"]: s["missing"]
                               for s in summaries
                               if not s["available"]},
    }


def user(session) -> dict:
    """当前用户与会话概览（v0.1 单用户，ID 不哈希——接入多用户后改）。"""
    from . import store as store_mod
    sessions = store_mod.list_sessions()[:_MAX_SESSIONS]
    return {
        "user": "local-user",
        "n_sessions": len(sessions),
        "sessions": sessions,
        "current_session": {
            "session_id": session.id,
            "spec_version": session.version,
            "n_messages": len(session.messages),
            "n_runs": len(session.runs),
            "n_skill_runs": len(session.skill_runs),
        },
    }


def backend(llm_status_fn: Optional[Callable[[], dict]] = None) -> dict:
    """后端运行状态：资源占用、运行/技能调用计数、LLM 健康。"""
    out: dict = {"cpu_percent": None, "mem_percent": None,
                 "mem_used_mb": None, "n_processes": None}
    try:
        import psutil
        vm = psutil.virtual_memory()
        out.update({
            "cpu_percent": psutil.cpu_percent(interval=None),
            "mem_percent": vm.percent,
            "mem_used_mb": round(vm.used / 1024 / 1024),
            "n_processes": len(psutil.pids()),
        })
    except ImportError:
        try:
            import resource
            out["mem_used_mb"] = round(
                resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
        except (ImportError, OSError):
            pass
    if llm_status_fn is not None:
        try:
            out["llm"] = llm_status_fn()
        except Exception:                        # noqa: BLE001
            out["llm"] = None                    # 观测面不因探测失败中断
    return out


def snapshot(skills: SkillRegistry, session=None,
             llm_status_fn: Optional[Callable[[], dict]] = None) -> dict:
    """三源聚合快照（`GET /api/agent/context` 的载荷）。"""
    return {"software": software(skills),
            "user": user(session) if session is not None else None,
            "backend": backend(llm_status_fn)}


def answer_context(question: str, skills: SkillRegistry,
                   session) -> str:
    """query_context 意图的 v0.1 实现：关键词映射到快照的结构化回答。

    与 query_result 同一套"编译问题 → 确定性代码查快照"模式，
    不做通用 RAG（设计 §5.3）。
    """
    if any(k in question for k in ("技能", "能用什么", "能用哪些")):
        summaries = skills.list_summaries()
        if not summaries:
            return "平台还没有注册任何技能。"
        lines = [f"  {s['name']}——{s['description']}"
                 + ("" if s["available"]
                    else f"（不可用，缺 {'/'.join(s['missing'])}）")
                 for s in summaries]
        return f"当前注册 {len(summaries)} 个技能：\n" + "\n".join(lines)
    if any(k in question for k in ("后端", "状态", "谁在跑", "负载")):
        b = backend()
        parts = []
        if b["cpu_percent"] is not None:
            parts.append(f"CPU {b['cpu_percent']}%")
        if b["mem_percent"] is not None:
            parts.append(f"内存 {b['mem_percent']}%（{b['mem_used_mb']} MB）")
        runs_total = len(getattr(session, "runs", []))
        parts.append(f"本会话已运行 {runs_total} 次仿真")
        llm = b.get("llm") or {}
        if llm.get("active_provider"):
            parts.append(f"LLM provider {llm['active_provider']}")
        return "后端状态：" + "，".join(parts) + "。"
    sw = software(skills)
    return (f"平台 v{sw['platform_version']}（Python {sw['python']}），"
            f"注册技能 {sw['n_skills']} 个"
            f"（可用 {len(sw['skills_available'])} 个）。"
            f"可以问：能用哪些技能、后端状态。")
