"""URDF → Blender armature → FBX（桌面端机器人资产离线管线）。

D0-3 降级决策的落地物：CARLA 1.0 已移除 URDF Importer，机器人 SkeletalMesh
改由本脚本离线生成——Python 内核仍是位姿权威（``AIRBridge.joint_angles``），
UE 侧只需按骨骼名映射应用变换，不需要运行时 URDF 能力。

用法（Blender ≥ 3.x headless）::

    blender --background --python desktop/tools/urdf_to_fbx.py -- \
        <robot.urdf> <out.fbx> [--joint-map <out.json>]

产物：
  1. ``out.fbx`` —— 每个 URDF link 一根骨骼（骨骼名 = link 名，根 link 为
     ``<root>``），带 <collision> 几何的 link 附带盒体/圆柱代理网格，
     可直接作为 SkeletalMesh 导入 UE / CARLA 工程；
  2. ``out.json``（默认与 fbx 同名）—— 关节映射 sidecar：每个 actuated
     joint 的 parent/child 骨骼名、旋转轴（child link 局部系）、限位——
     ``AIRRoboticsPlugin`` 按 (joint_name → child bone + axis) 应用内核角。

约定：
  - 零位姿 FK（所有 joint 角 = 0）下摆放骨骼；bone head = link frame 原点，
    tail = 子关节原点（叶 link 沿 +Y 取 0.05 m）；
  - URDF 与 Blender 同为 Z-up 右手系，FBX→UE 的坐标转换由导入器完成；
  - ``<visual>/<mesh>`` 不在此管线处理（代理网格足够 D1/D2 骨骼驱动验证，
    真实外观网格后续经 DAE/STL → Blender → FBX 增量补齐）。
"""

from __future__ import annotations

import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import bpy  # Blender 内置；仅在 headless 脚本进程里运行


# ---------------------------------------------------------------- URDF 解析

def _vec(text, default=(0.0, 0.0, 0.0)):
    parts = [float(v) for v in (text or "").split()] if text else []
    if not parts:
        return list(default)
    return parts


def _rpy_matrix(rpy):
    """URDF 固定轴 rpy → 3×3 旋转（R = Rz(yaw)·Ry(pitch)·Rx(roll)）。"""
    r, p, y = rpy
    cr, sr = math.cos(r), math.sin(r)
    cp, sp = math.cos(p), math.sin(p)
    cy, sy = math.cos(y), math.sin(y)
    rx = [[1, 0, 0], [0, cr, -sr], [0, sr, cr]]
    ry = [[cp, 0, sp], [0, 1, 0], [-sp, 0, cp]]
    rz = [[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]
    return _matmul(rz, _matmul(ry, rx))


def _matmul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)]
            for i in range(3)]


def _matvec(m, v):
    return [sum(m[i][k] * v[k] for k in range(3)) for i in range(3)]


def _origin_of(node):
    o = node.find("origin") if node is not None else None
    xyz = _vec(o.get("xyz") if o is not None else None)
    rpy = _vec(o.get("rpy") if o is not None else None)
    return xyz, _rpy_matrix(rpy)


def parse_urdf(path):
    root = ET.parse(path).getroot()
    links, joints = {}, {}
    for l in root.findall("link"):
        links[l.get("name")] = {
            "name": l.get("name"),
            "collisions": [],
        }
        for c in l.findall("collision"):
            xyz, rot = _origin_of(c)
            geom = c.find("geometry")
            entry = {"xyz": xyz, "rot": rot}
            if geom is not None:
                box = geom.find("box")
                cyl = geom.find("cylinder")
                sph = geom.find("sphere")
                if box is not None:
                    entry["kind"] = "box"
                    entry["size"] = _vec(box.get("size"), (0.05, 0.05, 0.05))
                elif cyl is not None:
                    entry["kind"] = "cylinder"
                    entry["radius"] = float(cyl.get("radius", "0.02"))
                    entry["length"] = float(cyl.get("length", "0.1"))
                elif sph is not None:
                    entry["kind"] = "sphere"
                    entry["radius"] = float(sph.get("radius", "0.02"))
            if "kind" in entry:
                links[l.get("name")]["collisions"].append(entry)
    for j in root.findall("joint"):
        axis_node = j.find("axis")
        joints[j.get("name")] = {
            "name": j.get("name"),
            "type": j.get("type"),
            "parent": j.find("parent").get("link"),
            "child": j.find("child").get("link"),
            "origin": _origin_of(j),
            "axis": _vec(axis_node.get("xyz") if axis_node is not None else None,
                         (1.0, 0.0, 0.0)),
            "limit": None,
        }
        lim = j.find("limit")
        if lim is not None:
            joints[j.get("name")]["limit"] = {
                "lower": float(lim.get("lower", "-3.14")),
                "upper": float(lim.get("upper", "3.14")),
            }
    return root.get("name", Path(path).stem), links, joints


# ------------------------------------------------------------- 零位姿 FK

def fk_world_frames(links, joints):
    """零位姿下每个 link 的世界平移 + 旋转（URDF Z-up 右手系）。"""
    children = {j["child"]: j for j in joints.values()}
    roots = [n for n in links if n not in children]
    if len(roots) != 1:
        raise SystemExit(f"expect single root link, got {roots}")
    frames = {roots[0]: ([0.0, 0.0, 0.0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]])}
    queue = [roots[0]]
    visited = {roots[0]}
    while queue:
        parent = queue.pop(0)
        pxyz, prot = frames[parent]
        for j in joints.values():
            if j["parent"] != parent:
                continue
            if j["child"] in visited:
                # 关节成环或一个 link 有两个父关节：不做 BFS 会死循环
                raise SystemExit(
                    f"URDF 结构非法：link {j['child']!r} 被多个关节引用"
                    f"（joint {j['name']!r}），存在环或多父")
            (oxyz, orot) = j["origin"]
            wxyz = [pxyz[i] + _matvec(prot, oxyz)[i] for i in range(3)]
            wrot = _matmul(prot, orot)
            frames[j["child"]] = (wxyz, wrot)
            visited.add(j["child"])
            queue.append(j["child"])
    return roots[0], frames


# ------------------------------------------------------------ Blender 建模

def build_armature(name, links, joints, root_link, frames):
    arm = bpy.data.armatures.new(f"{name}_sk")
    obj = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")

    child_joints = {}
    for j in joints.values():
        child_joints.setdefault(j["parent"], []).append(j)

    for link, (wxyz, _) in frames.items():
        bone = arm.edit_bones.new(link)
        bone.head = wxyz
        kids = child_joints.get(link, [])
        if kids:
            tails = [frames[k["child"]][0] for k in kids]
            bone.tail = [sum(t[i] for t in tails) / len(tails) for i in range(3)]
        else:
            bone.tail = [wxyz[0], wxyz[1], wxyz[2] + 0.05]
        if bone.length < 1e-6:  # head == tail 的退化骨骼给一个最小长度
            bone.tail = [wxyz[0], wxyz[1] + 0.01, wxyz[2]]

    for j in joints.values():  # 层级在所有骨骼都存在之后设置
        if j["child"] in arm.edit_bones and j["parent"] in arm.edit_bones:
            arm.edit_bones[j["child"]].parent = arm.edit_bones[j["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def attach_collision_proxies(arm_obj, links, frames):
    """每个 <collision> 生成盒/圆柱/球代理网格，全权重绑定到所属骨骼。

    代理位姿 = link 世界位姿 ∘ <collision><origin>（URDF 中碰撞几何
    相对 link frame 允许有 xyz/rpy 偏移——此前被解析但未应用，导致
    偏移过的碰撞体代理摆在错误的位姿上）。
    """
    count = 0
    for link, spec in links.items():
        lxyz, lrot = frames[link]
        for idx, c in enumerate(spec["collisions"]):
            wxyz = [lxyz[i] + _matvec(lrot, c["xyz"])[i] for i in range(3)]
            wrot = _matmul(lrot, c["rot"])
            if c["kind"] == "box":
                bpy.ops.mesh.primitive_cube_add(size=1.0, location=wxyz)
                proxy = bpy.context.active_object
                proxy.scale = [s / 2 for s in c["size"]]
            elif c["kind"] == "cylinder":
                bpy.ops.mesh.primitive_cylinder_add(
                    radius=c["radius"], depth=c["length"], location=wxyz)
                proxy = bpy.context.active_object
            else:
                bpy.ops.mesh.primitive_uv_sphere_add(
                    radius=c["radius"], location=wxyz)
                proxy = bpy.context.active_object
            proxy.name = f"{link}_col{idx}"
            proxy.rotation_euler = _rot_to_euler(wrot)
            _parent_to_bone(arm_obj, proxy, link)
            count += 1
    return count


def _rot_to_euler(m):
    """3×3 旋转 → Blender euler（XYZ 顺序）。"""
    # pitch (Y)：clamp 数值噪声
    sy = -m[2][0]
    sy = max(-1.0, min(1.0, sy))
    pitch = math.asin(sy)
    if abs(m[2][0]) < 0.99999:
        roll = math.atan2(m[2][1], m[2][2])
        yaw = math.atan2(m[1][0], m[0][0])
    else:
        roll = math.atan2(-m[1][2], m[1][1])
        yaw = 0.0
    return (roll, pitch, yaw)


def _parent_to_bone(arm_obj, proxy, link):
    proxy.parent = arm_obj
    proxy.parent_type = "BONE"
    proxy.parent_bone = link
    # bone-parented 网格在 UE 导入时按骨骼变换；同时加顶点组保证蒙皮权重存在
    vg = proxy.vertex_groups.new(name=link)
    vg.add(list(range(len(proxy.data.vertices))), 1.0, "REPLACE")


def export_fbx(path):
    bpy.ops.export_scene.fbx(
        filepath=str(path),
        use_selection=False,
        add_leaf_bones=False,
        bake_space_transform=True,
        object_types={"ARMATURE", "MESH"},
    )


# ------------------------------------------------------------------- 主流程

def main(argv):
    if len(argv) < 2:
        raise SystemExit(__doc__)
    urdf_path, fbx_path = Path(argv[0]), Path(argv[1])
    map_idx = argv.index("--joint-map") if "--joint-map" in argv else -1
    map_path = (Path(argv[map_idx + 1]) if map_idx >= 0
                else fbx_path.with_suffix(".joints.json"))

    name, links, joints = parse_urdf(urdf_path)
    root_link, frames = fk_world_frames(links, joints)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm_obj = build_armature(name, links, joints, root_link, frames)
    n_col = attach_collision_proxies(arm_obj, links, frames)
    export_fbx(fbx_path)

    actuated = [j for j in joints.values() if j["type"] in ("revolute", "continuous", "prismatic")]
    joint_map = {
        "robot": name,
        "root_bone": root_link,
        "convention": "bone name == URDF link name; joint rotates child link bone about axis (child link frame, zero-pose FK)",
        "joints": [
            {
                "joint": j["name"],
                "type": j["type"],
                "parent_bone": j["parent"],
                "child_bone": j["child"],
                "axis": j["axis"],
                "limit": j["limit"],
            }
            for j in actuated
        ],
    }
    map_path.write_text(json.dumps(joint_map, indent=2))
    n_links = len(frames)
    print(f"[urdf_to_fbx] {name}: {n_links} bones, "
          f"{len(actuated)} actuated joints, {n_col} collision proxies")
    print(f"[urdf_to_fbx] fbx   -> {fbx_path}")
    print(f"[urdf_to_fbx] map   -> {map_path}")


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
