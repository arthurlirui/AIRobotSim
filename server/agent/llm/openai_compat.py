"""OpenAI 兼容端点 provider（含 pcl 子类，端点配置留占位，设计 §6.1.5）。
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Optional

import httpx

from .base import HealthReport, LlmJsonResult, LlmProvider, TokenUsage
from .json_extract import extract_json_object, repair_prompt, validate_schema
from .rule_based import RuleBasedProvider

DEFAULT_TIMEOUT_S = 8.0
REPAIR_ATTEMPTS = 1          # 带错误回问修复一次（协议 ③）


class OpenAiCompatProvider(LlmProvider):
    """任何 OpenAI 兼容 /v1 端点（vLLM / 云 API / 网关中转）。"""

    name = "openai_compat"

    def __init__(self, base_url: str, api_key: str = "", model: str = ""):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model

    # -- 健康探测 -------------------------------------------------------

    def health(self, timeout_s: float = 3.0) -> HealthReport:
        t0 = time.perf_counter()
        try:
            r = httpx.get(f"{self.base_url}/models",
                          headers=self._headers(), timeout=timeout_s)
            latency = (time.perf_counter() - t0) * 1000
            if r.status_code != 200:
                return HealthReport(ok=False, endpoint=self.base_url,
                                    error=f"HTTP {r.status_code}")
            models = [m.get("id", "") for m in r.json().get("data", [])]
            if self.model and models and self.model not in models:
                return HealthReport(
                    ok=False, endpoint=self.base_url, model=self.model,
                    latency_ms=latency,
                    error=f"模型 {self.model!r} 不在端点清单 {models[:8]}")
            return HealthReport(ok=True, endpoint=self.base_url,
                                model=self.model or (models[0] if models else ""),
                                latency_ms=latency,
                                capabilities={"json_mode": self._json_mode_ok()})
        except Exception as exc:                    # noqa: BLE001
            return HealthReport(ok=False, endpoint=self.base_url,
                                error=f"{type(exc).__name__}: {exc}")

    def _json_mode_ok(self) -> bool:
        """1-token 试探判定 response_format=json_object 支持（结果不缓存
        到 HealthReport 之外的任何状态——探测本身即协商）。"""
        try:
            r = self._chat(
                [{"role": "user", "content": "输出 {}"}],
                json_mode=True, timeout_s=5.0, max_tokens=8)
            return r.status_code == 200
        except Exception:                           # noqa: BLE001
            return False

    def _headers(self) -> dict:
        h = {"Content-Type": "application/json"}
        if self.api_key:
            h["Authorization"] = f"Bearer {self.api_key}"
        return h

    def _chat(self, messages: list[dict], *, json_mode: bool,
              timeout_s: float, max_tokens: int = 2048) -> httpx.Response:
        body: dict[str, Any] = {
            "model": self.model, "messages": messages,
            "temperature": 0.2, "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        return httpx.post(f"{self.base_url}/chat/completions",
                          headers=self._headers(), json=body,
                          timeout=timeout_s)

    # -- complete_json（协议 ①-③） --------------------------------------

    def complete_json(self, system: str, user: str,
                      schema: dict[str, Any],
                      timeout_s: float = DEFAULT_TIMEOUT_S) -> LlmJsonResult:
        messages = [
            {"role": "system",
             "content": system + "\n只输出符合要求的 JSON，不要任何其他文字。"},
            {"role": "user", "content": user},
        ]
        usage = TokenUsage()
        use_json_mode = self._json_mode_ok()
        last_raw = ""
        for attempt in range(1 + REPAIR_ATTEMPTS):
            try:
                r = self._chat(messages, json_mode=use_json_mode,
                               timeout_s=timeout_s)
                if r.status_code != 200:
                    return LlmJsonResult(
                        obj=None, raw=f"HTTP {r.status_code}: {r.text[:300]}",
                        usage=usage, attempts=attempt + 1,
                        degraded=True, provider=self.name)
                data = r.json()
                last_raw = data["choices"][0]["message"].get("content", "")
                u = data.get("usage", {})
                usage = TokenUsage(u.get("prompt_tokens", 0),
                                   u.get("completion_tokens", 0))
            except Exception as exc:                # noqa: BLE001
                return LlmJsonResult(obj=None,
                                      raw=f"{type(exc).__name__}: {exc}",
                                      usage=usage, attempts=attempt + 1,
                                      degraded=True, provider=self.name)
            obj = extract_json_object(last_raw)
            if obj is not None:
                errors = validate_schema(obj, schema)
                if not errors:
                    return LlmJsonResult(obj=obj, raw=last_raw, usage=usage,
                                         attempts=attempt + 1,
                                         degraded=(attempt > 0
                                                   or not use_json_mode),
                                         provider=self.name)
                if attempt < REPAIR_ATTEMPTS:
                    messages.append({"role": "assistant", "content": last_raw})
                    messages.append({"role": "user",
                                     "content": repair_prompt(
                                         "请重新输出。", last_raw, errors)})
            else:
                if attempt < REPAIR_ATTEMPTS:
                    messages.append({"role": "user",
                                     "content": "你的输出无法解析为 JSON，"
                                                "请只输出 JSON 对象。"})
        return LlmJsonResult(obj=None, raw=last_raw, usage=usage,
                             attempts=1 + REPAIR_ATTEMPTS, degraded=True,
                             provider=self.name)


class PclLlmProvider(OpenAiCompatProvider):
    """PCL 实验室 LLM 网关（默认 provider，端点按部署环境配置）。

    具体地址/鉴权/模型名属环境信息：默认值留空占位，由
    `PCL_LLM_BASE_URL` / `PCL_LLM_API_KEY` / `PCL_LLM_MODEL` 或
    `llm_config.json` 注入（设计 §6.1.5 部署注记）。
    """

    name = "pcl"

    def __init__(self, base_url: str = "", api_key: str = "", model: str = ""):
        super().__init__(
            base_url or os.environ.get("PCL_LLM_BASE_URL", ""),
            api_key or os.environ.get("PCL_LLM_API_KEY", ""),
            model or os.environ.get("PCL_LLM_MODEL", "default"))


def load_llm_config() -> dict:
    """配置契约：环境变量 > llm_config.json > 默认（设计 §6.1.5）。"""
    cfg: dict[str, Any] = {"provider": os.environ.get(
        "AGENT_LLM_PROVIDER", "pcl"), "pcl": {}, "openai_compat": {}}
    path = os.environ.get("AGENT_LLM_CONFIG",
                          os.path.join(os.path.dirname(__file__),
                                       "llm_config.json"))
    if os.path.exists(path):
        try:
            with open(path) as f:
                file_cfg = json.load(f)
            for key in ("provider", "pcl", "openai_compat"):
                if key in file_cfg:
                    if isinstance(file_cfg[key], dict):
                        cfg.setdefault(key, {}).update(file_cfg[key])
                    else:
                        cfg[key] = file_cfg[key]
        except (json.JSONDecodeError, OSError):
            pass
    return cfg


def build_providers(cfg: Optional[dict] = None) -> list[LlmProvider]:
    """按配置构造优先级链（rule_based 永远在最后）。"""
    cfg = cfg or load_llm_config()
    providers: list[LlmProvider] = []
    order = [cfg.get("provider", "pcl"), "openai_compat"]
    for name in order:
        if name == "rule_based" or name not in ("pcl", "openai_compat"):
            continue
        sub = cfg.get(name, {})
        if name == "pcl":
            p = PclLlmProvider(sub.get("base_url", ""),
                               sub.get("api_key", ""),
                               sub.get("model", ""))
        else:
            base = sub.get("base_url", "")
            if not base:
                continue
            p = OpenAiCompatProvider(base, sub.get("api_key", ""),
                                     sub.get("model", ""))
        if not any(x.name == p.name for x in providers):
            providers.append(p)
    providers.append(RuleFallback())
    return providers


class RuleFallback(RuleBasedProvider):
    """链尾的规则式兜底（与独立 rule_based provider 同实现）。"""
    name = "rule_based"
