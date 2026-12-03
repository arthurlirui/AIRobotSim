"""规则式意图解析 provider（默认兜底，无网络依赖，CI 可跑）。

覆盖设计文档 §4.3 的 9 类意图：create/modify/run/compare/query/
explain/revert + invoke_skill/query_context（技能触发词与上下文问答，
均从 system prompt 注入的清单通用解析，新技能零代码接入）。约定：
`system` 消息含 "当前 Spec" 与 "可用技能" 上下文块（由 prompts.py
注入），`user` 是纯自然语言。槽位抽取失败时按设计 §4.2 的默认梯度
取值，并在 note 中显式说明。
"""

from __future__ import annotations

import json
import re
from typing import Any, Optional

from .base import HealthReport, LlmJsonResult, LlmProvider
from .json_extract import validate_schema

INTENT_TYPES = ["create_scenario", "modify_scenario", "run_simulation",
                "compare_runs", "query_result", "explain_spec", "revert"]

DEFAULT_SPEC = {
    "name": "未命名实验",
    "env": {"type": "procedural", "size": 30.0, "n_obstacles": 6},
    "robots": [{"id": "r0", "type": "wheeled", "position": [0, 0, 0],
                "max_speed": 1.5}],
    "algorithms": [],
    "comm": None,
    "run": {"steps": 200, "dt": 0.1, "seed": 7},
}

_CHANNEL_PATTERNS = [
    (r"毫米波|mmwave|28\s*ghz", "mmwave", 28e9),
    (r"\bnr\b|5\s*g|3\.5\s*ghz", "nr", 3.5e9),
    (r"自由空间|free\s*space", "free_space", 2.4e9),
    (r"光纤|fiber", "fiber", 0.0),
    (r"thz|太赫兹", "thz", 300e9),
    (r"4\s*g|four_g", "four_g", 1.9e9),
]

_ROBOT_TYPE = [
    (r"无人机|四旋翼|uav", "uav"),
    (r"自行车|vehicle", "vehicle"),
    (r"轮式|轮式机器人|wheeled", "wheeled"),
]


_CN_NUM = {"一": 1, "两": 2, "二": 2, "三": 3, "四": 4, "五": 5,
           "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}


def _num(pattern, text, cast=float):
    m = re.search(pattern, text)
    if not m:
        return None
    raw = m.group(1)
    if raw in _CN_NUM:                      # 中文数字（"再加一台"）
        return cast(_CN_NUM[raw])
    try:
        return cast(raw)
    except ValueError:
        return None


def _channel_of(text: str):
    for pat, name, freq in _CHANNEL_PATTERNS:
        if re.search(pat, text, re.IGNORECASE):
            return name, freq
    return None, None


def _robot_type_of(text: str) -> str:
    for pat, rtype in _ROBOT_TYPE:
        if re.search(pat, text, re.IGNORECASE):
            return rtype
    return "wheeled"


def _goal_of(text: str, size: float):
    m = re.search(r"目标点?\s*(?:在|为|到|去)?\s*[\(（]?\s*"
                  r"(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)", text)
    if m:
        return [float(m.group(1)), float(m.group(2)), 0.0]
    for word, xy in (("东侧", [size / 2 - 2, 0]), ("西侧", [-size / 2 + 2, 0]),
                     ("北侧", [0, size / 2 - 2]), ("南侧", [0, -size / 2 + 2])):
        if word in text:
            return list(xy)
    return None


def _spec_from_system(system: str) -> dict:
    m = re.search(r"当前 Spec（版本 \d+）：(\{.*\})", system, re.DOTALL)
    if not m:
        return json.loads(json.dumps(DEFAULT_SPEC))
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError:
        return json.loads(json.dumps(DEFAULT_SPEC))


def _skills_from_system(system: str) -> list[dict]:
    """解析 system prompt 里的技能清单块（prompts.build_system_prompt 生成）。

    通用触发词匹配的基石：新技能只需在 skills/ 加目录，规则式
    provider 从这里读到清单即可路由，不改代码（设计 §6.1）。
    """
    skills = []
    m = re.search(r"可用技能（name｜触发词｜状态）：\n((?:  .+\n?)+)", system)
    if not m:
        return skills
    for line in m.group(1).strip().splitlines():
        parts = [p.strip() for p in line.strip().split("｜")]
        if len(parts) < 3:
            continue
        skills.append({"name": parts[0],
                       "triggers": [t for t in parts[1].split(",") if t],
                       "available": parts[2] == "可用"})
    return skills


def _reason(op: str, path: str) -> str:
    return {"replace": "参数调整", "add": "新增配置",
            "remove": "移除配置"}.get(op, "变更")


class RuleBasedProvider(LlmProvider):
    """正则/关键词 + 槽位模板的意图编译器。"""

    name = "rule_based"

    def health(self, timeout_s: float = 3.0) -> HealthReport:
        return HealthReport(ok=True, endpoint="in-process", model="rules-v1",
                            latency_ms=0.0,
                            capabilities={"json_mode": False})

    # -- 意图识别（顺序即优先级） --------------------------------------

    def _classify(self, text: str, system: str = "") -> Optional[dict]:
        # 技能触发词匹配在编排意图之前：滤波/轮廓检测这类算法词不该
        # 落进 modify/run 的通用槽位（设计 §6.3 选择步）
        for s in _skills_from_system(system):
            if not s["available"]:
                continue
            if any(t and t in text for t in s["triggers"]):
                return {"type": "invoke_skill", "skill": s["name"]}
        if re.search(r"后端|平台.{0,2}状态|哪些技能|什么技能|能用什么|"
                     r"能用哪些|谁在跑|当前状态", text):
            return {"type": "query_context"}
        if re.search(r"回到|回滚|撤销|退回|恢复到", text):
            return {"type": "revert"}
        if re.search(r"对比|比较", text) and re.search(r"上次|上次跑|再跑|换|比较", text):
            # 复合意图："换成 X 再跑一次对比"——先编译变更，确认后自动跑+比
            if re.search(r"换成|改用|切换", text):
                obj = self._modify(text, _spec_from_system(system))
                if obj.get("patch"):
                    obj["type"] = "modify_scenario"
                    obj["auto_compare"] = True
                    obj["note"] = obj.get("note", "") + "；确认后将自动运行并与上次对比"
                    return obj
            return {"type": "compare_runs"}
        if re.search(r"成功率|结果如何|指标|为什么|链路|断链|效果|达到", text):
            return {"type": "query_result"}
        if re.search(r"解释|说明一下|介绍|当前配置|这是什么", text):
            return {"type": "explain_spec"}
        if re.search(r"^(?:好的?|确认|可以|没问题)[，。!！\s]*$|^确认$",
                     text.strip()):
            return {"type": "__confirm__"}
        if re.search(r"^(?:取消|算了|不要了)$", text.strip()):
            return {"type": "__cancel__"}
        # 注意顺序：create 在 run 之前。"来一个/来一场"是建场景；
        # run 的"来一下/来一发"必须整词匹配，`来一?下?` 会把"来一个
        # 30 米的实验"吞进 run 分支、遮蔽 create。
        if re.search(r"建|创建|搭一个|搭个|来一个|来一场|来场|来个|设计一个|帮我生成",
                     text) and re.search(r"实验|场景|仿真|环境", text):
            return {"type": "create_scenario"}
        if re.search(r"^(?:跑|运行|执行|开始仿真|仿真|来一下|来一发|跑一下)",
                     text.strip()) and not re.search(r"改成|改为|换成", text):
            return {"type": "run_simulation"}
        if re.search(r"改成|改为|调到|调成|扩大|加大|缩小|再加|增加|多加|"
                     r"去掉|删除|移除|换成|改用|加上|变大|大一点|小一点|"
                     r"提高|降低", text):
            return {"type": "modify_scenario"}
        return None

    # -- 各意图的编译 --------------------------------------------------

    def _create(self, text: str) -> dict:
        spec = json.loads(json.dumps(DEFAULT_SPEC))
        notes = []
        size = _num(r"(\d+(?:\.\d+)?)\s*(?:米|m|M)(?![a-zA-Z])", text)
        if size:
            spec["env"]["size"] = size
        n_robots = _num(r"([0-9一二两三四五六七八九十]+)\s*"
                        r"(?:台|辆|个(?=(?:轮式)?机器人|无人机|uav))",
                        text, int)
        if n_robots:
            rtype = _robot_type_of(text)
            spec["robots"] = [
                {"id": f"r{i}", "type": rtype,
                 "position": [(-1) ** i * (1 + i), 0, 5.0 if rtype == "uav" else 0],
                 "max_speed": 5.0 if rtype == "uav" else 1.5}
                for i in range(n_robots)]
            notes.append(f"生成 {n_robots} 台 {rtype} 机器人（均匀出生点）")
        n_obs = _num(r"(\d+)\s*(?:个|块)?\s*障碍", text, int)
        if n_obs is not None:
            spec["env"]["n_obstacles"] = n_obs
        goal = _goal_of(text, spec["env"]["size"])
        if goal or n_robots:
            nav_target = goal or [spec["env"]["size"] / 2 - 2, 0, 0]
            spec["algorithms"].append(
                {"kind": "navigation", "name": "astar_dwa",
                 "config": {"robot_id": "r0", "goal": nav_target,
                            "reach_radius": 0.5}})
            if goal:
                notes.append(f"r0 导航目标 {nav_target[:2]}")
            else:
                notes.append("r0 导航目标默认取场地东侧（未识别到明确坐标，可继续调整）")
        if re.search(r"集群|boids|编队", text) and len(spec["robots"]) > 1:
            spec["algorithms"].append(
                {"kind": "swarm", "name": "boids",
                 "config": {"robot_ids": [r["id"] for r in spec["robots"][1:]]}})
            notes.append("其余机器人组成 Boids 集群")
        ch, freq = _channel_of(text)
        if ch:
            spec["comm"] = {"channel": ch, "params": {"carrier_hz": freq}} \
                if ch not in ("fiber",) else {"channel": ch}
            notes.append(f"通信信道 {ch}")
        steps = _num(r"(\d+)\s*步", text, int)
        if steps:
            spec["run"]["steps"] = steps
        name_m = re.search(r"叫[「“\"']?([^」”\"'，。!！]{1,20})", text)
        if name_m:
            spec["name"] = name_m.group(1)
        return {"type": "create_scenario", "spec": spec,
                "note": "；".join(notes) or "按默认模板生成场景"}

    def _modify(self, text: str, spec: dict) -> dict:
        patch = []
        size = spec["env"]["size"]
        # 环境尺寸
        new_size = None
        m = re.search(r"(?:环境|场地|场景|地图)[^\d]{0,8}(\d+(?:\.\d+)?)\s*"
                      r"(?:米|m|M)(?![a-zA-Z])", text)
        if m:
            new_size = float(m.group(1))
        elif (re.search(r"大一点|扩大|变大|加大", text) and "环境" in text) \
                or re.search(r"(?:环境|场地|场景|地图).{0,4}"
                             r"(?:大一点|扩大|变大|加大)", text):
            # 括号必须显式：`A and B or C` 里裸的"扩大"单独成支，
            # "扩大探测范围"这类与 env 无关的 modify 会误改环境尺寸
            new_size = round(size * 1.5, 1)
        elif re.search(r"小一点|缩小", text) and "环境" in text:
            new_size = round(size * 0.7, 1)
        if new_size:
            patch.append({"op": "replace", "path": "/env/size",
                          "value": new_size,
                          "reason": f"环境尺寸 {size} → {new_size} m"})
        # 机器人增删
        add_n = _num(r"(?:再加|加|增加|多加|添加)\s*"
                     r"([0-9一二两三四五六七八九十]+)\s*"
                     r"(?:台|辆|个(?=(?:轮式)?机器人|无人机|uav))",
                     text, int)
        if add_n:
            rtype = _robot_type_of(text)
            for i in range(add_n):
                idx = len(spec["robots"]) + i
                patch.append({
                    "op": "add", "path": "/robots/-",
                    "value": {"id": f"r{idx}", "type": rtype,
                              "position": [(-1) ** idx * (1 + idx), 0,
                                           5.0 if rtype == "uav" else 0],
                              "max_speed": 5.0 if rtype == "uav" else 1.5},
                    "reason": f"新增 1 台 {rtype} 机器人 r{idx}"})
        if re.search(r"去掉|删除|移除", text):
            m = re.search(r"去掉|删除|移除\s*(\d+)?\s*(台|个|辆)?\s*"
                          r"(无人机|轮式机器人|机器人|uav|wheeled)", text)
            if m:
                count = int(m.group(1) or 1)
                rtype = _robot_type_of(m.group(0))
                victims = [r["id"] for r in reversed(spec["robots"])
                           if r["type"] == rtype][:count]
                for vid in victims:
                    rob_idx = next(i for i, r in enumerate(spec["robots"])
                                   if r["id"] == vid)
                    patch.append({"op": "remove",
                                  "path": f"/robots/{rob_idx}",
                                  "value": None,
                                  "reason": f"移除机器人 {vid}"})
        # 信道
        if re.search(r"换成|改用|改为|切换", text):
            ch, freq = _channel_of(text)
            if ch:
                value = {"channel": ch, "params": {"carrier_hz": freq}} \
                    if ch not in ("fiber",) else {"channel": ch}
                patch.append({"op": "replace", "path": "/comm",
                              "value": value,
                              "reason": f"通信信道切换为 {ch}"})
        # 步数
        steps = _num(r"(\d+)\s*步", text, int)
        if steps:
            patch.append({"op": "replace", "path": "/run/steps",
                          "value": steps,
                          "reason": f"仿真步数 → {steps}"})
        # 障碍数量
        n_obs = _num(r"(\d+)\s*(?:个|块)?\s*障碍", text, int)
        if n_obs is not None:
            patch.append({"op": "replace", "path": "/env/n_obstacles",
                          "value": n_obs, "reason": f"障碍数量 → {n_obs}"})
        # 速度
        spd = _num(r"(?:速度|时速)[^\d]{0,6}(\d+(?:\.\d+)?)", text)
        if spd:
            patch.append({"op": "replace", "path": "/robots/0/max_speed",
                          "value": spd, "reason": f"r0 最大速度 → {spd} m/s"})
        return {"type": "modify_scenario", "patch": patch,
                "note": f"共 {len(patch)} 处变更" if patch
                        else "未识别到可调整的参数，请说明具体字段"}

    def complete_json(self, system: str, user: str,
                      schema: dict[str, Any],
                      timeout_s: float = 8.0) -> LlmJsonResult:
        text = user.strip()
        spec = _spec_from_system(system)
        intent = self._classify(text, system)
        if intent is None:
            obj = {"type": "explain_spec",
                   "answer": "我没有识别出这个需求。可以试试："
                             "「建一个 30 米 5 台机器人的实验」「环境改成 "
                             "50 米」「换成 mmWave」「跑 300 步」「对比上次」。",
                   "note": "意图未命中规则集"}
        elif intent.get("patch") is not None:
            # 复合意图：_classify 已完成编译（含 auto_compare），直接采用
            obj = intent
        elif intent["type"] == "__confirm__":
            obj = {"type": "__confirm__", "note": "用户确认"}
        elif intent["type"] == "__cancel__":
            obj = {"type": "__cancel__", "note": "用户取消"}
        elif intent["type"] == "create_scenario":
            obj = self._create(text)
        elif intent["type"] == "modify_scenario":
            obj = self._modify(text, spec)
        elif intent["type"] == "run_simulation":
            steps = _num(r"(\d+)\s*步", text, int)
            obj = {"type": "run_simulation",
                   "run": {"steps": steps},
                   "note": f"运行 {steps or spec['run']['steps']} 步"}
        elif intent["type"] == "invoke_skill":
            # 通用槽位抽取：常见参数名（缺省由技能侧默认值兜底，
            # source 由编排层解析为具体数值，设计 §6.3）
            params: dict = {}
            cutoff = _num(r"(?:截止频率?|截止)[^\d]{0,6}"
                          r"(\d+(?:\.\d+)?)\s*(?:hz|赫兹|Hz)", text)
            if cutoff is None:
                cutoff = _num(r"(\d+(?:\.\d+)?)\s*(?:hz|赫兹|Hz)", text)
            if cutoff:
                params["cutoff_hz"] = cutoff
            order = _num(r"(\d+)\s*阶", text, int)
            if order:
                params["order"] = order
            n_points = _num(r"(\d+)\s*个?点", text, int)
            if n_points:
                params["n_points"] = n_points
            obj = {"type": "invoke_skill", "skill": intent["skill"],
                   "params": params,
                   "note": f"调用技能 {intent['skill']}"
                           + ("（参数已识别部分）" if params else "（默认参数）")}
        elif intent["type"] == "compare_runs":
            obj = {"type": "compare_runs", "compare_with": "last",
                   "note": "与上一次运行对比"}
        elif intent["type"] == "revert":
            if re.search(r"上上个|前两个版本", text):
                to = -2
            elif re.search(r"版本\s*(\d+)", text):
                to = int(re.search(r"版本\s*(\d+)", text).group(1))
            else:
                to = -1
            obj = {"type": "revert", "revert_to": to, "note": f"回滚（{to}）"}
        else:   # query_result / explain_spec
            # note 携带原始问题（answer_query 按关键词检索运行记录）
            obj = {"type": intent["type"], "note": text[:120]}
        errors = validate_schema(obj, schema)
        if errors:     # 规则集自身缺陷会立即暴露，不做静默修复
            return LlmJsonResult(obj=None, raw=json.dumps(obj, ensure_ascii=False),
                                 degraded=True, provider=self.name)
        return LlmJsonResult(obj=obj, raw=json.dumps(obj, ensure_ascii=False),
                             provider=self.name)
