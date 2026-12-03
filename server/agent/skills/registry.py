"""SkillRegistry：技能清单扫描、依赖探测与热重载（设计 §6.2/6.3）。

技能 = 一个目录：``SKILL.md``（frontmatter 清单 + Markdown 说明）+
``run.py``（CLI 执行体）+ 可选 ``param.schema.json`` / ``output.schema.json``。

frontmatter 用自写解析器（**不依赖 pyyaml**——carla 运行环境没有它），
支持设计 §6.2 用到的子集：标量、流式列表 ``[a, b]``、行内 JSON 对象。
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import time
from dataclasses import dataclass, field
from typing import Optional

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..",
                                          "..", ".."))
PLATFORM_SKILLS_DIR = os.environ.get(
    "AGENT_SKILLS_DIR", os.path.join(_REPO_ROOT, "skills"))
USER_SKILLS_DIR = os.environ.get(
    "AGENT_USER_SKILLS_DIR",
    os.path.join(_REPO_ROOT, "server", "data", "skills"))


# ---------------------------------------------------------------------------
# frontmatter 解析（SKILL.md 约定子集，无 yaml 依赖）
# ---------------------------------------------------------------------------

def parse_frontmatter(text: str) -> tuple[dict, str]:
    """返回 (frontmatter dict, Markdown 正文)。

    只支持设计 §6.2 的清单子集；解析不了的行跳过（人类可读优先，
    注册表以能读到的字段为准，缺 name 回退目录名）。
    """
    if not text.startswith("---"):
        return {}, text
    parts = text.split("---", 2)
    if len(parts) < 3:
        return {}, text
    meta: dict = {}
    for line in parts[1].strip().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        m = re.match(r"^([A-Za-z_][\w]*)\s*:\s*(.*)$", line.strip())
        if not m:
            continue
        key, raw = m.group(1), m.group(2).strip()
        meta[key] = _parse_value(raw)
    return meta, parts[2].strip()


def _parse_value(raw: str):
    if raw.startswith("[") and raw.endswith("]"):
        body = raw[1:-1].strip()
        if not body:
            return []
        return [v.strip().strip("\"'") for v in body.split(",")]
    if raw.startswith("{") and raw.endswith("}"):
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw
    if raw in ("true", "false"):
        return raw == "true"
    try:
        return int(raw)
    except ValueError:
        pass
    try:
        return float(raw)
    except ValueError:
        pass
    return raw.strip("\"'")


def _load_json(path: str) -> Optional[dict]:
    if not os.path.exists(path):
        return None
    try:
        with open(path) as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return None


# ---------------------------------------------------------------------------
# Skill / SkillRegistry
# ---------------------------------------------------------------------------

@dataclass
class Skill:
    """一个已注册技能（available=False 表示依赖缺失，仅不可调用）。"""

    name: str
    dir: str
    entry: str
    description: str = ""
    body: str = ""                      # SKILL.md 正文（渐进披露）
    triggers: list = field(default_factory=list)
    requires: list = field(default_factory=list)
    optional_requires: list = field(default_factory=list)
    timeout_s: int = 60
    network: bool = False
    source: str = "platform"            # platform | user
    param_schema: Optional[dict] = None
    output_schema: Optional[dict] = None
    available: bool = True
    missing: list = field(default_factory=list)

    def install_hint(self) -> str:
        return "pip install " + " ".join(self.missing)

    def summary(self) -> dict:
        return {"name": self.name, "description": self.description,
                "triggers": self.triggers, "available": self.available,
                "missing": self.missing, "source": self.source,
                "timeout_s": self.timeout_s}

    def detail(self) -> dict:
        return {**self.summary(),
                "requires": self.requires,
                "optional_requires": self.optional_requires,
                "network": self.network,
                "param_schema": self.param_schema,
                "output_schema": self.output_schema,
                "install_hint": self.install_hint() if self.missing else "",
                "body": self.body}


class SkillRegistry:
    """扫描平台 + 用户技能目录；mtime 热重载（设计 §6.3 注册步）。"""

    def __init__(self, dirs: Optional[list] = None):
        # dirs: [(path, source)]，平台目录优先（同名技能平台版生效）
        self.dirs = dirs or [(PLATFORM_SKILLS_DIR, "platform"),
                             (USER_SKILLS_DIR, "user")]
        self._skills: dict[str, Skill] = {}
        self._scanned_at: dict[str, float] = {}
        self.scan()

    # -- 扫描 ------------------------------------------------------------

    def scan(self) -> None:
        skills: dict[str, Skill] = {}
        for d, source in self.dirs:
            if not os.path.isdir(d):
                continue
            self._scanned_at[d] = time.time()
            for name in sorted(os.listdir(d)):
                sdir = os.path.join(d, name)
                skill = self._load_skill(sdir, name, source)
                if skill is not None and skill.name not in skills:
                    skills[skill.name] = skill
        self._skills = skills

    def refresh(self) -> None:
        """热重载：任一目录 mtime 变化才重扫（挂载点，供路由调用）。"""
        for d, _ in self.dirs:
            if os.path.isdir(d) and \
                    os.path.getmtime(d) > self._scanned_at.get(d, 0):
                self.scan()
                return

    def _load_skill(self, sdir: str, dirname: str,
                    source: str) -> Optional[Skill]:
        md = os.path.join(sdir, "SKILL.md")
        entry = os.path.join(sdir, "run.py")
        if not (os.path.isfile(md) and os.path.isfile(entry)):
            return None
        try:
            with open(md, encoding="utf-8") as f:
                meta, body = parse_frontmatter(f.read())
        except OSError:
            return None
        requires = [str(r) for r in meta.get("requires", [])]
        optional = [str(r) for r in meta.get("optional_requires", [])]
        missing = [m for m in requires if not _module_available(m)]
        return Skill(
            name=str(meta.get("name", dirname)),
            dir=sdir, entry=entry,
            description=str(meta.get("description", "")),
            body=body,
            triggers=[str(t) for t in meta.get("triggers", [])],
            requires=requires, optional_requires=optional,
            timeout_s=int(meta.get("timeout_s", 60)),
            network=bool(meta.get("network", False)),
            source=source,
            param_schema=_load_json(os.path.join(sdir, "param.schema.json")),
            output_schema=_load_json(os.path.join(sdir, "output.schema.json")),
            available=not missing, missing=missing,
        )

    # -- 查询 ------------------------------------------------------------

    def get(self, name: str) -> Optional[Skill]:
        return self._skills.get(name)

    def list_all(self) -> list[Skill]:
        return sorted(self._skills.values(), key=lambda s: s.name)

    def list_summaries(self) -> list[dict]:
        """注入 LLM 上下文 / 前端清单的精简形态（设计 §5.2 静态注入）。"""
        return [s.summary() for s in self.list_all()]


def _module_available(mod: str) -> bool:
    """依赖探测（设计 §6.3 注册步）：import 名而非 pip 名。

    ``cv2``/``scipy`` 这类 import 名与 pip 名一致的用原名；不一致的
    （如 ``opencv-python`` → ``cv2``）在 SKILL.md 里直接写 import 名。
    """
    try:
        return importlib.util.find_spec(mod) is not None
    except (ImportError, ValueError, ModuleNotFoundError):
        return False


_DEFAULT_REGISTRY: Optional[SkillRegistry] = None


def get_default_registry() -> SkillRegistry:
    global _DEFAULT_REGISTRY
    if _DEFAULT_REGISTRY is None:
        _DEFAULT_REGISTRY = SkillRegistry()
    return _DEFAULT_REGISTRY
