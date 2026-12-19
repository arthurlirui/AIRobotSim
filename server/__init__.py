"""AIRobotSim simulation console backend (FastAPI).

``app`` 走 PEP 562 惰性导入：桌面端伴生内核进程只消费
``server.sim_session`` / ``server.payloads``（见 desktop/kernel/），
不依赖 FastAPI；仅 Web 控制台形态（uvicorn server.app:app）触发导入。
"""

__all__ = ["app"]


def __getattr__(name):
    if name == "app":
        from server.app import app
        return app
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
