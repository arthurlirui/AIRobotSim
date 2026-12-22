"""SkillSandbox：技能的子进程隔离执行（设计 §6.4）。

契约（所有技能一致，§6.2）::

    python run.py --params-file <params.json> --outdir <产物目录>
    （兼容旧形式 --params '<json>'，但大参数必须走文件——见下）
    stdout: 单个 JSON（成功）
    exit != 0: stderr 最后一行须为 JSON 错误 {code, message}

隔离：独立进程 + 超时（技能自报 timeout_s）+ 内存上限（RLIMIT_AS）
+ stdout 截断（≤ MAX_OUTPUT_BYTES）+ 工作目录与会话沙箱绑定。
崩溃/超时不伤后端主进程。

RLIMIT_AS 限的是**虚拟**内存：OpenBLAS 会按线程数预留大块虚拟地址
空间，上限过小（≤1GB）会把 numpy/scipy 直接打死（实测 "Memory
allocation still failed after 10 retries"）。因此默认上限取 4GB 且
子进程强制单线程 BLAS（顺带避免技能抢宿主 CPU 的线程爆炸）。

平台注意：``preexec_fn`` 在 Windows 上由 CPython 直接抛 ValueError
（不是回调里的 resource 缺失），且在多线程宿主进程里是 POSIX 死锁
风险点——因此仅 POSIX 传入；参数走临时文件以避开 OS argv 上限
（Windows ~32K 字符，Linux 单参数 128KiB，run_series 大序列必超）。
"""

from __future__ import annotations

import contextlib
import json
import os
import subprocess
import sys
import tempfile
import time
from typing import Optional

from .registry import Skill

try:  # POSIX only（Windows 无 resource 模块，内存上限在该平台不可用）
    import resource
except ImportError:  # pragma: no cover - Windows
    resource = None  # type: ignore[assignment]

MAX_OUTPUT_BYTES = 10 * 1024 * 1024      # 10 MB（设计 §6.4 输出截断）
DEFAULT_MEM_LIMIT_MB = 4096
MAX_TIMEOUT_S = 300                       # 设计 §6.4：上限 300s

# 子进程环境：继承宿主 + BLAS 单线程（见模块 docstring）
_SUBPROC_ENV = {
    **os.environ,
    "OPENBLAS_NUM_THREADS": "1",
    "OMP_NUM_THREADS": "1",
    "MKL_NUM_THREADS": "1",
}


class SkillSandbox:
    def __init__(self, mem_limit_mb: int = DEFAULT_MEM_LIMIT_MB):
        self.mem_limit_mb = mem_limit_mb

    def run(self, skill: Skill, params: dict, outdir: str,
            workdir: Optional[str] = None) -> dict:
        """执行技能，返回结构化记录（ok/ output/ error——不抛异常）。"""
        os.makedirs(outdir, exist_ok=True)
        if workdir:
            os.makedirs(workdir, exist_ok=True)
        timeout_s = min(int(skill.timeout_s), MAX_TIMEOUT_S)
        # 参数经临时文件传递：run_series 的序列可达 20 万元素（数 MB JSON），
        # 放命令行会超出 OS argv 上限，大参数场景必然 SKILL_LAUNCH_FAILED。
        fd, params_path = tempfile.mkstemp(suffix=".json",
                                           prefix="airobotsim_params_")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(params, f, ensure_ascii=False)
            cmd = [sys.executable, skill.entry,
                   "--params-file", params_path,
                   "--outdir", outdir]
            popen_kwargs = {}
            if resource is not None:
                popen_kwargs["preexec_fn"] = self._rlimit
            t0 = time.perf_counter()
            try:
                proc = subprocess.run(
                    cmd, capture_output=True, text=True, timeout=timeout_s,
                    cwd=workdir or outdir, env=_SUBPROC_ENV,
                    **popen_kwargs)
            except subprocess.TimeoutExpired:
                return {"ok": False, "code": "SKILL_TIMEOUT",
                        "error": f"技能 {skill.name} 超过 {timeout_s}s 被终止",
                        "elapsed_s": round(time.perf_counter() - t0, 3)}
            except (OSError, ValueError) as exc:
                return {"ok": False, "code": "SKILL_LAUNCH_FAILED",
                        "error": f"无法启动技能进程: {exc}",
                        "elapsed_s": round(time.perf_counter() - t0, 3)}
        finally:
            with contextlib.suppress(OSError):
                os.unlink(params_path)
        elapsed = round(time.perf_counter() - t0, 3)

        if proc.returncode != 0:
            return {"ok": False,
                    "code": _stderr_error_code(proc.stderr),
                    "error": _stderr_message(proc.stderr)
                    or f"技能 {skill.name} 退出码 {proc.returncode}",
                    "elapsed_s": elapsed}

        stdout = proc.stdout[:MAX_OUTPUT_BYTES]
        try:
            output = json.loads(stdout)
        except json.JSONDecodeError:
            return {"ok": False, "code": "SKILL_BAD_OUTPUT",
                    "error": "技能 stdout 不是合法 JSON"
                             + ("（已截断）" if len(proc.stdout)
                                > MAX_OUTPUT_BYTES else ""),
                    "elapsed_s": elapsed}
        return {"ok": True, "output": output, "elapsed_s": elapsed}

    def _rlimit(self):
        """子进程内存上限（设计 §6.4；平台不支持则静默跳过）。"""
        if resource is None:
            return
        try:
            lim = self.mem_limit_mb * 1024 * 1024
            resource.setrlimit(resource.RLIMIT_AS, (lim, lim))
        except (ValueError, OSError):
            pass


def _stderr_error_code(stderr: str) -> str:
    err = _stderr_json(stderr)
    return err.get("code", "SKILL_FAILED") if err else "SKILL_FAILED"


def _stderr_message(stderr: str) -> str:
    err = _stderr_json(stderr)
    return err.get("message", "") if err else (stderr or "").strip()[-400:]


def _stderr_json(stderr: str) -> Optional[dict]:
    """stderr 最后一行 JSON 错误（契约：exit != 0 时必带）。"""
    if not stderr:
        return None
    for line in reversed(stderr.strip().splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                obj = json.loads(line)
                if isinstance(obj, dict) and "code" in obj:
                    return obj
            except json.JSONDecodeError:
                continue
    return None


# 函数式入口（编排器单次调用场景不必持有实例）
def run_skill(skill: Skill, params: dict, outdir: str,
              workdir: Optional[str] = None,
              mem_limit_mb: int = DEFAULT_MEM_LIMIT_MB) -> dict:
    return SkillSandbox(mem_limit_mb).run(skill, params, outdir, workdir)
