# 真实 3DGS 重建数据接入 —— 原生仿真验证

> 用 `core/gs_ply.py` 把真实三维重建（3DGS PLY）加载进 AIRobotSim 内核，
> 验证"在高斯泼溅环境中仿真信息"的完整原生链路（Linux、无 UE 依赖）。
> 验证脚本：`~/tools/gs-verify/load_real_gs_scene.py`｜2026-11-27 验证通过

## 链路

```
真实 3DGS 重建 PLY（标准 INRIA 格式）
    │  core/gs_ply.load_splats_from_ply()
    │    · 二进制 PLY 解析（属性序无关，高阶 SH 忽略）
    │    · 四元数→旋转矩阵（向量化）
    │    · SH DC → RGB 颜色、log scale → 半轴
    │    · up 轴自适应重映射（包围盒最短轴 = 重力轴）→ Z-up
    │    · 不透明度过滤 + 规模上限（随机子采样）
    ▼
GaussianSplatEnv（空间哈希）
    ▼
height_at / ray_cast / collision → comm 模块 GeometricLOSChannel
```

## 验证结果（Xgrids 示例包 scene_0.ply，240,089 高斯点）

样例为**归一化坐标**场景（包围盒约 2×1×2 m）——归一化重建接入仿真时
需要尺度还原，加载后 ×10 恢复米制（位置与半轴同比缩放，几何相似）；
不透明度 >0.5 过滤后保留 2 万个显著高斯。

| 验证项 | 结果 |
|---|---|
| PLY 解析 + up 轴检测 | ✅ 240,089 点，自动检测 y 轴朝上并重映射 |
| 地形高度查询 | ✅ 高度方差 1.02 m（真实起伏） |
| 180 射线水平扫描 | ✅ 160 条命中真实几何（平均 4.8 m），20 个方向畅通 |
| 通信 LOS/NLOS（GeometricLOSChannel，真实几何判遮挡） | ✅ 见下 |

**通信对比**（遮挡判定逐 splat 来自真实重建几何，非统计模型）：

| 节点对 | NR 3.5 GHz | mmWave 28 GHz |
|---|---|---|
| 通视对（6.8 m） | LOS=True，-78.5 dB | LOS=True，-98.7 dB |
| 遮挡对（10.6 m） | LOS=False，-94.4 dB（15 dB 软惩罚降级） | **-inf dB，硬阻断断链** |

## 性能注意与优化方向

- `GaussianSplatEnv` 的 `collision/ray_cast` 是纯 Python 逐 splat 的
  Mahalanobis 距离判定。低密度场景（每 0.5 m 格 ~15 splat）单查询 ~1 ms；
  高密度场景（每格数万 splat）可达 32 ms/查询，射线扫描不可用。
- **接入大场景的正确姿势**：先降密度（提高 `opacity_min`、压低
  `max_splats`），再配场景尺度（米制还原后格密度合理）。
- **明确的优化方向**：`collision` 向量化（numpy 批量算
  (p-μ)ᵀΣ⁻¹(p-μ)，预计算 Σ⁻¹ 存进 splat），预期提速 1–2 个数量级；
  亦可给网格 cell 加 splat 数上限或改 KD 树。

## 数据来源

- 验证样例取自 Xgrids 3DGS UE 插件官方示例包
  （`~/tools/3dgs-unreal-example/Content/3DGSData/`，含 PLY/SOG/SPZ/LCC/
  LCC2 五种格式的真实重建样例）——该示例包同时也是 UE/LCC 插件可视化
  路线的预备物料（该路线待 Epic 账号前置条件，见
  [carla-setup.md](carla-setup.md)）。
- 任意标准 3DGS 训练器输出（gsplat / Nerfstudio / Postshot / Luma /
  Polycam）的 `.ply` 可直接 `env_from_ply()` 接入。
