"""SpecStore：会话版本链与消息持久化（JSONL，设计 §8 持久化）。"""

from __future__ import annotations

import json
import os
import time
import uuid
from typing import Optional

from . import spec as spec_mod

DATA_ROOT = os.environ.get(
    "AGENT_DATA_ROOT",
    os.path.join(os.path.dirname(__file__), "..", "data", "agent_sessions"))


class AgentSession:
    """一个对话编排会话：版本链 + 消息流 + pending patch + 运行历史。"""

    def __init__(self, session_id: str, data_root: str = DATA_ROOT):
        self.id = session_id
        self.dir = os.path.join(data_root, session_id)
        os.makedirs(self.dir, exist_ok=True)
        os.makedirs(os.path.join(self.dir, "runs"), exist_ok=True)
        self.spec_chain: list[dict] = []      # [{version, spec, patch, msg}]
        self.messages: list[dict] = []
        self.pending_patch: Optional[dict] = None   # {patch_id, ops, base_version}
        self.runs: list[dict] = []            # [{run_id, spec_version, ...}]
        self._load()

    # -- 持久化 ----------------------------------------------------------

    @property
    def _chain_path(self) -> str:
        return os.path.join(self.dir, "spec_chain.jsonl")

    @property
    def _msg_path(self) -> str:
        return os.path.join(self.dir, "messages.jsonl")

    def _load(self):
        if os.path.exists(self._chain_path):
            with open(self._chain_path) as f:
                self.spec_chain = [json.loads(ln) for ln in f if ln.strip()]
        if os.path.exists(self._msg_path):
            with open(self._msg_path) as f:
                self.messages = [json.loads(ln) for ln in f if ln.strip()]
        runs_dir = os.path.join(self.dir, "runs")
        if os.path.isdir(runs_dir):
            for fn in sorted(os.listdir(runs_dir)):
                if fn.endswith(".json"):
                    with open(os.path.join(runs_dir, fn)) as f:
                        self.runs.append(json.load(f))

    def _append(self, path: str, obj: dict):
        with open(path, "a") as f:
            f.write(json.dumps(obj, ensure_ascii=False) + "\n")

    # -- 版本链操作 --------------------------------------------------------

    @property
    def current_spec(self) -> dict:
        if not self.spec_chain:
            v0 = spec_mod.bump_version(spec_mod.empty_spec(), 0)
            self.spec_chain.append({"version": 0, "spec": v0,
                                    "patch": None, "msg": "初始空场景"})
            self._append(self._chain_path, self.spec_chain[0])
        return self.spec_chain[-1]["spec"]

    @property
    def version(self) -> int:
        return self.current_spec.get("spec_version", 0)

    def commit(self, spec: dict, patch: Optional[list],
               msg: str) -> dict:
        entry = {"version": len(self.spec_chain), "spec": spec,
                 "patch": patch, "msg": msg, "ts": time.time()}
        self.spec_chain.append(entry)
        self._append(self._chain_path, entry)
        return entry

    def revert_to(self, target: int) -> Optional[dict]:
        """回滚：把目标版本作为新版本追加（版本链不删历史）。"""
        if target < 0:
            target = len(self.spec_chain) + target
        if not 0 <= target < len(self.spec_chain):
            return None
        old = self.spec_chain[target]["spec"]
        spec = spec_mod.bump_version(old, len(self.spec_chain))
        return self.commit(spec, None,
                           f"回滚到版本 {target} 的内容")

    def add_message(self, role: str, content: str, meta: Optional[dict] = None):
        msg = {"role": role, "content": content,
               "ts": time.time(), **(meta or {})}
        self.messages.append(msg)
        self._append(self._msg_path, msg)
        return msg

    def save_run(self, run: dict):
        self.runs.append(run)
        with open(os.path.join(self.dir, "runs",
                               f"{run['run_id']}.json"), "w") as f:
            json.dump(run, f, ensure_ascii=False, indent=1)


_SESSIONS: dict[str, AgentSession] = {}


def get_session(session_id: Optional[str] = None) -> AgentSession:
    if session_id is None:
        session_id = uuid.uuid4().hex[:12]
    if session_id not in _SESSIONS:
        _SESSIONS[session_id] = AgentSession(session_id)
    return _SESSIONS[session_id]


def list_sessions() -> list[dict]:
    out = []
    if os.path.isdir(DATA_ROOT):
        for sid in sorted(os.listdir(DATA_ROOT)):
            s = get_session(sid)
            out.append({"session_id": sid, "version": s.version,
                        "n_messages": len(s.messages),
                        "n_runs": len(s.runs)})
    return out
