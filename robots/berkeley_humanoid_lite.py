"""
Berkeley Humanoid Lite — 开源低成本 3D 打印人形机器人（真实规格模型）.

Kit: https://github.com/HybridRobotics/berkeley-humanoid-lite (MIT)
Paper: "Demonstrating Berkeley Humanoid Lite" (arXiv:2504.17249, RSS 2025)
Official URDF/MJCF: berkeley-humanoid-lite-assets (CC BY-SA 4.0)
Local copy of the upstream project: external/berkeley-humanoid-lite (git submodule)

Real hardware specifications (from the paper / official URDF):
  Height: 0.8 m (standing, with arms)     Weight: 16.33 kg (22-DoF full kit)
  Cost: < $5,000 (~$4,312 BOM, US prices)
  DoF: 22 actuated — 12 leg (6 per leg) + 10 arm (5 per arm)
  Locomotion config (this module): 12-DoF biped, 11.34 kg without arms
  Actuators: custom 3D-printed cycloidal-gearbox modules
             10× "6512" (legs, MAD M6C12 150KV BLDC) + 12× "5010" (arms),
             each with ST B-G431B-ESC1 driver + AS5600 encoder
  Sensors: BNO085 IMU + per-joint AS5600 magnetic encoders
  Compute: Intel N95 mini-PC, 4× 1 Mbps CAN buses, 250 Hz control,
           RL locomotion policy at 25 Hz (rsl_rl PPO, Isaac Lab)

Kinematics below are extracted from the official URDF zero pose
(berkeley_humanoid_lite_biped.urdf):
  Hip roll joints:      ±0.08 m lateral offset (hip width 0.16 m),
                        hip pitch center 0.45 m above ground (zero pose)
  Thigh (hip→knee):     0.15 m
  Shank (knee→ankle):   0.16 m
  Ankle→foot sole:      ~0.08 m
  Joint limits: hip yaw ±0.98 rad (asymmetric per side), hip pitch
                -1.90~+0.98 rad, knee 0~2.44 rad

Coordinate convention (Z-up), same as robots/biped.py:
  X = forward, Y = left, Z = up

Simplification (mirrors the Unitree G1 treatment in biped.py): the 6-DoF
leg (hip roll/yaw/pitch + knee + ankle pitch/roll) is reduced to the
3-DoF chain (hip yaw + hip pitch + knee) handled analytically by the base
class IK; the ankle pitch/roll segment is folded into the shank link
(shank_length = 0.16 + 0.08), so the modeled "foot" is the foot sole.
"""

from __future__ import annotations

import numpy as np
from .robot_base import LeggedRobot, Leg, Joint

# Full-kit specs, kept as class-level reference data
KIT_INFO = {
    "name": "Berkeley Humanoid Lite",
    "repo": "https://github.com/HybridRobotics/berkeley-humanoid-lite",
    "paper": "arXiv:2504.17249",
    "license": "MIT (code) / CC BY-SA 4.0 (assets)",
    "height_m": 0.80,
    "mass_full_kg": 16.33,          # 22-DoF (arms included)
    "mass_biped_kg": 11.34,         # 12-DoF locomotion config
    "cost_usd": 4312,               # sub-$5k target
    "dof": 22,
    "leg_dof": 12,
    "actuators": "10x 6512 + 12x 5010 (3D-printed cycloidal gearbox)",
    "onboard_compute": "Intel N95 mini-PC, 4x CAN @ 250 Hz",
    "rl_policy": "rsl_rl PPO (Isaac Lab), 25 Hz onboard",
}


class BerkeleyHumanoidLite(LeggedRobot):
    """Berkeley Humanoid Lite humanoid (real-spec, 12-DoF biped config)."""

    def __init__(self, name: str = "BerkeleyHumanoidLite",
                 mass: float = KIT_INFO["mass_biped_kg"],
                 hip_width: float = 0.16, thigh_length: float = 0.15,
                 shank_length: float = 0.24, base_height: float = 0.45,
                 base_position=None):
        """
        Args:
            mass: total robot mass (kg); 11.34 kg biped config (no arms),
                  16.33 kg for the full 22-DoF kit
            hip_width: distance between left/right hip joints (m), URDF: 0.16
            thigh_length: hip→knee link length (m), URDF: 0.15
            shank_length: knee→foot-sole length (m) — URDF shank 0.16 plus
                          the folded ankle/foot segment ~0.08
            base_height: nominal pelvis/torso-frame height above ground (m);
                         hip pitch center sits base_height - 0.09 above ground
        """
        self.hip_width = hip_width
        self.thigh_length = thigh_length
        self.shank_length = shank_length
        self.base_height = base_height
        # Hip pitch center is 0.09 m below the base frame in the URDF
        # (base z=0.54 ↔ hip pitch z=0.45 in zero pose)
        self.hip_drop = 0.09
        if base_position is None:
            base_position = np.array([0.0, 0.0, base_height])
        super().__init__(name, mass, base_position)

    @property
    def n_legs(self) -> int:
        return 2

    def _build_legs(self):
        """Build left and right legs with BHL joint ranges (from URDF)."""
        # Hip-yaw limits are asymmetric per side in the URDF:
        #   left (-0.981748, 0.589049), right (-0.589049, 0.981748)
        yaw_limits = {"L": (-0.981748, 0.589049), "R": (-0.589049, 0.981748)}
        for side, sign in [("L", 1), ("R", -1)]:
            leg = Leg(
                name=f"leg_{side}",
                # Hip (pitch center) offset: below base, laterally offset.
                # URDF: hip roll at (-0.029, ±0.08, 0.5426) with base frame
                # 0.09 m above the hip pitch center.
                hip_offset=np.array([-0.029, sign * self.hip_width / 2, -self.hip_drop]),
                joints=[
                    # Hip yaw (Z axis)
                    Joint(name=f"{side}_hip_yaw", axis=np.array([0, 0, 1]),
                          limits=yaw_limits[side]),
                    # Hip pitch (Y axis): -1.898 ~ +0.982 rad
                    Joint(name=f"{side}_hip_pitch", axis=np.array([0, 1, 0]),
                          limits=(-1.898, 0.982)),
                    # Knee pitch (Y axis): 0 ~ 2.443 rad
                    Joint(name=f"{side}_knee", axis=np.array([0, 1, 0]),
                          limits=(-0.0, 2.443)),
                ],
                link_lengths=[self.thigh_length, self.shank_length],
            )
            self.legs[leg.name] = leg

        self._set_standing_pose()

    def _set_standing_pose(self):
        """Set joint angles so the robot stands on both feet (knees bent).

        With hip 0.36 m above ground and thigh+shank = 0.39 m the stance
        has a ~47° knee bend — matching the real robot's crouched ready pose
        rather than the unreachable straight-leg zero pose.
        """
        for name in self.legs:
            foot_target = np.array([
                self.state.base_position[0],
                self.legs[name].hip_offset[1] + self.state.base_position[1],
                0.0  # ground level (foot sole)
            ])
            angles = self.leg_inverse_kinematics(name, foot_target)
            if angles:
                self.set_joint_angles(name, angles)
        self.update_foot_positions()
        for name in self.legs:
            self.state.foot_contacts[name] = True

    # ------------------------------------------------------------------
    # Kit reference
    # ------------------------------------------------------------------

    @staticmethod
    def kit_info() -> dict:
        """Published specifications of the physical kit (see KIT_INFO)."""
        return dict(KIT_INFO)
