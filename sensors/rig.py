"""
Sensor rig: several sensors mounted on one body, captured with a shared
timestamp and per-sensor extrinsics.

The rig is the input side of sensor-fusion / VIO / sensor-planning
research (functional design §4.2): one :meth:`SensorRig.capture` call
renders every mounted sensor against the same world pose and returns a
synchronised frame package.  Sensor types are dispatched automatically:

===================  ==========================================
sensor type          capture call
===================  =========================================
CameraModel family   ``render(env, base_position, base_orientation, t)``
LidarSensor          ``scan(env, pose, orientation, t)``
ImuSensor            ``step(t, position, orientation)`` (stateful)
GpsSensor            ``fix(t, position)``
===================  ==========================================

Cameras carry their extrinsics internally (:class:`~sensors.base.
CameraExtrinsics`); the rig records every sensor's mounting transform in
one calibration summary so a stack can reason about the whole rig at
once.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional

import numpy as np

from sensors.base import CameraExtrinsics, CameraModel


@dataclass
class RigFrame:
    """One synchronised capture: shared timestamp + per-sensor frames."""
    t: float = 0.0
    sensors: dict[str, Any] = field(default_factory=dict)

    def __getitem__(self, name: str) -> Any:
        return self.sensors[name]

    def __contains__(self, name: str) -> bool:
        return name in self.sensors

    def keys(self):
        return self.sensors.keys()


class SensorRig:
    """A body-fixed bundle of sensors captured in lockstep."""

    def __init__(self, name: str = "rig"):
        self.name = name
        self._sensors: dict[str, Any] = {}
        self._extrinsics: dict[str, Optional[CameraExtrinsics]] = {}

    # ------------------------------------------------------------------
    # Mounting
    # ------------------------------------------------------------------

    def add(self, name: str, sensor: Any,
            extrinsics: Optional[CameraExtrinsics] = None) -> None:
        """
        Mount a sensor under ``name``.

        ``extrinsics`` is recorded in the calibration summary.  Cameras
        already own their extrinsics (``sensor.extrinsics`` wins); for
        stateless sensors (IMU / GPS) it is bookkeeping only.
        """
        if name in self._sensors:
            raise ValueError(f"sensor {name!r} already mounted")
        if isinstance(sensor, CameraModel) and sensor.extrinsics is not None \
                and extrinsics is None:
            extrinsics = sensor.extrinsics
        self._sensors[name] = sensor
        self._extrinsics[name] = extrinsics

    @property
    def sensor_names(self) -> list[str]:
        return list(self._sensors)

    def calibration(self) -> dict[str, dict]:
        """Mounting-transform summary of the whole rig."""
        out = {}
        for name, ext in self._extrinsics.items():
            if ext is None:
                out[name] = {"translation": [0.0, 0.0, 0.0],
                             "euler": [0.0, 0.0, 0.0]}
            else:
                out[name] = {
                    "translation": [float(x) for x in ext.translation],
                    "euler": [float(x) for x in ext.euler],
                }
        return out

    # ------------------------------------------------------------------
    # Capture
    # ------------------------------------------------------------------

    def capture(self, env, position, orientation=None,
                t: float = 0.0) -> RigFrame:
        """
        Synchronised capture of every mounted sensor at one body pose.

        ``position`` is the body position (3,) in ENU; ``orientation``
        the body ZYX Euler angles (defaults to level).  Sensors whose
        geometry depends on the environment are rendered against ``env``
        (a :class:`~core.gaussian_splat_env.GaussianSplatEnv` or a
        :class:`~citymap.citymap_api.CityMap`).
        """
        pos = np.asarray(position, dtype=float)
        ori = np.zeros(3) if orientation is None \
            else np.asarray(orientation, dtype=float)

        frame = RigFrame(t=float(t))
        for name, sensor in self._sensors.items():
            if isinstance(sensor, CameraModel):
                frame.sensors[name] = sensor.render(env, pos, ori, t=t)
            elif hasattr(sensor, "scan"):                     # LiDAR
                frame.sensors[name] = sensor.scan(env, pose=pos,
                                                  orientation=ori, t=t)
            elif hasattr(sensor, "step"):                     # IMU
                frame.sensors[name] = sensor.step(t, pos, ori)
            elif hasattr(sensor, "fix"):                      # GNSS
                frame.sensors[name] = sensor.fix(t, pos)
            else:
                raise TypeError(f"unknown sensor type for {name!r}: "
                                f"{type(sensor).__name__}")
        return frame

    def __len__(self) -> int:
        return len(self._sensors)

    def __repr__(self):
        kinds = {type(s).__name__ for s in self._sensors.values()}
        return f"<SensorRig {self.name!r}: {len(self)} sensors {sorted(kinds)}>"
