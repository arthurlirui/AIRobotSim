"""AIRBridge kernel package: payload ↔ proto mapping for the desktop bridge.

Import path is `airsim_bridge` (desktop/kernel is on sys.path — see
``desktop/kernel/run_kernel.py`` and ``tests/test_bridge_proto.py``).
生成的 pb2 模块是 flat 导入（protoc 默认行为），这里把包目录挂上
sys.path 以便 mapping.py 直接 import。
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from airsim_bridge.mapping import (  # noqa: E402,F401
    encode_frame, decode_frame,
    encode_created, decode_created,
    encode_command, decode_command,
    encode_robots, encode_lidar_map, encode_comm_links, encode_traffic,
    wrap, unwrap,
)

__all__ = [
    "encode_frame", "decode_frame",
    "encode_created", "decode_created",
    "encode_command", "decode_command",
    "encode_robots", "encode_lidar_map", "encode_comm_links", "encode_traffic",
    "wrap", "unwrap",
]
