"""ArtifactStore：技能产物落盘 + 元数据索引（设计 §6.3 产物入库步）。

产物按调用隔离：``{session_dir}/artifacts/{invocation_id}/``；
索引追加到 ``{session_dir}/artifacts.jsonl``，供 REST 取回与审计。
"""

from __future__ import annotations

import json
import os
import time
import uuid

_KIND_BY_EXT = {
    ".png": "image", ".jpg": "image", ".svg": "image",
    ".json": "data", ".csv": "data", ".txt": "text", ".npz": "data",
}


class ArtifactStore:
    def __init__(self, session_dir: str):
        self.dir = os.path.join(session_dir, "artifacts")
        self._index_path = os.path.join(session_dir, "artifacts.jsonl")
        os.makedirs(self.dir, exist_ok=True)

    # -- 产物登记 --------------------------------------------------------

    def new_outdir(self, invocation_id: str) -> str:
        outdir = os.path.join(self.dir, invocation_id)
        os.makedirs(outdir, exist_ok=True)
        return outdir

    def new_workdir(self, invocation_id: str) -> str:
        workdir = os.path.join(self.dir, invocation_id, "work")
        os.makedirs(workdir, exist_ok=True)
        return workdir

    def register(self, invocation_id: str, outdir: str) -> list[dict]:
        """扫描产物目录，登记全部文件，返回产物元数据列表。"""
        artifacts = []
        for root, _, files in os.walk(outdir):
            if root.startswith(os.path.join(outdir, "work")):
                continue                     # 工作目录不算产物
            for fn in sorted(files):
                path = os.path.join(root, fn)
                rel = os.path.relpath(path, outdir)
                artifacts.append({
                    "artifact_id": uuid.uuid4().hex[:10],
                    "invocation_id": invocation_id,
                    "name": rel,
                    "kind": _KIND_BY_EXT.get(os.path.splitext(fn)[1].lower(),
                                             "file"),
                    "path": path,
                    "size": os.path.getsize(path),
                    "ts": time.time(),
                })
        with open(self._index_path, "a") as f:
            for a in artifacts:
                f.write(json.dumps(a, ensure_ascii=False) + "\n")
        return artifacts

    def get(self, artifact_id: str) -> dict | None:
        """按 id 查产物元数据（读索引尾部，最近的最先命中）。"""
        if not os.path.exists(self._index_path):
            return None
        with open(self._index_path) as f:
            lines = f.readlines()
        for line in reversed(lines):
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if obj.get("artifact_id") == artifact_id:
                return obj
        return None
