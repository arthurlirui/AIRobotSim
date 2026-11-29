"""LLM provider 抽象基类与数据契约（设计文档 §6.1.3）。

Agent 对 LLM 的唯一需求是 "messages + JSON Schema → 合法 JSON"，
因此 provider 按 JSON 编译器抽象，而非通用聊天补全。
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class TokenUsage:
    prompt_tokens: int = 0
    completion_tokens: int = 0

    @property
    def total(self) -> int:
        return self.prompt_tokens + self.completion_tokens


@dataclass
class HealthReport:
    """健康探测结果（TTL 缓存，见 LlmRouter）。"""
    ok: bool
    endpoint: str = ""
    model: str = ""
    latency_ms: float = -1.0
    error: str = ""
    # 端点能力协商结果（如是否支持 response_format=json_object）
    capabilities: dict[str, Any] = field(default_factory=dict)


@dataclass
class LlmJsonResult:
    """complete_json 的返回：obj 为 None 表示经修复重试后仍非法。"""
    obj: Optional[dict]
    raw: str = ""
    usage: TokenUsage = field(default_factory=TokenUsage)
    attempts: int = 1
    degraded: bool = False       # 是否经降级路径（修复重试/能力回退）达成
    provider: str = ""


class LlmProvider(ABC):
    """所有 provider 的统一接口。"""

    name: str = "base"

    @abstractmethod
    def health(self, timeout_s: float = 3.0) -> HealthReport:
        """探测端点可达性与能力（不得抛异常，失败装进 HealthReport）。"""

    @abstractmethod
    def complete_json(self, system: str, user: str,
                      schema: dict[str, Any],
                      timeout_s: float = 8.0) -> LlmJsonResult:
        """请求一个符合 *schema* 的 JSON 对象。

        实现方必须遵守 JSON 可靠性协议（§6.1.4）：提取 → 校验 →
        带错误回问修复一次 → 仍失败返回 obj=None。raw 必须保留
        原始输出（审计要求）。
        """
