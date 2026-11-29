"""Demo 8 —— 十类机器人任务全景 · 家庭段（9–10 段，AIRobotSim 原生内核）。

家庭人形服务机器人（Unitree G1，biped 内核 IK 驱动步态）完成物品递送；
室内巡检无人机（UAV 内核速度模型）完成房间安防巡检。
与城市段不同：这两段完全由仓库原生机器人内核驱动（不依赖外部引擎），
逐连杆三维线框渲染，右下副面板为俯瞰路径小图。

输出：output_demos/demo8_home_segments.mp4（2 段 × ~20 s）
"""

import math
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                "..", ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import demo_kit as dk  # noqa: E402

import matplotlib  # noqa: E402
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from mpl_toolkits.mplot3d.art3d import Poly3DCollection  # noqa: E402

from robots.biped import Biped  # noqa: E402
from robots.mobile_base import UAV  # noqa: E402
from core.math_utils import rot_axis_angle  # noqa: E402

FPS = 15
SEG_SEC = 22.0
CARD_SEC = 2.0

# ---- 家庭场景（米，X 东 Y 北 Z 上，房间 6 × 5 m） -----------------------
FURNITURE = [
    # (cx, cy, cz, ex, ey, ez, 名字)
    (-1.9, -1.85, 0.38, 1.1, 0.45, 0.38, "沙发"),
    (-0.9, -0.9, 0.23, 0.55, 0.35, 0.23, "茶几"),
    (2.35, -2.05, 0.9, 0.22, 0.8, 0.9, "书架"),
    (1.2, 1.45, 0.38, 0.75, 0.45, 0.38, "餐桌"),
    (0.35, 1.9, 0.25, 0.35, 0.3, 0.25, "座椅"),
    (2.0, 1.95, 0.3, 1.0, 0.25, 0.3, "电视柜"),
]
ROOM_W, ROOM_H = 6.0, 5.0


# ----------------------------------------------------------------------
# 双足：步态模式生成器（脚部落点 → 内核 IK → 关节角）
# ----------------------------------------------------------------------
def chain_positions(robot, leg_name):
    """复算一条腿的运动链，返回 [髋, 膝, 足] 世界坐标列表。"""
    leg = robot.legs[leg_name]
    Tb = robot.base_transform()
    pos = Tb.apply(leg.hip_offset.reshape(1, 3))[0]
    R = Tb.R.copy()
    pts = [pos.copy()]
    for i, joint in enumerate(leg.joints):
        pos = pos + R @ joint.offset
        R = rot_axis_angle(R @ joint.axis, joint.angle) @ R
        if i >= 1 and (i - 1) < len(leg.link_lengths):
            pos = pos + R @ np.array([0, 0, -1]) * leg.link_lengths[i - 1]
            pts.append(pos.copy())
    return pts


class BipedWalker:
    """简易双足步态：摆动腿正弦抬腿，站立腿固定，躯干起伏。"""

    STRIDE = 0.26          # 步长
    STEP_T = 0.62          # 单步时长
    LIFT = 0.09            # 抬脚高度

    def __init__(self, robot: Biped):
        self.robot = robot
        self.t = 0.0
        p = robot.state.base_position
        self.feet = {"leg_L": p + np.array([0.05, 0.12, 0]),
                     "leg_R": p + np.array([0.05, -0.12, 0])}
        self.next_foot = "leg_L"

    def step(self, dt, moving: bool):
        """推进步态；moving=False 时原地站定（双脚贴地）。"""
        if not moving:
            self._solve()
            return
        swing = self.next_foot
        stance = "leg_R" if swing == "leg_L" else "leg_L"
        u = (self.t % self.STEP_T) / self.STEP_T
        if u < 1e-6:                       # 起新步：确定落脚点
            yaw = self.robot.state.base_orientation[2]
            fwd = np.array([math.cos(yaw), math.sin(yaw)])
            side = np.array([-fwd[1], fwd[0]]) * (0.12 if swing == "leg_L"
                                                  else -0.12)
            base = self.robot.state.base_position[:2]
            self._from = self.feet[swing].copy()
            self._to = base + fwd * self.STRIDE + side
        # 摆动脚插值 + 抬起
        f = self.feet[swing]
        f[:2] = (1 - u) * self._from[:2] + u * self._to[:2]
        f[2] = self.LIFT * math.sin(math.pi * u)
        # 躯干：前进 + 起伏
        yaw = self.robot.state.base_orientation[2]
        v = self.STRIDE / self.STEP_T
        self.robot.state.base_position[:2] += \
            np.array([math.cos(yaw), math.sin(yaw)]) * v * dt
        self.robot.state.base_position[2] = \
            self.robot.base_height + 0.025 * math.sin(2 * math.pi *
                                                      (self.t / self.STEP_T))
        self.t += dt
        if u >= 1.0 - 1e-6:
            f[2] = 0.0
            self.next_foot = stance
        self._solve()

    def _solve(self):
        for name, foot in self.feet.items():
            ang = self.robot.leg_inverse_kinematics(name, foot.copy())
            if ang is not None:
                self.robot.set_joint_angles(name, ang)


# ----------------------------------------------------------------------
# 三维渲染
# ----------------------------------------------------------------------
def draw_box(ax, cx, cy, cz, ex, ey, ez, color, lw=0.8, alpha=0.12):
    x0, x1 = cx - ex, cx + ex
    y0, y1 = cy - ey, cy + ey
    z0, z1 = cz - ez, cz + ez
    verts = [[(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
             [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
             [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
             [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
             [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)]]
    ax.add_collection3d(Poly3DCollection(
        verts, facecolors=(0.25, 0.55, 0.9, alpha),
        edgecolors=color, linewidths=lw))


def render_scene(ax, cam_azim, cam_elev, focus):
    """家庭场景静态部分。"""
    ax.set_facecolor("#0d0f14")
    # 地板网格
    gx = np.linspace(-ROOM_W / 2, ROOM_W / 2, 13)
    gy = np.linspace(-ROOM_H / 2, ROOM_H / 2, 11)
    for x in gx:
        ax.plot([x, x], [-ROOM_H / 2, ROOM_H / 2], zs=0, color="#2a3040", lw=0.5)
    for y in gy:
        ax.plot([-ROOM_W / 2, ROOM_W / 2], [y, y], zs=0, color="#2a3040", lw=0.5)
    # 墙线
    ax.plot([-ROOM_W / 2, ROOM_W / 2, ROOM_W / 2, -ROOM_W / 2, -ROOM_W / 2],
            [-ROOM_H / 2, -ROOM_H / 2, ROOM_H / 2, ROOM_H / 2, -ROOM_H / 2],
            zs=0, color="#3a4458", lw=1.2)
    for _, f in enumerate(FURNITURE):
        draw_box(ax, *f[:6], color="#6d86ad")
    ax.set_xlim(-3.4, 3.4); ax.set_ylim(-3.0, 3.0); ax.set_zlim(0, 2.4)
    ax.set_axis_off()
    ax.view_init(elev=cam_elev, azim=cam_azim)
    ax.set_proj_type("ortho")
    # 轻微跟随焦点
    ax.set_xlim(focus[0] - 3.0, focus[0] + 3.0)
    ax.set_ylim(focus[1] - 2.8, focus[1] + 2.8)


def draw_biped(ax, robot):
    """躯干 + 双腿线框。"""
    p = robot.state.base_position
    yaw = robot.state.base_orientation[2]
    c, s = math.cos(yaw), math.sin(yaw)
    R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    # 躯干（髋部 → 头部）
    torso = [p, p + R @ np.array([0, 0, 0.52])]
    head = torso[1] + R @ np.array([0, 0, 0.09])
    ax.plot([torso[0][0], torso[1][0]], [torso[0][1], torso[1][1]],
            [torso[0][2], torso[1][2]], color="#ffb340", lw=5)
    ax.scatter([head[0]], [head[1]], [head[2]], color="#ffd28a", s=40)
    # 肩线 + 手臂
    sh = p + R @ np.array([0, 0, 0.46])
    for sign in (1, -1):
        hand = sh + R @ np.array([-0.06, sign * 0.26, -0.18])
        ax.plot([sh[0], hand[0]], [sh[1], hand[1]], [sh[2], hand[2]],
                color="#e8a030", lw=2.5)
    # 双腿
    for leg_name, color in (("leg_L", "#4fc3f7"), ("leg_R", "#4f8ff7")):
        pts = chain_positions(robot, leg_name)
        xs, ys, zs = [q[0] for q in pts], [q[1] for q in pts], \
            [q[2] for q in pts]
        ax.plot(xs, ys, zs, color=color, lw=4)
        ax.scatter(xs[1:], ys[1:], zs[1:], color=color, s=18)


def draw_uav(ax, uav, spin):
    """四旋翼：机身 + 四臂 + 旋翼盘。"""
    p = uav.state.base_position
    r, pch, yaw = uav.state.base_orientation
    c, s = math.cos(yaw), math.sin(yaw)
    Ryaw = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    # 姿态倾斜（视觉）
    Rtilt = np.array([[1, 0, 0], [0, math.cos(r), -math.sin(r)], [0,
                      math.sin(r), math.cos(r)]]) @ \
        np.array([[math.cos(pch), 0, math.sin(pch)], [0, 1, 0],
                  [-math.sin(pch), 0, math.cos(pch)]])
    R = Ryaw @ Rtilt
    body = [p + R @ np.array([0.14, 0, 0]), p + R @ np.array([-0.14, 0, 0])]
    ax.plot([body[0][0], body[1][0]], [body[0][1], body[1][1]],
            [body[0][2], body[1][2]], color="#40c4a0", lw=4)
    for dx, dy in ((0.16, 0.16), (0.16, -0.16), (-0.16, -0.16), (-0.16, 0.16)):
        arm_end = p + R @ np.array([dx, dy, 0])
        ax.plot([p[0], arm_end[0]], [p[1], arm_end[1]], [p[2], arm_end[2]],
                color="#2a8f75", lw=2)
        th = np.linspace(0, 2 * math.pi, 24) + spin[0]
        rr = 0.085
        rotor = [arm_end + R @ np.array([rr * math.cos(a), rr * math.sin(a),
                                         0.02]) for a in th]
        ax.plot([q[0] for q in rotor], [q[1] for q in rotor],
                [q[2] for q in rotor], color="#7fe8cc", lw=1.2)
    # 下视传感器光束（扫描示意）
    ax.plot([p[0], p[0]], [p[1], p[1]], [p[2], 0],
            color="#40ffb0", lw=0.8, linestyle="--", alpha=0.6)


def topview_panel(trail, marker, waypoints, wp_idx, wsize=(dk.PANEL_W,
                                                           dk.PANEL_H)):
    """俯瞰小图：房间 + 家具 + 路径 + 当前位置。"""
    fig = plt.figure(figsize=(wsize[0] / 100, wsize[1] / 100), dpi=100)
    ax = fig.add_subplot(111)
    ax.set_facecolor("#10131a")
    ax.set_xlim(-ROOM_W / 2 - 0.3, ROOM_W / 2 + 0.3)
    ax.set_ylim(-ROOM_H / 2 - 0.3, ROOM_H / 2 + 0.3)
    ax.set_aspect("equal")
    ax.set_xticks([]); ax.set_yticks([])
    for sp in ("top", "right", "bottom", "left"):
        ax.spines[sp].set_color("#2a3040")
    for _, f in enumerate(FURNITURE):
        ax.add_patch(plt.Rectangle((f[0] - f[3], f[1] - f[4]),
                                   2 * f[3], 2 * f[4],
                                   facecolor="#1b2534", edgecolor="#4a5f80"))
    if len(trail) > 1:
        ax.plot([q[0] for q in trail], [q[1] for q in trail],
                color="#3ddc97", lw=1.4, alpha=0.8)
    for i, w in enumerate(waypoints):
        done = i < wp_idx
        ax.scatter([w[0]], [w[1]], s=70 if i == wp_idx else 36,
                   color=("#7ee8b0" if done else "#c8a340"
                          if i == wp_idx else "#555f70"),
                   marker=("*" if i == wp_idx else "s"), zorder=3)
    ax.scatter([marker[0]], [marker[1]], s=60, color="#ff7043", zorder=4)
    fig.tight_layout(pad=0.2)
    fig.canvas.draw()
    img = np.asarray(fig.canvas.buffer_rgba())[:, :, :3][:, :, ::-1].copy()
    plt.close(fig)
    return img


def title_card(canvas, seg):
    card = np.zeros_like(canvas)
    dk.put_text(card, f"{seg['idx']:02d} / 10", (60, 110), size=40,
                color=(120, 200, 120), bold=True)
    dk.put_text(card, seg["name"], (60, 190), size=52, bold=True)
    dk.put_text(card, f"环境  {seg['env']}   ·   形态  {seg['form']}",
                (60, 300), size=26, color=(200, 200, 200))
    dk.put_text(card, f"任务  {seg['task']}", (60, 345), size=26,
                color=(160, 255, 160))
    cv2.rectangle(card, (48, 96), (48 + 620, 96 + 250), (90, 90, 90), 1)
    dk.put_text(card, dk.BRAND, (dk.CANVAS_W - 14 - len(dk.BRAND) * 11,
                                 dk.CANVAS_H - 30), size=18, bold=True)
    return card


def task_panel(seg, phase_i, extra_lines):
    panel = np.full((dk.PANEL_H, dk.PANEL_W, 3), 24, np.uint8)
    dk.put_text(panel, "任务阶段", (12, 10), size=20, bold=True)
    for k, ph in enumerate(seg["phases"]):
        tag = "●" if k == phase_i else ("✓" if k < phase_i else "○")
        color = (255, 220, 90) if k == phase_i else (
            (120, 220, 120) if k < phase_i else (150, 150, 150))
        dk.put_text(panel, f"{tag} {ph}", (12, 44 + k * 28), size=14,
                    color=color)
    for i, line in enumerate(extra_lines):
        dk.put_text(panel, line, (12, 136 + i * 22), size=13,
                    color=(170, 200, 170))
    dk.put_text(panel, "AIRobotSim 原生内核 · FK 逐连杆渲染",
                (12, dk.PANEL_H - 22), size=12, color=(120, 120, 120))
    return panel


def render_frame(ax, seg, phase_i, extra, topimg, card_u, azim, elev,
                 drawer, focus):
    ax.clear()
    render_scene(ax, azim, elev, focus)
    drawer(ax)
    ax.figure.canvas.draw()
    main = np.asarray(ax.figure.canvas.buffer_rgba())[:, :, :3][:, :, ::-1]
    main = cv2.resize(main.copy(), (dk.MAIN_W, dk.MAIN_H))
    panel = task_panel(seg, phase_i, extra)
    canvas = dk.composite(main, topimg, panel)
    dk.title_bar(canvas, f"{seg['idx']}/10 · {seg['name']}",
                 f"{seg['env']} · {seg['task']}")
    dk.panel_label(canvas, "俯瞰路径", 10, dk.MAIN_H + 6)
    dk.panel_label(canvas, "任务阶段", dk.PANEL_W + 10, dk.MAIN_H + 6)
    dk.status_line(canvas, seg["phases"][phase_i])
    if card_u < 1.0:
        canvas = title_card(canvas, seg)
    return canvas


# ----------------------------------------------------------------------
def segment_biped(rec, seg):
    """第 9 段：G1 人形 · 物品递送。

    注：base_height=0.58 使髋高（0.50m）小于腿长（0.60m），站立/行走
    IK 可达——默认 0.72 下髋高 0.64 > 腿长，IK 会静默失败（代码审查 H1）。
    """
    robot = Biped(base_height=0.58,
                  base_position=np.array([-1.7, -0.4, 0.58]))
    robot.state.base_orientation[2] = math.pi / 2       # 朝 +Y
    walker = BipedWalker(robot)
    waypoints = [(-0.9, -0.1), (1.6, -1.2), (0.4, 0.6)]
    phases_at = [(0, 5.0, "取物"), (5.0, 11.5, "送达"), (11.5, SEG_SEC, "返回")]
    trail, wp_i = [], 0
    carrying = [False]
    total = int(SEG_SEC * FPS)
    card_f = int(CARD_SEC * FPS)

    fig = plt.figure(figsize=(dk.MAIN_W / 100, dk.MAIN_H / 100), dpi=100)
    ax = fig.add_subplot(111, projection="3d")

    def drawer(a):
        draw_biped(a, robot)
        if carrying[0]:                    # 携带物品（手前方小盒）
            p = robot.state.base_position
            yaw = robot.state.base_orientation[2]
            box_c = p + np.array([math.cos(yaw), math.sin(yaw), 0]) * 0.32 \
                + np.array([0, 0, 0.24])
            draw_box(a, box_c[0], box_c[1], box_c[2], 0.06, 0.06, 0.06,
                     color="#7ee88f", lw=1.0, alpha=0.6)

    for f in range(total):
        t = f / FPS
        # 路点跟随 + 停靠作业
        if wp_i < len(waypoints):
            tgt = np.array(waypoints[wp_i])
            d = np.linalg.norm(robot.state.base_position[:2] - tgt)
            if d < 0.22:
                if wp_i == 0:
                    wp_i += 1; carrying[0] = True     # 茶几取物
                elif wp_i == 1:
                    wp_i += 1; carrying[0] = False    # 书架放置
                else:
                    wp_i += 1
            else:
                want = math.atan2(*(tgt - robot.state.base_position[:2])
                                  [::-1])
                yaw = robot.state.base_orientation[2]
                err = (want - yaw + math.pi) % (2 * math.pi) - math.pi
                robot.state.base_orientation[2] = yaw + \
                    max(-1.5, min(1.5, 2.2 * err)) / FPS
        phase_i = 0 if t < 5.0 else (1 if t < 11.5 else 2)
        moving = (0.3 < t < 4.9) or (5.6 < t < 11.2) or (12.2 < t < 17.0)
        walker.step(1.0 / FPS, moving)

        trail.append(robot.state.base_position.copy())
        p = robot.state.base_position
        topimg = topview_panel(trail, p, waypoints, wp_i)
        azim = -60 + 18 * math.sin(2 * math.pi * t / 30)
        canvas = render_frame(ax, seg, phase_i,
                              [f"步速 0.42 m/s · 双足 IK 步态",
                               f"位置 ({p[0]:+.1f}, {p[1]:+.1f}) m",
                               "携带物品: " + ("是" if carrying[0] else "否")],
                              topimg, min(1.0, f / card_f), azim, 20,
                              drawer, p[:2])
        rec.write(canvas)
    plt.close(fig)


def segment_uav(rec, seg):
    """第 10 段：室内巡检无人机。"""
    uav = UAV(base_position=np.array([-0.2, 2.0, 0.15]))
    route = [(-2.2, 1.8), (-2.2, -1.8), (2.3, -1.9), (2.3, 1.8), (0.0, 0.0)]
    checks = ["门窗状态 ✓", "客厅烟感 ✓", "厨房燃气 ✓", "阳台锁闭 ✓",
              "返航降落"]
    trail, wp_i = [], 0
    spin = [0.0]
    hover = [0.0]
    total = int(SEG_SEC * FPS)
    card_f = int(CARD_SEC * FPS)

    fig = plt.figure(figsize=(dk.MAIN_W / 100, dk.MAIN_H / 100), dpi=100)
    ax = fig.add_subplot(111, projection="3d")

    def drawer(a):
        draw_uav(a, uav, spin)

    for f in range(total):
        t = f / FPS
        # 起飞 → 巡检 → 降落
        target_z = 0.15 if t > 19.2 else (1.45 if t > 2.0 else
                                          min(1.45, 0.15 + (t - 0.8) * 0.9))
        # 航点控制（机体系速度指令）
        vx = vy = 0.0
        if 2.0 < t < 19.0:
            tgt = np.array(route[wp_i])
            pos = uav.state.base_position
            to_go = tgt - pos[:2]
            if np.linalg.norm(to_go) < 0.18:
                if hover[0] == 0.0:
                    hover[0] = t                          # 开始悬停检查
                elif t - hover[0] > 1.4:
                    hover[0] = 0.0
                    if wp_i < len(route) - 1:
                        wp_i += 1
            else:
                yaw = uav.yaw
                want = math.atan2(to_go[1], to_go[0])
                err = (want - yaw + math.pi) % (2 * math.pi) - math.pi
                uav.state.base_orientation[2] += \
                    max(-1.8, min(1.8, 2.5 * err)) / FPS
                v = min(0.85, 0.9 * np.linalg.norm(to_go))
                vx, vy = v * math.cos(err), v * math.sin(err)
        vz = (target_z - uav.state.base_position[2]) * 1.4
        # 姿态：随加速度示意倾斜
        uav.set_attitude(roll=-0.14 * vy, pitch=0.14 * vx)
        uav.step(1.0 / FPS, vx=vx, vy=vy, vz=vz)
        spin[0] += 0.55

        trail.append(uav.state.base_position.copy())
        pos = uav.state.base_position
        phase_i = 0 if t < 3.0 else (1 if t < 19.0 else 2)
        checking = hover[0] > 0 and wp_i < 4
        extra = [f"高度 {pos[2]:.2f} m · 巡航 0.85 m/s",
                 f"位置 ({pos[0]:+.1f}, {pos[1]:+.1f}) m",
                 "当前检查: " + (checks[wp_i] if checking or wp_i >= 4
                                 else "—")]
        topimg = topview_panel(trail, pos, route, wp_i)
        azim = -55 + 20 * math.sin(2 * math.pi * t / 28)
        canvas = render_frame(ax, seg, phase_i, extra, topimg,
                              min(1.0, f / card_f), azim, 22, drawer,
                              pos[:2])
        rec.write(canvas)
    plt.close(fig)


SEG_9 = dict(idx=9, name="家庭人形服务机器人", env="家庭", form="双足人形",
             task="家庭助理 · 物品递送",
             phases=["前往茶几取物", "递送物品至书架", "放置完成 · 返回待命"])
SEG_10 = dict(idx=10, name="室内巡检无人机", env="家庭", form="四旋翼",
              task="室内安防巡检",
              phases=["起飞 · 开始巡检", "逐点检查 · 门窗/烟感/燃气",
                      "巡检完成 · 返航降落"])


def main():
    with dk.Recorder("demo8_home_segments.mp4", FPS) as rec:
        print("segment 9: 家庭人形服务机器人 (G1 FK)")
        segment_biped(rec, SEG_9)
        print("segment 10: 室内巡检无人机 (UAV 内核)")
        segment_uav(rec, SEG_10)
    print(f"done: {rec.path}")


if __name__ == "__main__":
    main()
