"""
Computer-vision algorithm family (functional design §5.3),
``kind="vision"``.

* :class:`ProjectionDetector` — geometric 2.5-D detection baseline:
    a depth image is segmented by depth-discontinuity connected
    components; each component becomes a bounding box with a median
    depth, back-projected to a world position.  The output contract
    matches :class:`~algorithms.base.DetectionBase` results.
* :class:`VisualOdometry` — 2-D scan-matching odometry: consecutive
    lidar scans are aligned with a small point-to-point ICP seeded by
    the gyro, producing a running pose estimate plus drift metrics
    (the camera-feature variant of the design is approximated by scan
    matching because the platform's cameras expose no feature tracks —
    documented deviation, same output contract).
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Optional

import numpy as np

from algorithms.base import AlgorithmBase, AlgorithmOutput
from simlab.registry import register

if TYPE_CHECKING:
    from simlab.world import World


@register("vision", "projection_detector")
class ProjectionDetector(AlgorithmBase):
    """
    Depth-image detection by connected components over depth bins.

    Setup config: ``robot_id``, ``stride`` (camera render stride),
    ``depth_bins`` (component granularity, default 0.5 m),
    ``min_pixels`` (smallest accepted component).

    Output ``data["detections"]``: list of dicts with image-space
    ``(u0, v0, u1, v1)``, median depth and world position.
    """
    kind = "vision"
    name = "projection_detector"

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.robot_id = self.cfg.get("robot_id",
                                     next(iter(world.robots), None))
        self.depth_bins = float(self.cfg.get("depth_bins", 0.5))
        self.min_pixels = int(self.cfg.get("min_pixels", 6))
        self._detections: list[dict] = []
        self._seen = 0

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        from sensors import MonocularCamera, CameraExtrinsics

        robot = world.robots.get(self.robot_id)
        if robot is None:
            return AlgorithmOutput()
        # forward-looking mounting: optical +Z along the body heading,
        # image-down toward the ground (roll -90° + yaw -90° composition)
        cam = MonocularCamera(
            width=64, height=48, fov_deg=90.0,
            extrinsics=CameraExtrinsics(
                translation=np.array([0.2, 0.0, 0.4]),
                euler=np.array([-np.pi / 2, 0.0, -np.pi / 2])))
        frame = cam.render(world.env, robot.position,
                           robot.state.base_orientation)
        if frame.depth is None:
            return AlgorithmOutput()
        depth = np.where(np.isfinite(frame.depth), frame.depth, np.inf)
        self._seen += 1
        R_cam, t_cam = cam.world_camera_transform(
            robot.position, robot.state.base_orientation)

        # quantise depth into bins; each bin becomes a label image and
        # components are extracted with a simple two-pass flood fill
        detections = []
        H, W = depth.shape
        visited = np.zeros_like(depth, dtype=bool)
        for i in range(H):
            for j in range(W):
                if visited[i, j] or not np.isfinite(depth[i, j]):
                    continue
                # flood fill within ±depth_bins of the seed
                stack = [(i, j)]
                component = []
                visited[i, j] = True
                z0 = depth[i, j]
                while stack:
                    y, x = stack.pop()
                    component.append((y, x))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < H and 0 <= xx < W and not visited[yy, xx] \
                                and np.isfinite(depth[yy, xx]) \
                                and abs(depth[yy, xx] - z0) <= self.depth_bins:
                            visited[yy, xx] = True
                            stack.append((yy, xx))
                if len(component) < self.min_pixels:
                    continue
                ys = [c[0] for c in component]
                xs = [c[1] for c in component]
                zs = [depth[c[0], c[1]] for c in component]
                u0, u1 = min(xs), max(xs)
                v0, v1 = min(ys), max(ys)
                zmed = float(np.median(zs))
                # back-project the box centre through the full camera
                # transform (convention-free: optical x right, y down,
                # z forward → world)
                intr = cam.intrinsics
                u_c = (u0 + u1) / 2
                v_c = (v0 + v1) / 2
                p_cam = np.array([(u_c - intr.cx) / intr.fx * zmed,
                                  (v_c - intr.cy) / intr.fy * zmed,
                                  zmed])
                p_world = R_cam @ p_cam + t_cam
                detections.append({
                    "bbox": [float(u0), float(v0), float(u1), float(v1)],
                    "median_depth": zmed,
                    "n_pixels": len(component),
                    "world_pos": [float(v) for v in p_world],
                })
        self._detections = detections
        return AlgorithmOutput(data={"detections": detections})

    def metrics(self) -> dict:
        return {"vision.n_detections": float(len(self._detections)),
                "vision.frames": float(self._seen)}


@register("vision", "vo")
class VisualOdometry(AlgorithmBase):
    """
    Scan-matching odometry: consecutive 2-D lidar scans are aligned with
    point-to-point ICP; the estimated relative motion (Δθ, Δxy) is
    accumulated into a running pose estimate with drift metrics.

    Convention: with ``P`` the previous scan and ``Q`` the current scan
    (both in their own sensor frames), the robot's relative motion
    (R, t) satisfies ``Q ≈ R·P + t``; ICP recovers it directly and the
    pose estimate integrates ``t`` and ``atan2(R₁₀, R₀₀)``.
    """
    kind = "vision"
    name = "vo"

    #: ICP iterations per step
    ICP_ITERS = 10

    def setup(self, world: "World", cfg: Optional[dict] = None) -> None:
        super().setup(world, cfg)
        self.robot_id = self.cfg.get("robot_id",
                                     next(iter(world.robots), None))
        self.pose_est = np.zeros(3)          # (x, y, yaw)
        self._last_scan: Optional[np.ndarray] = None
        self._drifts: list[float] = []

    # ------------------------------------------------------------------

    @staticmethod
    def _scan_points(lidar: np.ndarray, max_range: float) -> np.ndarray:
        """(n,2) angle/range scan → hit points in the sensor frame."""
        rays = np.asarray(lidar, dtype=float)
        mask = rays[:, 1] < max_range - 1e-6
        a, r = rays[mask, 0], rays[mask, 1]
        return np.stack([r * np.cos(a), r * np.sin(a)], axis=1)

    @classmethod
    def _icp(cls, src: np.ndarray, dst: np.ndarray) -> tuple[float, np.ndarray]:
        """
        Direct point-to-point ICP: align ``src`` onto ``dst`` and return
        the total rigid motion ``(theta, t)`` with ``dst ≈ R(theta)·src + t``.
        Each iteration re-estimates the transform from scratch via SVD on
        the current correspondences (no incremental composition to drift).
        """
        theta, t = 0.0, np.zeros(2)
        for _ in range(cls.ICP_ITERS):
            c, s = np.cos(theta), np.sin(theta)
            R = np.array([[c, -s], [s, c]])
            moved = src @ R.T + t
            # brute-force nearest neighbours (scans are small)
            d2 = ((moved[:, None, :] - dst[None, :, :]) ** 2).sum(-1)
            nn = d2.argmin(axis=1)
            a, b = src, dst[nn]
            ca, cb = a.mean(0), b.mean(0)
            H = (a - ca).T @ (b - cb)
            U, _, Vt = np.linalg.svd(H)
            R_new = Vt.T @ U.T
            if np.linalg.det(R_new) < 0:                 # reflection guard
                Vt[-1] *= -1
                R_new = Vt.T @ U.T
            t_new = cb - ca @ R_new.T
            theta_new = float(np.arctan2(R_new[1, 0], R_new[0, 0]))
            if abs(theta_new - theta) < 1e-7 and \
                    np.linalg.norm(t_new - t) < 1e-7:
                theta, t = theta_new, t_new
                break
            theta, t = theta_new, t_new
        return theta, t

    def step(self, world: "World", observations: dict) -> AlgorithmOutput:
        obs = observations.get(self.robot_id, {})
        robot = world.robots.get(self.robot_id)
        if robot is None or "lidar" not in obs:
            return AlgorithmOutput()
        max_range = float(obs.get("lidar_max_range", 5.0))
        pts = self._scan_points(obs["lidar"], max_range)
        if pts.shape[0] < 8:
            return AlgorithmOutput()

        if self._last_scan is not None:
            dtheta, dt = self._icp(self._last_scan, pts)
            # ICP 求解的是 dst ≈ R(dtheta)·src + t，而 src/dst 是**各自
            # 机体系**下的两帧扫描。代入 p_k = R(θ_k)ᵀ(w−x_k) 可得
            # R_icp = R(Δθ)ᵀ、t_icp = −R_{k+1}ᵀ·Δx_world——即机器人运动
            # 是该刚体变换的**逆**：Δyaw = −dtheta，机体系位移 =
            # −R(dtheta)ᵀ·dt。直接积分 dtheta/dt 会让直行估计成倒退、
            # 右转估计成左转（符号全反）。
            d_yaw = -dtheta
            c, s = np.cos(dtheta), np.sin(dtheta)
            t_body = -np.array([[c, s], [-s, c]]) @ dt   # −R(dtheta)ᵀ·dt
            cy, sy = np.cos(self.pose_est[2]), np.sin(self.pose_est[2])
            R_yaw = np.array([[cy, -sy], [sy, cy]])
            self.pose_est[:2] += R_yaw @ t_body
            self.pose_est[2] += d_yaw
        self._last_scan = pts

        drift = float(np.linalg.norm(self.pose_est[:2]
                                     - robot.position[:2]))
        self._drifts.append(drift)
        return AlgorithmOutput(
            data={"pose_est": self.pose_est.copy(), "drift": drift})

    def metrics(self) -> dict:
        return {"vision.vo_drift_mean": float(np.mean(self._drifts))
                if self._drifts else 0.0,
                "vision.vo_drift_max": float(np.max(self._drifts))
                if self._drifts else 0.0}
