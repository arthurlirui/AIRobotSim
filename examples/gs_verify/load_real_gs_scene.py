"""真实 3DGS 重建数据 → AIRobotSim 原生仿真验证。

用 Xgrids 示例包里的真实 3DGS 重建场景（240 万高斯点 PLY）加载进
AIRobotSim 的 GaussianSplatEnv，验证三件事：
  1. 真实重建地形的高度查询（height_at）→ 高度图
  2. 真实几何的射线查询（ray_cast）→ 360° 激光扫描剖面
  3. 真实几何驱动的通信 LOS/NLOS 仿真（GeometricLOSChannel）
     —— NR 软惩罚 vs mmWave 硬阻断的对比

输出：~/tools/gs-verify/output/{heightmap.png, ray_scan.png, 结果文本}
"""

import os
import sys
import time

import cv2
import numpy as np

REPO = "/home/pz03-b-003-pcl/code/AIRobotSim"
sys.path.insert(0, REPO)

from core.gaussian_splat_env import GaussianSplat, GaussianSplatEnv  # noqa: E402
from comm import Pose  # noqa: E402
from comm.channel.statistical import NRChannel, MmWaveChannel  # noqa: E402
from comm.channel.geometric_los import GeometricLOSChannel  # noqa: E402

PLY = ("/home/pz03-b-003-pcl/tools/3dgs-unreal-example/Content/"
       "3DGSData/scene/scene_0.ply")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output")
MAX_SPLATS = 20_000
OPACITY_MIN = 0.50
# 该样例 PLY 是归一化坐标（范围 ~2×1×2 m），×10 恢复米制尺度
# （归一化重建接入仿真时本就需要尺度还原）
METRIC_SCALE = 10.0


# ----------------------------------------------------------------------
def read_3dgs_ply(path):
    """解析标准 3DGS binary PLY → dict of arrays."""
    with open(path, "rb") as f:
        props, n = [], None
        while True:
            line = f.readline().decode("ascii", errors="ignore").strip()
            if line.startswith("element vertex"):
                n = int(line.split()[-1])
            elif line.startswith("property"):
                props.append(line.split()[-1])
            elif line == "end_header":
                break
        data = np.fromfile(f, dtype=np.float32,
                           count=n * len(props)).reshape(n, len(props))
    return data, {p: i for i, p in enumerate(props)}


def quat_to_rot(q):
    """(N,4) 四元数 (w,x,y,z) → (N,3,3) 旋转矩阵。"""
    w, x, y, z = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    R = np.empty((len(q), 3, 3), dtype=np.float32)
    R[:, 0, 0] = 1 - 2 * (y * y + z * z)
    R[:, 0, 1] = 2 * (x * y - w * z)
    R[:, 0, 2] = 2 * (x * z + w * y)
    R[:, 1, 0] = 2 * (x * y + w * z)
    R[:, 1, 1] = 1 - 2 * (x * x + z * z)
    R[:, 1, 2] = 2 * (y * z - w * x)
    R[:, 2, 0] = 2 * (x * z - w * y)
    R[:, 2, 1] = 2 * (y * z + w * x)
    R[:, 2, 2] = 1 - 2 * (x * x + y * y)
    return R


def load_env():
    t0 = time.time()
    data, idx = read_3dgs_ply(PLY)
    n_raw = len(data)
    xyz = data[:, [idx["x"], idx["y"], idx["z"]]].astype(np.float64)
    scales = np.exp(data[:, [idx["scale_0"], idx["scale_1"],
                             idx["scale_2"]]].astype(np.float64))
    opacity = 1.0 / (1.0 + np.exp(-data[:, idx["opacity"]].astype(np.float64)))
    f_dc = data[:, [idx["f_dc_0"], idx["f_dc_1"],
                    idx["f_dc_2"]]].astype(np.float64)
    colors = np.clip(0.5 + 0.2820948 * f_dc, 0, 1)
    quats = data[:, [idx["rot_0"], idx["rot_1"],
                     idx["rot_2"], idx["rot_3"]]]
    print(f"[{time.time()-t0:5.1f}s] PLY parsed: {n_raw:,} gaussians")

    # 自动判定 up 轴（范围最小的轴），重映射使 env 坐标 Z 朝上
    ranges = xyz.max(axis=0) - xyz.min(axis=0)
    up = int(np.argmin(ranges))
    if up != 2:
        perm = [a for a in (0, 1, 2) if a != up] + [up]
        xyz = xyz[:, perm]
        scales = scales[:, perm]
        R = quat_to_rot(quats)
        R = R[:, perm, :][:, :, perm]          # 同步旋转矩阵基
        print(f"up axis remap: axis {up} -> z  "
              f"(ranges x={ranges[0]:.0f} y={ranges[1]:.0f} "
              f"z={ranges[2]:.0f})")
    else:
        R = quat_to_rot(quats)

    # 过滤低不透明度 + 控制规模
    keep = opacity > OPACITY_MIN
    n_op = int(keep.sum())
    if n_op > MAX_SPLATS:
        sel = np.flatnonzero(keep)
        sel = np.random.default_rng(0).choice(sel, MAX_SPLATS,
                                              replace=False)
        keep = np.zeros(len(data), bool)
        keep[sel] = True
    print(f"[{time.time()-t0:5.1f}s] after opacity>{OPACITY_MIN}: {n_op:,} "
          f"-> keep {int(keep.sum()):,}")

    xyz, scales, R = xyz[keep], scales[keep], R[keep]
    opacity_k, colors_k = opacity[keep], colors[keep]

    # 恢复米制尺度（位置与半轴同倍缩放，几何相似）
    xyz = xyz * METRIC_SCALE
    scales = scales * METRIC_SCALE
    print(f"[{time.time()-t0:5.1f}s] metric scale x{METRIC_SCALE} applied")

    splats = [
        GaussianSplat(position=xyz[i], scale=scales[i], rotation=R[i],
                      opacity=float(opacity_k[i]), color=colors_k[i])
        for i in range(len(xyz))
    ]
    env = GaussianSplatEnv(splats=splats)
    print(f"[{time.time()-t0:5.1f}s] env built, grid cells: "
          f"{len(env._grid):,}")
    bbox = np.array([xyz.min(axis=0), xyz.max(axis=0)])
    print(f"scene bbox (env coords, z-up): "
          f"x[{bbox[0,0]:.0f},{bbox[1,0]:.0f}] "
          f"y[{bbox[0,1]:.0f},{bbox[1,1]:.0f}] "
          f"z[{bbox[0,2]:.0f},{bbox[1,2]:.0f}]")
    return env, bbox


# ----------------------------------------------------------------------
def make_heightmap(env, bbox, out_png):
    """粗网格高度采样 → 伪彩高度图。"""
    t0 = time.time()
    # 测速：先 200 个采样点
    rng = np.random.default_rng(1)
    xs_probe = np.linspace(bbox[0, 0] + 2, bbox[1, 0] - 2, 20)
    ys_probe = np.linspace(bbox[0, 1] + 2, bbox[1, 1] - 2, 10)
    t1 = time.time()
    for x in xs_probe:
        for y in ys_probe:
            env.height_at(x, y)
    per_query = (time.time() - t1) / 200
    res = int(min(90, max(40, 40 / max(per_query, 1e-4) / 60 * 100)))
    res = min(res, 90)
    print(f"height_at: {per_query*1e3:.1f} ms/query -> grid {res}x{res}")

    xs = np.linspace(bbox[0, 0], bbox[1, 0], res)
    ys = np.linspace(bbox[0, 1], bbox[1, 1], res)
    H = np.zeros((res, res))
    for i, y in enumerate(ys):
        for j, x in enumerate(xs):
            H[i, j] = env.height_at(x, y)
    lo, hi = np.percentile(H, [2, 98])
    img = cv2.applyColorMap(
        (np.clip((H - lo) / max(hi - lo, 1e-6), 0, 1) * 255
         ).astype(np.uint8), cv2.COLORMAP_TURBO)
    cv2.imwrite(out_png, img)
    print(f"[{time.time()-t0:5.1f}s] heightmap saved: {out_png} "
          f"(z range in view: {lo:.1f}~{hi:.1f} m)")
    return H, xs, ys


def ray_scan(env, center, out_png, n_rays=180, max_range=12.0):
    """从场景中心做 360° 水平射线扫描（激光雷达式）。"""
    t0 = time.time()
    origin_z = env.height_at(center[0], center[1]) + 1.0
    angles = np.linspace(0, 2 * np.pi, n_rays, endpoint=False)
    dists = []
    for a in angles:
        d = np.array([np.cos(a), np.sin(a), 0.0])
        t = env.ray_cast(np.array([center[0], center[1], origin_z]), d,
                         max_dist=max_range)
        dists.append(max_range if t is None or not np.isfinite(t) else t)
    dists = np.array(dists)
    hit = dists < max_range
    print(f"[{time.time()-t0:5.1f}s] ray scan: {int(hit.sum())}/{n_rays} "
          f"rays hit, mean dist {dists[hit].mean() if hit.any() else 0:.1f} m"
          f", free (>= {max_range} m): {int((~hit).sum())}")

    # BEV 可视化
    side = 640
    s = side / 2 / max_range
    img = np.full((side, side, 3), 25, np.uint8)
    cv2.circle(img, (side // 2, side // 2), 3, (0, 0, 255), -1)
    for a, d in zip(angles, dists):
        px = int(side / 2 + d * np.sin(a) * s)
        py = int(side / 2 - d * np.cos(a) * s)
        color = (80, 220, 80) if d < max_range else (120, 120, 120)
        cv2.circle(img, (px, py), 2, color, -1)
    cv2.imwrite(out_png, img)
    print(f"ray scan saved: {out_png}")
    return angles, dists


def find_comm_pairs(env, bbox, n_try=80):
    """在场景中自动找一对通视(LOS)与一对遮挡(NLOS)的节点对。"""
    rng = np.random.default_rng(2)
    cx, cy = (bbox[0, 0] + bbox[1, 0]) / 2, (bbox[0, 1] + bbox[1, 1]) / 2
    span_x, span_y = (bbox[1, 0] - bbox[0, 0]), (bbox[1, 1] - bbox[0, 1])

    def sample_point():
        x = cx + rng.uniform(-0.3, 0.3) * span_x
        y = cy + rng.uniform(-0.3, 0.3) * span_y
        return np.array([x, y, env.height_at(x, y) + 1.5])

    def occluded(a, b):
        d = b - a
        L = float(np.linalg.norm(d))
        t = env.ray_cast(a, d / L, max_dist=L)
        return t is not None and np.isfinite(t) and t < L - 0.5

    los_pair = nlos_pair = None
    for _ in range(n_try):
        a, b = sample_point(), sample_point()
        L = float(np.linalg.norm(a - b))
        if not (3.0 < L < 12.0):
            continue
        if occluded(a, b):
            if nlos_pair is None:
                nlos_pair = (a, b, L)
        else:
            if los_pair is None:
                los_pair = (a, b, L)
        if los_pair and nlos_pair:
            break
    return los_pair, nlos_pair


def comm_verify(env, los_pair, nlos_pair):
    print("\n=== 通信 LOS/NLOS 仿真（真实重建几何驱动） ===")
    nr = GeometricLOSChannel(NRChannel(carrier_hz=3.5e9),
                             nlos_penalty_db=15.0)
    mmw = GeometricLOSChannel(MmWaveChannel(carrier_hz=28e9),
                              hard_block=True)

    def pose(p):
        return Pose(position=p)

    rows = []
    for name, pair in [("通视对", los_pair), ("遮挡对", nlos_pair)]:
        if pair is None:
            print(f"{name}: 未找到，跳过")
            continue
        a, b, L = pair
        s_nr = nr.generate(pose(a), pose(b), env=env)
        s_mw = mmw.generate(pose(a), pose(b), env=env)
        rows.append((name, L, s_nr, s_mw))
        print(f"{name} (距离 {L:.1f} m):")
        print(f"  NR 3.5GHz : LOS={s_nr.los}  "
              f"gain={s_nr.path_gain_db:7.1f} dB  "
              f"occluded={s_nr.metadata.get('occluded')}")
        print(f"  mmWave 28G : LOS={s_mw.los}  "
              f"gain={s_mw.path_gain_db:7.1f} dB  "
              f"{'→ 硬阻断断链' if not s_mw.is_up else ''}")
    return rows


def main():
    os.makedirs(OUT, exist_ok=True)
    env, bbox = load_env()

    H, xs, ys = make_heightmap(
        env, bbox, os.path.join(OUT, "heightmap.png"))
    center = ((bbox[0, 0] + bbox[1, 0]) / 2, (bbox[0, 1] + bbox[1, 1]) / 2)
    ray_scan(env, center, os.path.join(OUT, "ray_scan.png"))

    los_pair, nlos_pair = find_comm_pairs(env, bbox)
    print(f"comm pairs found: LOS={'yes' if los_pair else 'no'} "
          f"NLOS={'yes' if nlos_pair else 'no'}")
    rows = comm_verify(env, los_pair, nlos_pair)

    # 判定
    ok_height = H.std() > 0.05
    ok_comm = bool(rows) and any(
        r[2].metadata.get("occluded") for r in rows)
    print("\n=== 验证结论 ===")
    print(f"[{'PASS' if ok_height else 'FAIL'}] 真实重建地形高度查询 "
          f"(高度方差 {H.std():.2f})")
    print(f"[{'PASS' if ok_comm else 'WARN'}] 真实几何驱动 LOS/NLOS 通信仿真")
    print(f"output dir: {OUT}")


if __name__ == "__main__":
    main()
