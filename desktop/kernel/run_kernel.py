"""AIRBridge 内核服务入口（D0 冒烟形态）。

D0 阶段的桥管线冒烟：构建 SimSession → 产出 `created` + N 帧 `frame`
的 BridgeMessage 信封流。默认写到 stdout（长度前缀二进制帧：
``uint32 小端长度 + protobuf 字节``），也可 ``--out`` 写文件。

这是 AIRBridge 的最小端到端形态——协议、映射层、会话集成都真实运行；
D1 在此之上加 WebSocket/gRPC 传输与 UE 侧消费
（docs/ue-desktop-design.md §3.3 / §10）。

用法（仓库根目录）：
    py desktop/kernel/run_kernel.py --config desktop/kernel/demo_config.json --frames 5
    py desktop/kernel/run_kernel.py --config ... --frames 5 --out frames.bin
"""

from __future__ import annotations

import argparse
import importlib
import json
import struct
import sys
from pathlib import Path

_KERNEL_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _KERNEL_DIR.parent.parent
sys.path.insert(0, str(_REPO_ROOT))          # 仓库根：simlab/server/citymap...
sys.path.insert(0, str(_KERNEL_DIR))         # desktop/kernel：airsim_bridge 包


def emit(env_msg, out) -> int:
    """写一条长度前缀的 BridgeMessage；返回字节数。"""
    payload = env_msg.SerializeToString()
    out.write(struct.pack("<I", len(payload)))
    out.write(payload)
    return 4 + len(payload)


def main() -> int:
    ap = argparse.ArgumentParser(description="AIRBridge kernel smoke runner")
    ap.add_argument("--config", required=True, help="scenario config JSON")
    ap.add_argument("--frames", type=int, default=5,
                    help="number of frames to emit (default 5)")
    ap.add_argument("--out", default=None,
                    help="output file (default: stdout)")
    args = ap.parse_args()

    from server.sim_session import SimSession
    from server import payloads
    from airsim_bridge import mapping as mp

    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    session = SimSession(config)

    out = open(args.out, "wb") if args.out else sys.stdout.buffer
    try:
        created = mp.encode_created(
            session.describe(),
            payloads.terrain_payload(session.env),
            payloads.city_payload(session.env),
            session.twin_sync_payload())
        total = emit(mp.wrap(created), out)

        for _ in range(max(1, args.frames)):
            session.world.step()
            session.step_index += 1
            frame = {
                "type": "frame",
                "t": session.world.t,
                "step": session.step_index,
                "robots": payloads.snapshot_payload(session.world),
                "lidar": {rid: payloads.lidar_payload(rid, session.world)
                          for rid in session.world.robots},
                "comm_links": payloads.comm_links_payload(session.world),
                "algorithms": payloads.algorithm_metrics_payload(session.world),
                "traffic": session.step_traffic(),
                "kpi": session.kpi_payload(),
                "actions": {},
            }
            total += emit(mp.wrap(mp.encode_frame(frame)), out)
    finally:
        if out is not sys.stdout.buffer:
            out.close()

    print(f"emitted 1 created + {args.frames} frame envelope(s), "
          f"{total} bytes", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
