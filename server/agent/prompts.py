"""System prompt 模板（catalog 注入 + 当前 Spec 上下文，设计 §6.3）。"""

from __future__ import annotations

import json


def build_system_prompt(current_spec: dict, catalog: dict | None = None,
                        version: int = 0,
                        skills: list[dict] | None = None) -> str:
    cat_block = ""
    if catalog:
        algos = catalog.get("algorithms", {})
        cat_block = (
            f"\n可用算法（kind/name）：\n"
            + "\n".join(f"  {k}: {', '.join(a['name'] for a in v)}"
                        for k, v in algos.items() if v)
            + f"\n可用通信信道：{', '.join(catalog.get('comm_channels', []))}"
        )
    skill_block = ""
    if skills:
        # 可用技能清单（设计 §5.2 静态注入）：name｜触发词｜可用性。
        # 规则式 provider 从这里做通用触发词匹配（rule_based._skills_of）。
        skill_block = "\n可用技能（name｜触发词｜状态）：\n" + "\n".join(
            f"  {s['name']}｜{','.join(s['triggers'])}"
            f"｜{'可用' if s['available'] else '不可用（缺 ' + ','.join(s['missing']) + '）'}"
            for s in skills if s.get("triggers"))
    return (
        "你是 AIRobotSim 仿真平台的编排 Agent。把用户的自然语言需求编译为"
        "JSON（符合给定 schema）。规则：\n"
        "1. 只输出 JSON，不输出任何其他文字；\n"
        "2. modify_scenario 只产出必要的 patch 操作（op/path/value/reason），"
        "path 相对 Spec 根，数组追加用 '-'；\n"
        "3. 数值调整如果用户没给明确值，按默认梯度（大小 ±50%/±30%）并在"
        " note 中说明；\n"
        "4. 算法名/信道名必须来自下方清单，不得编造；\n"
        "5. 用户要算法处理（滤波/轮廓检测/轨迹处理等界面没有的能力）时，"
        "从可用技能清单选技能，输出 {\"type\": \"invoke_skill\", "
        "\"skill\": name, \"params\": {...}}；params 里可以用 "
        "\"source\": {\"kind\": \"run_series\", \"run_id\": \"...\", "
        "\"key\": \"指标名\"} 引用最近运行的数据；"
        "6. 问平台/后端/技能状态的问题输出 {\"type\": \"query_context\"}；\n"
        f"7. 当前 Spec（版本 {version}）：{json.dumps(current_spec, ensure_ascii=False)}"
        f"{cat_block}{skill_block}"
    )


# IntentParser 请求 LLM 产出的 JSON schema（喂给 complete_json）
INTENT_SCHEMA = {
    "type": "object",
    "required": ["type"],
    "properties": {
        "type": {"type": "string", "enum": [
            "create_scenario", "modify_scenario", "run_simulation",
            "compare_runs", "query_result", "query_context",
            "invoke_skill", "explain_spec", "revert",
            "__confirm__", "__cancel__"]},
        "spec": {"type": "object"},
        "patch": {"type": "array", "items": {"type": "object"}},
        "run": {"type": "object"},
        "skill": {"type": "string"},
        "params": {"type": "object"},
        "revert_to": {"type": "integer"},
        "note": {"type": "string"},
        "answer": {"type": "string"},
    },
}
