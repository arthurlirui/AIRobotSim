"""LlmRouter：优先级选择 + 健康探测缓存 + 降级链（设计 §6.1.2/6.1.4）。

降级不做静默切换：每次降级经回调上报（SSE llm_status 事件的来源）。
"""

from __future__ import annotations

import time
from typing import Callable, Optional

from .base import HealthReport, LlmJsonResult, LlmProvider

HEALTH_TTL_S = 300.0
TOTAL_BUDGET_S = 20.0


class LlmRouter:
    def __init__(self, providers: list[LlmProvider],
                 on_event: Optional[Callable[[dict], None]] = None):
        assert providers, "至少需要 rule_based 兜底"
        self.providers = providers
        self.on_event = on_event or (lambda e: None)
        self._health_cache: dict[str, tuple[float, HealthReport]] = {}

    # -- 健康探测（TTL 缓存） -------------------------------------------

    def health(self, provider: LlmProvider,
               force: bool = False) -> HealthReport:
        key = provider.name
        cached = self._health_cache.get(key)
        if cached and not force and time.time() - cached[0] < HEALTH_TTL_S:
            return cached[1]
        report = provider.health()
        self._health_cache[key] = (time.time(), report)
        return report

    def status(self, force: bool = False) -> dict:
        reports = [self.health(p, force=force) for p in self.providers]
        active = next((p.name for p, r in zip(self.providers, reports)
                       if r.ok), self.providers[-1].name)
        return {
            "active_provider": active,
            "providers": [
                {"name": p.name, "ok": r.ok, "endpoint": r.endpoint,
                 "model": r.model, "latency_ms": round(r.latency_ms, 1),
                 "error": r.error} for p, r in zip(self.providers, reports)],
        }

    # -- 降级链（§6.1.4 ④） ----------------------------------------------

    def complete_json(self, system: str, user: str,
                      schema: dict) -> tuple[LlmJsonResult, list[str]]:
        """按优先级尝试，返回 (结果, 降级轨迹)。obj=None 表示全链失败
        （rule_based 自身不会返回 None——除非规则输出违反 schema，
        即实现缺陷，测试会抓）。"""
        trail: list[str] = []
        budget = TOTAL_BUDGET_S
        for provider in self.providers:
            report = self.health(provider)
            if not report.ok:
                trail.append(f"{provider.name}: 健康检查失败"
                             f"（{report.error or '不可达'}），跳过")
                continue
            t0 = time.perf_counter()
            result = provider.complete_json(system, user, schema,
                                            timeout_s=min(8.0, budget))
            budget -= time.perf_counter() - t0
            if result.obj is not None:
                if trail:
                    trail.append(f"降级到 {provider.name} 后成功")
                return result, trail
            trail.append(f"{provider.name}: 输出无效"
                         f"（{result.raw[:120]}）")
            if budget <= 0:
                trail.append("时间预算耗尽，直接降级")
        # rule_based 在链尾且 health 恒 ok——走到这里说明它输出违规，
        # 属实现缺陷；返回最后结果并让调用方报错。
        return LlmJsonResult(obj=None, raw="; ".join(trail),
                             degraded=True), trail
