# examples — 实验与演示脚本

平台对外可复现的脚本集：CARLA 实验管线、demo 视频录制、真实 3DGS 重建验证。
均在本机 conda `carla` 环境（Python 3.12）下运行，文档见 `docs/` 对应章节。

## 目录

| 目录 | 内容 | 依赖 |
|---|---|---|
| `demos/` | 七个能力演示视频的录制脚本（`demo_kit.py` 为共用工具：AIRobotSim v1.0.0 品牌 HUD / 中文渲染 / 录像封装）+ 深圳路网 OpenDRIVE 生成器 `make_xodr.py` | CARLA 服务端 + Pillow/OpenCV |
| `experiments/` | 早期实验管线：冒烟测试 / 驾驶实验 / 天气渐变多传感器实验 | CARLA 服务端 |
| `gs_verify/` | 真实 3DGS 重建数据的原生仿真验证（PLY → GaussianSplatEnv → 高度图/射线扫描/通信 LOS） | 仅仓库内核 + numpy/OpenCV |

## 运行

```bash
conda activate carla
# demos / experiments 需先启动 CARLA 服务端：
#   ~/tools/Carla-1.0-Linux-Shipping/CarlaUnreal.sh
python examples/experiments/carla_smoke_test.py     # 连通性冒烟测试
python examples/demos/demo1_urban_fleet.py          # 任一 demo 独立可跑
python examples/gs_verify/load_real_gs_scene.py     # 原生 3DGS 验证（不需 CARLA）

# 深圳路网（Demo 7）：
python examples/demos/make_xodr.py                  # city.json → shenzhen_futian.xodr
python examples/demos/demo7_shenzhen_roads.py
```

视频产物写入 `examples/demos/output_demos/`（不入库）。

## 路径说明（本机部署）

脚本中的绝对路径指向本机部署位置，换机器时需相应调整：

- `~/tools/Carla-1.0-Linux-Shipping/`：CARLA 1.0 服务端与 PythonAPI agents 模块
- `~/tools/shenzhen-demo/city.json`：深圳 OSM 衍生数据集
  （来源 [bear20252026/gtashenzhen](https://github.com/bear20252026/gtashenzhen)，29 MB，不入库）
- `~/tools/3dgs-unreal-example/`：Xgrids 3DGS 示例包（gs_verify 的样例 PLY）
- `~/tools/gs-verify/`：验证脚本的原工作目录与历史产出

相关文档：[demo-videos.md](../docs/demo-videos.md) ·
[carla-setup.md](../docs/carla-setup.md) ·
[shenzhen-road-network.md](../docs/shenzhen-road-network.md) ·
[real-gs-integration.md](../docs/real-gs-integration.md)
