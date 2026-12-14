"""
Payload-dict ↔ AIRBridge proto 映射层。

编码方向（``server/payloads.py`` 的产物 → proto，供内核桥服务发送给 UE）：

    frame_msg = encode_frame(app_step_payload_dict)      # "frame" 消息
    created_msg = encode_created(desc, terrain, city, twin_sync)

解码方向（proto → payload dict，逐字段与 WS JSON 契约对齐；供测试与
任何 Python 侧消费者做往返断言）：

    payload_dict = decode_frame(frame_msg)

None 语义：``payloads._finite`` 把 NaN/Inf 折叠为 None；协议侧用
proto3 ``optional`` 显式存在性表达，编码时 None/非有限值不设字段，
解码时 ``HasField`` 为假即还原 None——与 WS JSON 行为一致。
"""

from __future__ import annotations

import math
from typing import Any

from google.protobuf.json_format import MessageToDict
from google.protobuf.struct_pb2 import Struct

import airsim_bridge_pb2 as pb

# --------------------------------------------------------------------------
# 基础标量/向量
# --------------------------------------------------------------------------


def _finite(x: Any) -> float | None:
    """与 server.payloads._finite 相同的折叠规则。"""
    if x is None:
        return None
    x = float(x)
    return x if math.isfinite(x) else None


def _set_opt(msg, name: str, value: Any) -> None:
    """optional 标量：仅有限值写协议（proto3 显式存在性），解码侧缺省即 None。"""
    v = _finite(value)
    if v is not None:
        setattr(msg, name, v)


def _opt_out(msg, name: str) -> float | None:
    return getattr(msg, name) if msg.HasField(name) else None


def _vec2(msg: pb.Vec2, seq) -> None:
    msg.x, msg.y = float(seq[0]), float(seq[1])


def _vec3(msg: pb.Vec3, seq) -> None:
    msg.x, msg.y, msg.z = float(seq[0]), float(seq[1]), float(seq[2])


def _struct(msg: Struct, value: Any) -> None:
    if value:
        msg.update(value)


# --------------------------------------------------------------------------
# 机器人快照
# --------------------------------------------------------------------------


def encode_robot_snapshot(rid: str, d: dict, msg: pb.RobotSnapshot | None = None
                          ) -> pb.RobotSnapshot:
    """payloads.snapshot_payload 的单条目 → proto。

    ``d`` 至少含 WS 契约的 position/yaw/kind；若上游（桌面内核）额外
    提供 base_orientation / joint_angles / foot_positions / foot_contacts
    （与 robots.robot_base.RobotState 同构），一并编入供 UE 骨骼驱动。
    """
    m = msg if msg is not None else pb.RobotSnapshot()
    m.id = rid
    m.kind = str(d.get("kind", ""))
    if d.get("position") is not None:      # describe() 条目可能只有 id/kind/position
        _vec3(m.position, d["position"])
    m.yaw = float(d.get("yaw", 0.0))
    if d.get("base_orientation") is not None:
        _vec3(m.base_orientation, d["base_orientation"])
    for name, ang in (d.get("joint_angles") or {}).items():
        m.joint_angles[str(name)] = float(ang)
    for name, fp in (d.get("foot_positions") or {}).items():
        _vec3(m.foot_positions[str(name)], fp)
    for name, c in (d.get("foot_contacts") or {}).items():
        m.foot_contacts[str(name)] = bool(c)
    return m


def decode_robot_snapshot(msg: pb.RobotSnapshot) -> dict:
    d = {
        "position": [msg.position.x, msg.position.y, msg.position.z],
        "yaw": msg.yaw,
        "kind": msg.kind,
    }
    # D1 扩展字段：仅在协议里出现时还原，保持与 WS 帧 dict 的向后兼容
    if msg.HasField("base_orientation"):
        d["base_orientation"] = [msg.base_orientation.x,
                                 msg.base_orientation.y,
                                 msg.base_orientation.z]
    if msg.joint_angles:
        d["joint_angles"] = dict(msg.joint_angles)
    if msg.foot_positions:
        d["foot_positions"] = {
            k: [v.x, v.y, v.z] for k, v in msg.foot_positions.items()}
    if msg.foot_contacts:
        d["foot_contacts"] = dict(msg.foot_contacts)
    return d


def encode_robots(robots: dict, msgs=None):
    """snapshot_payload(world) 的 {rid: {...}} → 有序消息列表。"""
    out = msgs if msgs is not None else []
    for rid in sorted(robots):
        out.append(encode_robot_snapshot(rid, robots[rid]))
    return out


# --------------------------------------------------------------------------
# 激光雷达 / 通信链路 / 交通代理
# --------------------------------------------------------------------------


def encode_lidar(rid: str, d: dict, msg: pb.LidarScan | None = None
                 ) -> pb.LidarScan:
    m = msg if msg is not None else pb.LidarScan()
    m.robot_id = rid
    for a, dist in d.get("rays", []):
        r = m.rays.add()
        r.angle, r.dist = float(a), float(dist)
    m.max_range = float(d.get("max_range", 0.0))
    return m


def encode_lidar_map(lidar: dict) -> dict:
    """frame["lidar"] 的 {rid: payload} → proto map 字段视图。"""
    return {rid: encode_lidar(rid, d) for rid, d in lidar.items()}


def decode_lidar(msg: pb.LidarScan) -> dict:
    return {
        "rays": [[r.angle, r.dist] for r in msg.rays],
        "max_range": msg.max_range,
    }


def encode_comm_link(d: dict, msg: pb.CommLink | None = None) -> pb.CommLink:
    m = msg if msg is not None else pb.CommLink()
    m.tx, m.rx = str(d["tx"]), str(d["rx"])
    m.up = bool(d["up"])
    for f in ("snr_db", "path_gain_db", "delay_ms",
              "capacity_bps", "distance_m"):
        _set_opt(m, f, d.get(f))
    m.los = bool(d.get("los", False))
    return m


def encode_comm_links(links: list) -> list:
    return [encode_comm_link(d) for d in links]


def decode_comm_link(msg: pb.CommLink) -> dict:
    return {
        "tx": msg.tx, "rx": msg.rx, "up": msg.up,
        "snr_db": _opt_out(msg, "snr_db"),
        "path_gain_db": _opt_out(msg, "path_gain_db"),
        "delay_ms": _opt_out(msg, "delay_ms"),
        "capacity_bps": _opt_out(msg, "capacity_bps"),
        "distance_m": _opt_out(msg, "distance_m"),
        "los": msg.los,
    }


def encode_traffic(agents: list) -> list:
    out = []
    for d in agents:
        m = pb.TrafficAgentState()
        m.id = str(d["id"])
        _vec2(m.pos, d["pos"])
        m.heading = float(d["heading"])
        m.speed = float(d["speed"])
        out.append(m)
    return out


def decode_traffic(msgs) -> list:
    return [{
        "id": m.id,
        "pos": [m.pos.x, m.pos.y],
        "heading": m.heading,
        "speed": m.speed,
    } for m in msgs]


# --------------------------------------------------------------------------
# 静态场景（created）
# --------------------------------------------------------------------------


def _encode_terrain(d: dict) -> pb.TerrainPayload:
    m = pb.TerrainPayload()
    for s in d.get("splats", []):
        sp = m.splats.add()
        _vec3(sp.position, s["position"])
        _vec3(sp.scale, s["scale"])
        sp.opacity = float(s["opacity"])
    m.ground_level = float(d.get("ground_level", 0.0))
    return m


def _decode_terrain(msg: pb.TerrainPayload) -> dict:
    return {
        "splats": [{
            "position": [s.position.x, s.position.y, s.position.z],
            "scale": [s.scale.x, s.scale.y, s.scale.z],
            "opacity": s.opacity,
        } for s in msg.splats],
        "ground_level": msg.ground_level,
    }


def _encode_city(d: dict) -> pb.CityPayload:
    m = pb.CityPayload()
    if not d:
        return m
    for b in d.get("buildings", []):
        bm = m.buildings.add()
        for p in b["footprint"]:
            _vec2(bm.footprint.add(), p)
        bm.height = float(b["height"])
        style = {k: v for k, v in b.items()
                 if k not in ("footprint", "height")}
        _struct(bm.style, style)
    for r in d.get("roads", []):
        rm = m.roads.add()
        for p in r["points"]:
            _vec2(rm.points.add(), p)
        rm.road_type = str(r.get("road_type", ""))
        rm.width = float(r.get("width", 0.0))
    _struct(m.detail, d.get("detail"))
    return m


def _decode_city(msg: pb.CityPayload) -> dict:
    if not (msg.buildings or msg.roads):
        return {}
    buildings = []
    for b in msg.buildings:
        entry = {
            "footprint": [[p.x, p.y] for p in b.footprint],
            "height": b.height,
        }
        if b.HasField("style") and len(b.style) > 0:
            entry.update(MessageToDict(b.style))
        buildings.append(entry)
    roads = [{
        "points": [[p.x, p.y] for p in r.points],
        "road_type": r.road_type,
        "width": r.width,
    } for r in msg.roads]
    out = {"buildings": buildings, "roads": roads}
    if msg.HasField("detail") and len(msg.detail) > 0:
        out["detail"] = MessageToDict(msg.detail)
    return out


def encode_created(desc: dict, terrain: dict, city: dict,
                   twin_sync: dict | None = None) -> pb.CreateWorld:
    """app.py create 应答 → proto。

    ``desc`` = SimSession.describe() 的顶层 dict（robots/algorithms/dt/
    has_comm/has_traffic/is_twin）。
    """
    m = pb.CreateWorld()
    m.type = "created"
    for r in desc.get("robots", []):
        encode_robot_snapshot(r["id"], r, m.desc.robots.add())
    m.desc.algorithms.extend(str(a) for a in desc.get("algorithms", []))
    m.desc.dt = float(desc.get("dt", 0.1))
    m.desc.has_comm = bool(desc.get("has_comm", False))
    m.desc.has_traffic = bool(desc.get("has_traffic", False))
    m.desc.is_twin = bool(desc.get("is_twin", False))
    m.terrain.CopyFrom(_encode_terrain(terrain or {}))
    m.city.CopyFrom(_encode_city(city or {}))
    _struct(m.twin_sync, twin_sync or {})
    return m


def decode_created(msg: pb.CreateWorld) -> dict:
    """还原为 app.py created 消息的扁平形状（type/robots/.../terrain/city）。"""
    out = {
        "type": "created",
        "robots": [{
            "id": r.id, "kind": r.kind,
            "position": [r.position.x, r.position.y, r.position.z],
        } for r in msg.desc.robots],
        "algorithms": list(msg.desc.algorithms),
        "dt": msg.desc.dt,
        "has_comm": msg.desc.has_comm,
        "has_traffic": msg.desc.has_traffic,
        "is_twin": msg.desc.is_twin,
        "terrain": _decode_terrain(msg.terrain),
        "city": _decode_city(msg.city),
    }
    if msg.HasField("twin_sync") and len(msg.twin_sync) > 0:
        out["twin_sync"] = MessageToDict(msg.twin_sync)
    return out


# --------------------------------------------------------------------------
# 仿真帧
# --------------------------------------------------------------------------


def encode_frame(d: dict) -> pb.SimFrame:
    """app.py step 应答的 "frame" dict → proto。"""
    m = pb.SimFrame()
    m.type = "frame"
    m.t = float(d["t"])
    m.step = int(d.get("step", 0))
    encode_robots(d.get("robots", {}), m.robots)
    for rid, scan in (d.get("lidar") or {}).items():
        encode_lidar(rid, scan, m.lidar[rid])
    for link in d.get("comm_links") or []:
        encode_comm_link(link, m.comm_links.add())
    for ta in encode_traffic(d.get("traffic") or []):
        m.traffic.add().CopyFrom(ta)
    _struct(m.algorithms, d.get("algorithms"))
    _struct(m.kpi, d.get("kpi"))
    _struct(m.actions, d.get("actions"))
    return m


def decode_frame(msg: pb.SimFrame) -> dict:
    return {
        "type": "frame",
        "t": msg.t,
        "step": msg.step,
        "robots": {r.id: decode_robot_snapshot(r) for r in msg.robots},
        "lidar": {rid: decode_lidar(scan)
                  for rid, scan in msg.lidar.items()},
        "comm_links": [decode_comm_link(l) for l in msg.comm_links],
        "traffic": decode_traffic(msg.traffic),
        "algorithms": MessageToDict(msg.algorithms)
        if msg.HasField("algorithms") and len(msg.algorithms) else {},
        "kpi": MessageToDict(msg.kpi)
        if msg.HasField("kpi") and len(msg.kpi) else {},
        "actions": MessageToDict(msg.actions)
        if msg.HasField("actions") and len(msg.actions) else {},
    }


# --------------------------------------------------------------------------
# 控制命令
# --------------------------------------------------------------------------


def encode_command(d: dict) -> pb.ControlCommand:
    """WS 客户端消息（create/step/pause/reset dict）→ proto。"""
    m = pb.ControlCommand()
    m.type = str(d.get("type", ""))
    if m.type == "create":
        _struct(m.create.config, d.get("config"))
    elif m.type == "step":
        m.step.n = int(d.get("n", 1))
    return m


def decode_command(msg: pb.ControlCommand) -> dict:
    d = {"type": msg.type}
    if msg.type == "create" and msg.create.HasField("config"):
        d["config"] = MessageToDict(msg.create.config)
    elif msg.type == "step":
        d["n"] = msg.step.n
    return d


# --------------------------------------------------------------------------
# 信封
# --------------------------------------------------------------------------


def wrap(body_msg) -> pb.BridgeMessage:
    """把任一消息体装进 BridgeMessage 信封（oneof 自动按类型落位）。"""
    env = pb.BridgeMessage()
    field = {
        pb.CreateWorld: "created",
        pb.SimFrame: "frame",
        pb.ControlCommand: "command",
        pb.ErrorReply: "error",
        pb.PausedReply: "paused",
    }[type(body_msg)]
    getattr(env, field).CopyFrom(body_msg)
    return env


def unwrap(env: pb.BridgeMessage):
    """取出信封内的消息体；空信封返回 None。"""
    for field in ("created", "frame", "command", "error", "paused"):
        if env.HasField(field):
            return getattr(env, field)
    return None
