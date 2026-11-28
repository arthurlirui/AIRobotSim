# 深圳路网接入 —— 真实城市路网的运行时加载

> 把真实深圳路网（OSM 衍生数据）转成 OpenDRIVE，在 CARLA 打包版服务端上
> **零源码构建**运行时加载，实现真实路网拓扑上的驾驶仿真。
> 交付于 Demo 7（见 [demo-videos.md](demo-videos.md)）｜脚本：`~/tools/shenzhen-demo/`

## 数据链路

```
GitHub: bear20252026/gtashenzhen 的 city.json（OSM 衍生深圳数据集，29 MB）
  62,088 条道路 + 83,182 栋建筑，覆盖深圳核心区 62 × 35 km
  原点：福田 N22.5431° E114.0579°，本地米制坐标（x 东 / z 南）
    │  make_xodr.py（范围过滤 + 直线段逼近 + 车道折算）
    ▼
shenzhen_futian.xodr（1.3 MB）
  福田 CBD ±1.2 km：392 条可驾驶道路 / 97.3 km / 2 每向 1–2 车道
    │  client.generate_opendrive_world(xodr)   ← 运行时加载，无需源码构建
    ▼
CARLA 世界：771 个生成点，车辆沿真实道路（含深南大道走向）行驶
```

## 使用方法

```bash
conda activate carla          # 需先启动 CARLA 服务端
cd ~/tools/shenzhen-demo
python make_xodr.py           # city.json → shenzhen_futian.xodr（可调 --half-km）
python demo7_shenzhen_roads.py  # 录制 Demo 7 视频
```

## 已验证

- 运行时加载成功：`generate_opendrive_world()` 返回 771 个生成点 / 771 条拓扑边
- 车辆在真实路网上以 25–30 km/h 行驶（Traffic Manager）
- Demo 7 成片 60 s / 900 帧：1,080 栋真实建筑线框体量（真实轮廓+高度，
  最高 376 m）+ ego 追踪驾驶 + 12 辆 NPC 交通流

## 关键限制与对策

| 限制 | 原因 | 对策 |
|---|---|---|
| 无 junction（路口无拓扑连接） | 生成器只画路带，不建路口 | ego 用**沿中心线的 pursuit 追踪驾驶**（几何已知，不离路带）；NPC 用 TM + 每秒重生看门狗（冲出道路末端即重生） |
| 行人 AI 不可用 | 运行时路网不生成行人导航网格 | 暂不做行人（官方 Skills 文档确认此路线 navmesh silently skipped） |
| 无建筑外观 | 运行时加载只有程序化路面 | 用 `world.debug.draw_box` 按真实轮廓+高度画 1,080 栋建筑线框（分批绘制避免 RPC 洪泛） |
| 道路为悬空路带 | 程序化路面无地面 | 车辆坠到 z<-10 判定死亡并重生 |

## 踩坑记录

1. **OpenDRIVE 格式严格性**：手写 xodr 首版被 CARLA 拒绝解析
   （`opendrive could not be correctly parsed`）。逐项对照包内可正常加载的
   `PythonAPI/util/opendrive/TownBig.xodr` 后定位差异：header `version`
   写法、road 上多余的 `rule` 属性、center lane 应为 `type="none"`、
   lane 内不要放空 `<link/>`。**对齐已知可解析样例是唯一可靠路径**。
2. **数据获取的网络限制**：本机出口为白名单代理，OSM 主 API、Overpass
   全部镜像、geofabrik 均被拦（统一 156 字节 nginx 406）；GitHub / AWS S3 /
   gitee / hf-mirror 可达。深圳数据改从 GitHub 开源的 OSM 衍生数据集获取。

## 备选转换链路（其他城市扩展）

- **SUMO netconvert 1.28**（已装入 conda `carla` 环境，`pip install eclipse-sumo`）：
  `netconvert --osm-files x.osm --opendrive-output x.xodr`——适用于标准
  OSM XML/PBF 输入；本方案的 city.json 非 OSM XML 格式故未走此链路
- **RoadRunner**（MathWorks，商业）：OSM 导入 → 修整 → FBX + xodr 导出，
  是带完整外观（路口、地形）的全流程方案，但接入 CARLA 需源码构建
  （Epic 账号前置，见 [carla-setup.md](carla-setup.md)）
- 城市扩展成本：任一城市只需一份 OSM 衍生数据 → `make_xodr.py` 改数据源
  即可复用整条链路
