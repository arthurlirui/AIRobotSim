"""ScenarioSpec：校验、patch 应用、simlab Scenario 翻译（设计 §4）。

Spec 与 `simlab/scenario.py` 的 Scenario.from_dict 字段兼容；
`robots[].role` / `spec_version` 为编排层扩展字段，翻译时剥离。
"""

from __future__ import annotations

import copy
from typing import Any, Optional

# 护栏边界（设计 §6.2）
BOUNDS = {
    "robots": (0, 200),
    "steps": (1, 5000),
    "env_size": (2.0, 500.0),
    "n_obstacles": (0, 200),
    "max_speed": (0.1, 50.0),
}

ROBOT_TYPES = {"wheeled", "uav", "vehicle"}


def algorithm_kinds() -> set[str]:
    """从 simlab 注册表取实际注册的算法类别。

    /api/catalog 与 prompts 注入给 LLM 的清单来自同一注册表——
    spec 校验若硬编码旧集合（曾漏掉 driving），LLM 按目录选择
    就会撞 SPEC_INVALID。懒加载以避免 import 顺序依赖。
    """
    import algorithms  # noqa: F401  — 触发全部内置算法注册
    from simlab.registry import registry
    return {k for k, _ in registry.list()}


def known_channels() -> set[str]:
    """/api/catalog 同源的信道名单（comm.channel 注册表 + 别名）。"""
    from comm.channel import known_channel_names
    return known_channel_names()


def empty_spec() -> dict:
    return {"spec_version": 0, "name": "untitled",
            "env": {"type": "procedural", "size": 30.0, "n_obstacles": 6},
            "robots": [], "algorithms": [], "comm": None,
            "run": {"steps": 200, "dt": 0.1, "seed": 7}}


def validate(spec: dict) -> list[str]:
    """字段路径级校验，返回错误列表（空 = 通过）。"""
    errors: list[str] = []

    def _int_in(v, lo, hi, path):
        if not isinstance(v, int) or isinstance(v, bool):
            errors.append(f"{path}: 需要整数")
        elif not lo <= v <= hi:
            errors.append(f"{path}: {v} 超出 [{lo}, {hi}]")

    if not isinstance(spec.get("name"), str):
        errors.append("/name: 需要字符串")
    env = spec.get("env", {})
    if env.get("type", "procedural") != "procedural":
        errors.append("/env/type: v0.1 仅支持 procedural")
    size = env.get("size", 30.0)
    if not isinstance(size, (int, float)) or \
            not BOUNDS["env_size"][0] <= size <= BOUNDS["env_size"][1]:
        errors.append(f"/env/size: {size} 超出 {BOUNDS['env_size']}")
    _int_in(env.get("n_obstacles", 6), *BOUNDS["n_obstacles"], "/env/n_obstacles")

    robots = spec.get("robots", [])
    if len(robots) > BOUNDS["robots"][1]:
        errors.append(f"/robots: 数量 {len(robots)} 超出上限")
    seen_ids: set[str] = set()
    for i, r in enumerate(robots):
        rid = r.get("id")
        if not rid:
            errors.append(f"/robots/{i}: 缺少 id")
        elif rid in seen_ids:
            errors.append(f"/robots/{i}: id {rid} 重复")
        else:
            seen_ids.add(rid)
        if r.get("type", "wheeled") not in ROBOT_TYPES:
            errors.append(f"/robots/{i}/type: {r.get('type')!r} 未知"
                          f"（可选 {sorted(ROBOT_TYPES)}）")
        pos = r.get("position", [0, 0, 0])
        if not isinstance(pos, list) or len(pos) != 3:
            errors.append(f"/robots/{i}/position: 需要 [x, y, z]")
        ms = r.get("max_speed", 1.5)
        if not isinstance(ms, (int, float)) or \
                not BOUNDS["max_speed"][0] <= ms <= BOUNDS["max_speed"][1]:
            errors.append(f"/robots/{i}/max_speed: {ms} 超出 "
                          f"{BOUNDS['max_speed']}")

    for i, a in enumerate(spec.get("algorithms", [])):
        kinds = algorithm_kinds()
        if a.get("kind") not in kinds:
            errors.append(f"/algorithms/{i}/kind: {a.get('kind')!r} 未知"
                          f"（可选 {sorted(kinds)}）")
        if not a.get("name"):
            errors.append(f"/algorithms/{i}/name: 缺少算法名")
        rid = a.get("config", {}).get("robot_id")
        if rid is not None and rid not in seen_ids:
            errors.append(f"/algorithms/{i}/config/robot_id: {rid} 不存在的"
                          f"机器人 id")
        ids = a.get("config", {}).get("robot_ids")
        if isinstance(ids, list):
            for j, x in enumerate(ids):
                if x not in seen_ids:
                    errors.append(f"/algorithms/{i}/config/robot_ids/{j}: "
                                  f"{x} 不存在的机器人 id")

    comm = spec.get("comm")
    if comm:
        channels = known_channels()
        if comm.get("channel") not in channels:
            errors.append(f"/comm/channel: {comm.get('channel')!r} 未知"
                          f"（可选 {sorted(channels)}）")
    run = spec.get("run", {})
    _int_in(run.get("steps", 200), *BOUNDS["steps"], "/run/steps")
    if "seed" not in run:
        errors.append("/run/seed: 缺少（可复现性要求）")
    return errors


def apply_patch(spec: dict, ops: list[dict]) -> tuple[dict, list[str]]:
    """应用 RFC-6902 子集（replace/add/remove，路径仅支持数组尾部 '-'）。

    返回 (新 spec 深拷贝, 错误列表)；出错时不部分应用（原子性）。
    """
    new = copy.deepcopy(spec)
    errors: list[str] = []

    def resolve(path: str, create: bool = False):
        """返回 (父容器, 键)。"""
        parts = [p for p in path.strip("/").split("/") if p]
        node = new
        for p in parts[:-1]:
            if isinstance(node, list):
                try:
                    node = node[int(p)]
                except (ValueError, IndexError):
                    raise KeyError(path)
            elif isinstance(node, dict):
                if p not in node and create:
                    node[p] = {}
                if p not in node:
                    raise KeyError(path)
                node = node[p]
            else:
                raise KeyError(path)
        return node, parts[-1] if parts else ""

    for i, op in enumerate(ops):
        path = op.get("path", "")
        try:
            parent, key = resolve(path)
            kind = op["op"]
            if kind == "replace":
                if isinstance(parent, list):
                    parent[int(key)] = op["value"]
                else:
                    if key not in parent:
                        raise KeyError(path)
                    parent[key] = op["value"]
            elif kind == "add":
                if key == "-":
                    if not isinstance(parent, list):
                        raise KeyError(path)
                    parent.append(op["value"])
                elif isinstance(parent, list):
                    parent.insert(int(key), op["value"])
                else:
                    parent[key] = op["value"]
            elif kind == "remove":
                if isinstance(parent, list):
                    parent.pop(int(key))
                else:
                    if key not in parent:
                        raise KeyError(path)
                    del parent[key]
            else:
                errors.append(f"ops[{i}]: 不支持的 op {kind!r}")
        except (KeyError, ValueError, IndexError) as exc:
            errors.append(f"ops[{i}] {path}: 路径无效（{exc}）")
    if errors:
        return copy.deepcopy(spec), errors
    return new, []


def to_scenario_config(spec: dict) -> dict:
    """Spec → `Scenario.from_dict` 配置（role/spec_version 剥离）。"""
    robots = []
    for r in spec.get("robots", []):
        robots.append({"name": r["id"], "type": r.get("type", "wheeled"),
                       "position": list(r.get("position", [0, 0, 0])),
                       "max_speed": r.get("max_speed", 1.5)})
    algorithms = [{"kind": a["kind"], "name": a["name"],
                   "config": copy.deepcopy(a.get("config", {}))}
                  for a in spec.get("algorithms", [])]
    cfg: dict[str, Any] = {
        "env": {"procedural": {"n_obstacles": spec["env"].get("n_obstacles", 6),
                               "size": spec["env"].get("size", 30.0)}},
        "robots": robots,
        "algorithms": algorithms,
        "steps": spec.get("run", {}).get("steps", 200),
    }
    run = spec.get("run", {})
    if "dt" in run:
        cfg["world"] = {"dt": run["dt"]}
    comm = spec.get("comm")
    if comm:
        params = comm.get("params", {})
        cfg["comm"] = {"channel": comm["channel"], **params}
    return cfg


def bump_version(spec: dict, version: int) -> dict:
    out = copy.deepcopy(spec)
    out["spec_version"] = version
    return out
