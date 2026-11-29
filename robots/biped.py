"""
Bipedal robot — Unitree G1 humanoid (real-spec model).

Based on published Unitree G1 specifications:
  Height: 1.32 m (standing), Weight: 35 kg
  Leg length (thigh+shank): 0.60 m
  Hip width: ~0.24 m (from standing width 450 mm)
  DOF per leg: 6 (hip Y/P/R + knee + ankle P/R) — simplified to 3 (hip Y/P + knee)
  Max speed: 2 m/s
  Joint ranges: hip pitch ±154°, hip roll -30~+170°, hip yaw ±158°, knee 0~165°

Coordinate convention (Z-up):
  X = forward, Y = left, Z = up
"""

from __future__ import annotations

import numpy as np
from .robot_base import LeggedRobot, Leg, Joint


class Biped(LeggedRobot):
    """Unitree G1 humanoid robot (real-spec)."""

    def __init__(self, name: str = "UnitreeG1", mass: float = 35.0,
                 hip_width: float = 0.24, thigh_length: float = 0.30,
                 shank_length: float = 0.30, base_height: float = 0.62,
                 base_position=None):
        """
        Args:
            mass: total robot mass (kg), G1 = 35 kg
            hip_width: distance between left/right hip joints (m)
            thigh_length: thigh link length (m), G1 total leg = 0.60 m
            shank_length: shank link length (m)
            base_height: nominal hip height above ground (m).
                G1 直立髋高约 0.72 m，但髋关节相对基座还有 -0.08 m 偏置，
                直立高度下髋离地 0.64 m > 腿长 0.60 m，站立 IK 不可达。
                默认 0.62 m（髋离地 0.54 m）对应轻微屈膝的可行走姿态。
        """
        self.hip_width = hip_width
        self.thigh_length = thigh_length
        self.shank_length = shank_length
        self.base_height = base_height
        # 几何自洽校验：髋离地高度必须小于腿长（IK 可达的必要条件）
        hip_z = base_height - 0.08          # hip_offset z = -0.08
        leg_len = thigh_length + shank_length
        if hip_z > 0.98 * leg_len:
            raise ValueError(
                f"几何参数不可达：髋离地 {hip_z:.3f} m > 腿长 {leg_len:.3f} m"
                f"（base_height={base_height} 使站立 IK 必然失败，"
                f"请降到 ≤ {leg_len * 0.98 + 0.08:.3f}）")
        if base_position is None:
            base_position = np.array([0.0, 0.0, base_height])
        super().__init__(name, mass, base_position)

    @property
    def n_legs(self) -> int:
        return 2

    def _build_legs(self):
        """Build left and right legs with G1 joint ranges."""
        for side, sign in [("L", 1), ("R", -1)]:
            leg = Leg(
                name=f"leg_{side}",
                # Hip offset: hip is slightly below base center, laterally offset
                hip_offset=np.array([0.0, sign * self.hip_width / 2, -0.08]),
                joints=[
                    # Hip yaw (Z axis): ±158° ≈ ±2.76 rad
                    Joint(name=f"{side}_hip_yaw", axis=np.array([0, 0, 1]),
                          limits=(-2.76, 2.76)),
                    # Hip pitch (Y axis): ±154° ≈ ±2.69 rad
                    Joint(name=f"{side}_hip_pitch", axis=np.array([0, 1, 0]),
                          limits=(-2.69, 2.69)),
                    # Knee pitch (Y axis): 0~165° ≈ 0~2.88 rad
                    Joint(name=f"{side}_knee", axis=np.array([0, 1, 0]),
                          limits=(-0.05, 2.88)),
                ],
                link_lengths=[self.thigh_length, self.shank_length],
            )
            self.legs[leg.name] = leg

        self._set_standing_pose()

    def _set_standing_pose(self):
        """Set joint angles so the robot stands on both feet."""
        for name in self.legs:
            # Target foot position: below hip, on ground
            foot_target = np.array([
                self.state.base_position[0],
                self.legs[name].hip_offset[1] + self.state.base_position[1],
                0.0  # ground level
            ])
            angles = self.leg_inverse_kinematics(name, foot_target)
            if angles:
                self.set_joint_angles(name, angles)
            else:
                # IK 失败不再静默：这是几何参数自相矛盾的明确信号
                import warnings
                warnings.warn(
                    f"Biped._set_standing_pose: 腿 {name} 的站立目标不可达"
                    f"（foot_target={foot_target}），关节保持默认值——"
                    f"请检查 base_height 与腿长的自洽性",
                    stacklevel=2)
        self.update_foot_positions()
        for name in self.legs:
            self.state.foot_contacts[name] = True
