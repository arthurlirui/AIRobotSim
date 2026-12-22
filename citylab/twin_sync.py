"""
TwinSync: real-world data injection and twin calibration (functional
design §7.3).

Design constraint (from the design doc): TwinSync only **injects and
calibrates state** — it never drives the physics stepping directly, so a
twin-form run stays fully reproducible and real vs simulated data are
always explicitly distinguishable.

Data channels:

* **traffic state** — per-road-edge real speeds / densities arriving from
  loop detectors or floating-car data.  ``speed_ratio`` (real / free-flow)
  calibrates the twin's traffic agents on that edge.
* **environment** — light / rain / temperature parameters that feed the
  sensor models (e.g. LiDAR rain attenuation).
* **demand** — OD-level vehicle counts scaling the flow density.

Transport is deliberately pluggable: :meth:`attach_mqtt` wires a live
feed when ``paho-mqtt`` and a broker exist, and the plain
``update_*`` methods drive the same state machine from replayed logs or
test fixtures — same code path, no broker required.
"""

from __future__ import annotations

from typing import Any, Optional


class TwinSync:
    """Real-data state store + calibration hooks for the twin."""

    def __init__(self):
        self.traffic_state: dict[str, dict] = {}
        self.environment: dict[str, Any] = {}
        self.demand: dict[str, float] = {}
        self._injections: list[dict] = []
        self._mqtt = None

    # ------------------------------------------------------------------
    # Traffic calibration
    # ------------------------------------------------------------------

    def update_traffic_state(self, edge_id: str, speed: float,
                             density: float = 0.0,
                             free_flow_speed: float = 8.0) -> None:
        """
        Record a real-world observation for one road edge.

        ``speed_ratio = speed / free_flow_speed`` is what the twin
        consumes (TwinWorld scales agents on that edge by it).
        """
        ratio = float(speed) / max(float(free_flow_speed), 1e-6)
        self.traffic_state[str(edge_id)] = {
            "speed": float(speed),
            "density": float(density),
            "speed_ratio": float(ratio),
        }
        self._log("traffic", edge_id)

    def has_traffic_state(self) -> bool:
        return bool(self.traffic_state)

    # ------------------------------------------------------------------
    # Environment + demand
    # ------------------------------------------------------------------

    def inject_environment(self, params: dict) -> None:
        """Environment parameters consumed by the sensor models."""
        self.environment.update({str(k): v for k, v in params.items()})
        self._log("environment", None)

    def calibrate_demand(self, od_counts: dict) -> None:
        """OD-level counts (vehicles/hour) for flow-density calibration."""
        self.demand.update({str(k): float(v) for k, v in od_counts.items()})
        self._log("demand", None)

    # ------------------------------------------------------------------
    # Live transport (optional)
    # ------------------------------------------------------------------

    def attach_mqtt(self, url: str, topics: dict) -> bool:
        """
        Wire a live MQTT feed.  Returns True when the client connected;
        False (and no crash) when ``paho-mqtt`` is unavailable — the
        manual update_* path keeps working either way.
        """
        try:
            import paho.mqtt.client as mqtt  # optional dependency
        except ImportError:
            return False

        # paho-mqtt ≥2.0 要求显式 CallbackAPIVersion；1.x 没有该参数
        try:
            client = mqtt.Client(
                callback_api_version=mqtt.CallbackAPIVersion.VERSION1)
        except (AttributeError, TypeError):
            client = mqtt.Client()

        def _on_message(_c, _u, msg):
            import json
            try:
                payload = json.loads(msg.payload)
            except ValueError:
                return
            if not isinstance(payload, dict):
                return
            topic = msg.topic
            try:
                if topic == topics.get("traffic"):
                    self.update_traffic_state(**payload)
                elif topic == topics.get("environment"):
                    self.inject_environment(payload)
                elif topic == topics.get("demand"):
                    self.calibrate_demand(payload)
            except TypeError:
                # 消息体带了未知字段（**payload 展开）：丢帧而不是
                # 让回调线程崩掉整个网络循环
                return

        client.on_message = _on_message
        # subscribe 必须在 on_connect 回调里做：connect 之前 subscribe
        # 会被 paho 直接丢弃（返回 MQTT_ERR_NO_CONN），此前订阅静默失效
        def _on_connect(_c, _userdata, _flags, rc, _properties=None):
            if rc == 0:
                for t in topics.values():
                    client.subscribe(t)
        client.on_connect = _on_connect
        try:
            client.connect(url.split("//")[-1].split(":")[0],
                           int(url.split(":")[-1]) if ":" in url else 1883)
            client.loop_start()
        except Exception:
            return False
        self._mqtt = client
        return True

    # ------------------------------------------------------------------
    # Deviation report
    # ------------------------------------------------------------------

    def export_diff(self, twin_edge_speeds: dict) -> dict:
        """
        Real-vs-twin deviation on every calibrated edge.

        ``twin_edge_speeds`` maps the same edge keys to the twin's
        current mean agent speed (TwinWorld assembles it).
        """
        diffs = {}
        for edge_id, state in self.traffic_state.items():
            twin = twin_edge_speeds.get(edge_id)
            diffs[edge_id] = {
                "real_speed": state["speed"],
                "twin_speed": twin,
                "abs_diff": None if twin is None
                else abs(twin - state["speed"]),
            }
        return {
            "edges": diffs,
            "n_calibrated": len(diffs),
            "mean_abs_diff": float(
                sum(d["abs_diff"] for d in diffs.values()
                    if d["abs_diff"] is not None)
                / max(sum(1 for d in diffs.values()
                          if d["abs_diff"] is not None), 1)),
            "n_injections": len(self._injections),
        }

    def _log(self, channel: str, key) -> None:
        self._injections.append({"channel": channel, "key": key})
