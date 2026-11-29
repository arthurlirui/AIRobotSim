"""demo 视频共用工具：项目品牌、中文 HUD 渲染、录像封装。

所有 demo 视频的画面文字统一使用项目名 + 版本号（AIRobotSim v1.0.0），
画面内不出现底层引擎等第三方名称。
"""

import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------- 项目品牌
PROJECT = "AIRobotSim"
VERSION = "1.0.0"
BRAND = f"{PROJECT} v{VERSION}"

REPO = "/home/pz03-b-003-pcl/code/AIRobotSim"
PKG_PYTHONAPI = os.path.join(
    "/home/pz03-b-003-pcl/tools/Carla-1.0-Linux-Shipping",
    "PythonAPI", "carla")
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output_demos")

# 统一画布：上 800x450 主画面 + 下 400x225 x2 副面板
MAIN_W, MAIN_H = 800, 450
PANEL_W, PANEL_H = 400, 225
CANVAS_W = MAIN_W
CANVAS_H = MAIN_H + PANEL_H

_FONT_CACHE = {}


def _font(size, bold=False):
    key = (size, bold)
    if key not in _FONT_CACHE:
        path = ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc" if bold
                else "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")
        _FONT_CACHE[key] = ImageFont.truetype(path, size)
    return _FONT_CACHE[key]


def put_text(canvas, text, org, size=22, color=(255, 255, 255), bold=False,
             shadow=True):
    """在 BGR 画布上绘制中文文本（PIL 渲染），org 为左上角 (x, y)。"""
    img = Image.fromarray(cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(img)
    if shadow:  # 描边阴影，保证任意背景可读
        draw.text(org, text, font=_font(size, bold), fill=(0, 0, 0),
                  stroke_width=1, stroke_fill=(0, 0, 0))
    draw.text(org, text, font=_font(size, bold), fill=color[::-1])  # RGB
    canvas[:] = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)


def title_bar(canvas, title, subtitle=""):
    """顶部标题栏 + 底部品牌水印。"""
    bar = np.zeros((44, CANVAS_W, 3), np.uint8)
    canvas[0:44] = cv2.addWeighted(canvas[0:44], 0.45, bar, 0.55, 0)
    put_text(canvas, title, (14, 9), size=24, bold=True)
    if subtitle:
        put_text(canvas, subtitle, (CANVAS_W - 14 - len(subtitle) * 13, 12),
                 size=18, color=(210, 210, 210))
    # 品牌水印（右下角）
    put_text(canvas, BRAND, (CANVAS_W - 14 - len(BRAND) * 11, CANVAS_H - 30),
             size=18, color=(240, 240, 240), bold=True)


def status_line(canvas, text, y=None, x=14, size=20):
    """底部状态行（叠在主画面底部）。"""
    if y is None:
        y = MAIN_H - 30
    put_text(canvas, text, (x, y), size=size, color=(120, 255, 120))


def panel_label(canvas, text, x, y):
    put_text(canvas, text, (x, y), size=16, color=(200, 200, 200))


class Recorder:
    """cv2 视频录制封装。"""

    def __init__(self, name, fps=15):
        os.makedirs(OUT_DIR, exist_ok=True)
        self.path = os.path.join(OUT_DIR, name)
        # 高度取偶数，兼容部分编码器
        self.size = (CANVAS_W, CANVAS_H - (CANVAS_H % 2))
        self.writer = cv2.VideoWriter(
            self.path, cv2.VideoWriter_fourcc(*"mp4v"), fps, self.size)

    def write(self, canvas):
        self.writer.write(canvas[:self.size[1]])

    def release(self):
        self.writer.release()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.release()


def composite(main, panel_l, panel_r):
    """主画面 + 两个副面板拼合成统一画布。"""
    canvas = np.zeros((CANVAS_H, CANVAS_W, 3), np.uint8)
    canvas[0:MAIN_H, 0:MAIN_W] = main
    if panel_l is not None:
        ph, pw = panel_l.shape[:2]
        canvas[MAIN_H:MAIN_H + ph, 0:pw] = panel_l
    if panel_r is not None:
        ph, pw = panel_r.shape[:2]
        canvas[MAIN_H:MAIN_H + ph, CANVAS_W - pw:CANVAS_W] = panel_r
    return canvas


def spawn_fleet(world, bp_lib, n, start_sp, colors=None, gap_m=9.0):
    """沿道路向后间隔排布 n 台车（编队观感），返回生成成功列表。"""
    spawned = []
    wp = world.get_map().get_waypoint(start_sp.location)
    cursor = wp
    for i in range(n):
        bp = bp_lib.find("vehicle.tesla.model3")
        if colors:
            bp.set_attribute("color", colors[i % len(colors)])
        tr = cursor.transform
        tr.location.z += 0.3
        v = world.try_spawn_actor(bp, tr)
        if v is not None:
            v.set_autopilot(True)
            spawned.append(v)
        nxt = list(cursor.previous(gap_m))
        cursor = nxt[0] if nxt else cursor
    return spawned
