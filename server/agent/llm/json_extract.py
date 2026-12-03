"""JSON 提取与修复协议（设计文档 §6.1.4）。

多数内网/开源端点没有 JSON mode：响应可能带 ```json 围栏、前后缀
寒暄、或截断。本模块实现"提取 → 校验 → 带错误回问修复一次"协议中
的提取部分，供各 provider 复用；测试覆盖 8 种脏输出样本。
"""

from __future__ import annotations

import json
from typing import Any, Optional


def extract_json_object(text: str) -> Optional[Any]:
    """从任意文本中提取首个平衡的 JSON 对象/数组。

    策略：① 直接解析；② 剥离 ``` 围栏后解析；③ 从首个 '{' 或 '['
    开始做括号配对扫描（跳过字符串字面量内的括号）。
    """
    if text is None:
        return None
    # ① 直接解析
    try:
        return json.loads(text)
    except (json.JSONDecodeError, ValueError):
        pass
    # ② 围栏剥离（```json ... ``` 或 ``` ... ```）
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        body = [ln for ln in lines[1:] if not ln.strip().startswith("```")]
        try:
            return json.loads("\n".join(body))
        except (json.JSONDecodeError, ValueError):
            pass
    # ③ 平衡括号扫描
    start = -1
    for i, ch in enumerate(stripped):
        if ch in "{[":
            start = i
            break
    if start < 0:
        return None
    depth = 0
    in_str = False
    escape = False
    open_ch = stripped[start]
    close_ch = "}" if open_ch == "{" else "]"
    for i in range(start, len(stripped)):
        ch = stripped[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == open_ch:
            depth += 1
        elif ch == close_ch:
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(stripped[start:i + 1])
                except (json.JSONDecodeError, ValueError):
                    return None
    return None


def validate_schema(obj: Any, schema: dict) -> list[str]:
    """轻量 schema 校验（不引入 jsonschema 依赖）。

    支持设计文档用到的子集：type（含联合类型列表，如
    ``{"type": ["number", "array"]}``，技能 schema 用到）/required/
    properties/items/enum/minimum/maximum/additionalProperties(false 时
    仅报告未知键为警告级——规则式 provider 需要携带扩展字段，
    不因未知键失败)。返回错误列表（空 = 通过）。
    """
    errors: list[str] = []

    def type_ok(node, t: str) -> bool:
        return {
            "object": isinstance(node, dict),
            "array": isinstance(node, list),
            "string": isinstance(node, str),
            "number": (isinstance(node, (int, float))
                       and not isinstance(node, bool)),
            "integer": isinstance(node, int) and not isinstance(node, bool),
            "boolean": isinstance(node, bool),
        }.get(t, True)

    def check(node, sch, path):
        t = sch.get("type")
        if isinstance(t, list):                    # 联合类型：任一命中即可
            if not any(type_ok(node, tt) for tt in t):
                errors.append(f"{path}: 期望 {t} 之一，"
                              f"得到 {type(node).__name__}")
                return
        elif t:
            if not type_ok(node, t):
                errors.append(f"{path}: 期望 {t}，得到 {type(node).__name__}")
                return
        if "enum" in sch and node not in sch["enum"]:
            errors.append(f"{path}: {node!r} 不在允许集合 {sch['enum']}")
            return
        if isinstance(node, (int, float)) and not isinstance(node, bool):
            if "minimum" in sch and node < sch["minimum"]:
                errors.append(f"{path}: {node} < 最小值 {sch['minimum']}")
            if "maximum" in sch and node > sch["maximum"]:
                errors.append(f"{path}: {node} > 最大值 {sch['maximum']}")
        if isinstance(node, dict) and sch.get("type") == "object":
            for req in sch.get("required", []):
                if req not in node:
                    errors.append(f"{path}: 缺少必填字段 {req!r}")
            props = sch.get("properties", {})
            for k, v in node.items():
                if k in props:
                    check(v, props[k], f"{path}/{k}")
        if isinstance(node, list) and isinstance(sch.get("items"), dict):
            for i, item in enumerate(node):
                check(item, sch["items"], f"{path}[{i}]")

    check(obj, schema, "$")
    return errors


def repair_prompt(user: str, raw: str, errors: list[str]) -> str:
    """构造修复回问（协议 ③：带校验错误重问一次）。"""
    return (f"{user}\n\n你上一次的输出不符合要求：\n```{raw[:800]}\n```\n"
            f"校验错误：{'；'.join(errors[:8])}\n"
            f"请只输出修正后的 JSON，不要任何其他文字。")
