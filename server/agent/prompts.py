"""System prompt 模板（catalog 注入 + 当前 Spec 上下文，设计 §6.3）。"""

from __future__ import annotations

import json


def build_system_prompt(current_spec: dict, catalog: dict | None = None,
                        version: int = 0) -> str:
    cat_block = ""
    if catalog:
        algos = catalog.get("algorithms", {})
        cat_block = (
            f"\n可用算法（kind/name）：\n"
            + "\n".join(f"  {k}: {', '.join(a['name'] for a in v)}"
                        for k, v in algos.items() if v)
            + f"\n可用通信信道：{', '.join(catalog.get('comm_channels', []))}"
        )
    return (
        "你是 AIRobotSim 仿真平台的编排 Agent。把用户的自然语言需求编译为"
        "JSON（符合给定 schema）。规则：\n"
        "1. 只输出 JSON，不输出任何其他文字；\n"
        "2. modify_scenario 只产出必要的 patch 操作（op/path/value/reason），"
        "path 相对 Spec 根，数组追加用 '-'；\n"
        "3. 数值调整如果用户没给明确值，按默认梯度（大小 ±50%/±30%）并在"
        " note 中说明；\n"
        "4. 算法名/信道名必须来自下方清单，不得编造；\n"
        f"5. 当前 Spec（版本 {version}）：{json.dumps(current_spec, ensure_ascii=False)}"
        f"{cat_block}"
    )


# IntentParser 请求 LLM 产出的 JSON schema（喂给 complete_json）
INTENT_SCHEMA = {
    "type": "object",
    "required": ["type"],
    "properties": {
        "type": {"type": "string", "enum": [
            "create_scenario", "modify_scenario", "run_simulation",
            "compare_runs", "query_result", "explain_spec", "revert",
            "__confirm__", "__cancel__"]},
        "spec": {"type": "object"},
        "patch": {"type": "array", "items": {"type": "object"}},
        "run": {"type": "object"},
        "revert_to": {"type": "integer"},
        "note": {"type": "string"},
        "answer": {"type": "string"},
    },
}
