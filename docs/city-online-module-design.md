# City Online — 航拍/倾斜摄影驱动的 Three.js 城市重建与编辑模块设计

> 版本:**v1.0**(2026-12)。实现位于 `demo/City-Online/`。
>
> 定位:为 [city-digital-twin-design.md](city-digital-twin-design.md) 中的城市级数字孪生提供**浏览器端三维底座**——把航拍/倾斜摄影的成果(或 OSM 矢量、程序化生成)转成可编辑、可序列化的 Three.js 城市场景,覆盖建筑、街道、公路、树木与植被。

---

## 1. 目标与问题定义

### 1.1 要解决的问题

给定一组对同一城市区域的**俯视/航拍照片**或**倾斜摄影成果**,在浏览器中重建一个接近真实的可交互三维城市,并提供编辑能力:

1. **重建(reconstruct)**:从影像推导街道、社区(街区/地块)、建筑、树木植被,生成带真实尺度(米制)的 Three.js 场景;
2. **接近真实**:建筑有正确高度与屋顶形态、道路有真实走向与宽度、植被落在真实绿地上、地面带正射影像纹理;
3. **编辑(edit)**:选中/移动/缩放/旋转建筑、改楼高与屋顶、增删建筑、绘制道路、笔刷种树、撤销重做、场景导入导出;
4. **零后端**:全部算法在浏览器内运行,数据源可插拔(用户上传/OSM/程序化兜底)。

### 1.2 输入形态(按优先级)

| 输入 | 说明 | 提供者 |
| --- | --- | --- |
| 正射影像 (orthophoto) | ODM 输出的 GeoTIFF/PNG,RGB,含米/像素比例 | 用户上传 / 内置合成 |
| DSM/DTM 高程栅格(可选) | ODM 输出;浏览器端接受"灰度=高度"的归一化 PNG(白=高,线性映射 0–80 m) | 用户上传 |
| 太阳几何(阴影线索) | 拍摄时的太阳高度角/方位角 —— **无 DSM 时的主高度来源**(见 §5.5) | UI 参数 |
| 语义掩膜(可选) | 离线分割模型(U-Net/SAM)输出的建筑/道路/植被 PNG 掩膜 | 用户上传(路线图 P2 接口预留) |
| 无输入 | 合成正射影像生成器(程序化城市俯视图 + 投射阴影)自演示 | 内置 |

**倾斜摄影全链路**:倾斜照片本身不适合直接在浏览器里做稠密重建(SfM/MVS 计算量大),本模块采用业界标准分工——离线用 **OpenDroneMap** 完成 SfM/MVS 得到正射影像 + DSM/DTM + 点云/纹理网格,浏览器端只消费其 2.5D 产物做**语义重建**。这既是 ODM 的标准用法,也让算法在纯前端可复现。

---

## 2. 开源工作调研

### 2.1 Three.js 城市渲染(借鉴对象)

| 项目 | 做法 | 借鉴点 |
| --- | --- | --- |
| [three-geo-play](https://github.com/lorenzoMezza/Three-geo-play) (2026) | OSM 矢量瓦片 → 原生 three.js 几何,worker 分块,`ExtrudeGeometry` 建筑、带宽度道路网格 | 建筑挤出 + 道路 ribbon 网格 + 分材质批渲染;pickFeature 拾取 |
| [three-map-terrain](https://github.com/whidrubeld/three-map-terrain) (2026) | 高程瓦片地形 + OSM 建筑/道路/桥/树**贴地**,GLB/STL 导出 | "贴地不悬浮"的高度采样;图层化架构(FeatureLayer) |
| [OSMBuildings](https://github.com/OSMBuildings/OSMBuildings) | OSM GeoJSON → 三维白模,LOD | 高度回退规则(height → levels×3.2 → 区域均值) |
| [InfiniTown](https://demos.littleworkshop.fr/infinitown)(仓库内 `demo/InfiniTownTS/`) | 程序化无限城市:路网格 + 地块内随机建筑,InstancedMesh 树 | 程序化兜底生成器的结构;树的实例化渲染 |
| [CesiumJS](https://cesium.com/platform/cesiumjs/) + 3D Tiles | 全球级流式底座 | 本模块不做全球级,只做"单城市区域",坐标用本地米制平面 |

### 2.2 摄影测量(离线管线)

| 项目 | 用途 |
| --- | --- |
| [OpenDroneMap (ODM)](https://www.opendronemap.org/) | 无人机/倾斜照片 → 正射影像(GeoTIFF)、DSM/DTM、点云(LAZ/PLY)、纹理网格(OBJ)。`--dtm --dsm --orthophoto-resolution` 即可产出本模块全部 2.5D 输入 |
| [WebODM/NodeODM](https://github.com/OpenDroneMap) | 图形界面 / REST API 封装,未来可做成"上传照片→自动跑 ODM→回传产物"的服务端选项 |
| [Potree](https://potree.org/) | ODM 点云的浏览器渲染(远期:点云叠加层) |

### 2.3 影像语义提取(算法依据)

| 工作 | 贡献 | 本模块对应 |
| --- | --- | --- |
| Mnih, *Machine Learning for Aerial Image Labeling* (2013) | Massachusetts Buildings/Roads 数据集;FCN 分割 + 后处理 | 浏览器端不跑 FCN,但沿用其"分割→阈值→连通域→矢量化"结构 |
| [road_building_extraction](https://github.com/jeffwen/road_building_extraction) | PyTorch U-Net 道路+建筑提取 | 掩膜输入格式的参考;离线模型的输出可直接喂给本模块 |
| Henry & Fraundorfer (DLR, GCPR 2024) | SAM 以 OSM 中心线为提示生成伪标签 → OneFormer 全球道路分割 | "OSM 提示 + 影像精化"的混合思路;本模块用 OSM 路网 + 影像掩膜融合 |
| LEDCNet (2023) 等 UAV 轻量分割网 | 1.4M 参数同时提取 UAV 影像中建筑与道路 | 论证了 UAV 正射影像上建筑/道路/植被可分性 |
| Sat2Graph (ECCV 2020) / DeepRoadMapper (ICCV 2017) / RoadNet (TGRS 2019) | 道路**图**(拓扑)提取:分割 → 细化 → 图追踪 | 本模块 `vision/skeleton.js` 的经典对应物(Zhang-Suen 细化 + 中心线追踪) |
| ExG / ExR 植被指数(Woebbecke 1995 等) | 2G-R-B 可见光植被指数 | `vision/classify.js` 的植被分类 |
| Marching Squares / Douglas-Peucker / Zhang-Suen / 欧氏距离变换 | 经典 CV 原语 | 全部浏览器内自实现,零依赖 |

### 2.4 结论

- 渲染侧没有"拿来即用"的库同时满足**航拍输入 + 语义重建 + 编辑器**三件事——three-geo-play/three-map-terrain 只吃 OSM 矢量,无影像链路、无编辑;因此本模块**自研管线**,但几何与批渲染手法向上述项目看齐。
- 影像侧不在浏览器里跑神经网络(体积/功耗/模型分发都不划算),采用**可插拔掩膜**设计:内置启发式分类器保证零依赖可用,离线 U-Net/SAM 掩膜可一键替换,两条路汇入同一套矢量化/重建算法。

---

## 3. 总体架构

```
┌────────────────────────────── 浏览器 (demo/City-Online) ──────────────────────────────┐
│                                                                                       │
│  数据输入                     语义管线 (vision/)                 场景与编辑            │
│  ┌──────────┐   raster    ┌────────────┐  掩膜   ┌──────────────┐   矢量   ┌─────────┐ │
│  │ 正射影像  │────────────▶│ classify    │────────▶│ contours     │─────────▶│ city/   │ │
│  │ (上传或   │             │ (ExG 植被/  │         │ (marching-   │          │ 建筑     │ │
│  │  合成)    │             │  道路/阴影) │         │  squares+RDP)│          │ 道路     │ │
│  └──────────┘             └─────┬──────┘         └──────────────┘          │ 街区     │ │
│  ┌──────────┐                   │ 掩膜                                     │ 植被/车流 │ │
│  │ DSM 高度  │───────┐    ┌─────▼──────┐         ┌──────────────┐          └────┬────┘ │
│  │ (可选)    │       │    │ morphology  │         │ skeleton     │──道路图──▶      │      │
│  └──────────┘       │    │ (开闭/连通域/│         │ (Zhang-Suen  │        ┌─────▼────┐ │
│  ┌──────────┐       └───▶│  距离变换)  │         │  +图追踪+宽度)│        │ edit/    │ │
│  │ 太阳几何  │──阴影测高──▶└────────────┘         └──────────────┘        │ 编辑器     │ │
│  │ (滑杆)    │                    │                                      │ 选择/移动  │ │
│  └──────────┘                    └──── 矢量(折线/多边形, 米制) ──────────▶│ 绘制/笔刷  │ │
│                                                                         │ 分区/撤销  │ │
│                                                                         │ 导入导出  │ │
│                                                                         └──────────┘ │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

分层原则:**`vision/` 输出纯矢量(多边形/折线,米制坐标),`city/` 只吃矢量生成网格,`edit/` 只改 `city/model.js` 里的可序列化 CityModel**。三层互不依赖对方内部实现,数据流单向。

---

## 4. 数据模型(city/model.js)

一切编辑与序列化都围绕 `CityModel`(纯 JSON 可序列化):

```js
CityModel = {
  meta: { name, origin: {lat, lon}, extentM: [w, h], createdAt, version: 1 },
  terrain: { textureImage?: string(base64), metersPerPixel?: number },
  buildings: [ { id, footprint: [[x,z],...] (m, 逆时针), holes?: [...],
                heightM, roofType: 'flat'|'gable'|'hipped', roofColor, wallColor,
                name?, source: 'osm'|'vision'|'procedural'|'user', levels? } ],
  roads:     [ { id, polyline: [[x,z],...], widthM, class: 'motorway'|'primary'|'street'|'service',
                lanes, source } ],
  parcels:   [ { id, polygon: [[x,z],...], kind: 'block'|'green'|'water', label? } ],
  trees:     [ { id, x, z, heightM, crownM, type: 'conifer'|'broadleaf' } ],
}
```

- 坐标系:XZ 平面为地面(米),+Y 向上;`origin` 记录 WGS84 锚点,可反向投影回地理坐标;
- 建筑 footprint 存多边形而非网格——网格(ExtrudeGeometry)是它的纯函数产物,编辑时改数据、重建网格;
- 序列化 = `JSON.stringify(CityModel)`,配合可选的纹理 base64,一个文件即整个场景。

---

## 5. 语义管线算法(vision/)

### 5.1 栅格装载(raster.js)

上传图片 → `Image` → `OffscreenCanvas` → `ImageData`。约定 `metersPerPixel`(用户输入或从 GeoTIFF 元数据抄),全管线统一以"像素栅格 + 米/像素"工作,矢量化时才乘比例转米。

DSM 输入:接受灰度 PNG(像素值线性映射到高度区间 `[dsmMinM, dsmMaxM]`,用户给定);无 DSM 时建筑高度走启发式(见 5.5)。

### 5.2 像素分类(classify.js)——内置启发式

对每个像素计算:

```
归一化 r,g,b ∈ [0,1]
ExG = 2g − r − b                     (植被指数)
HSV 的 S, V
灰度梯度能量 E = Sobel(Gray) 局部均值 (3×3..7×7 box)
```

决策(阈值均可调,UI 暴露):

```
vegetation: ExG > vegThresh (默认 0.18)
road:       S < satThresh(0.18) 且 V > valThresh(0.35) 且 非植被
            —— 沥青/水泥路面低饱和、中高亮度
building:   非植被、非道路,且 E > edgeThresh —— 建筑屋顶与周边地物
            有强边界;屋顶内部由形态学闭运算回填
water:      非以上 且 V < 0.30 且 S 略高(蓝暗区,粗分类)
其余:       ground / 未定
```

**可插拔**:若用户上传了模型掩膜(建筑=红通道、道路=绿通道、植被=蓝通道的单张 PNG),则跳过启发式直接读掩膜——离线 U-Net/SAM 管线(§2.3)的输出可以零成本接入。

### 5.3 形态学净化(morphology.js)

掩膜 → 干净的二值区域:

1. **开运算**(先腐蚀后膨胀,半径 ~2px)去椒盐噪点;
2. **闭运算**(先膨胀后腐蚀,半径 ~3px)弥合屋顶内部纹理与路面上的树影/车影断裂;
3. **连通域标记**(4 邻接 flood fill):面积 < `minBuildingAreaPx`(默认 12px²)的建筑候选丢弃,道路域保留最大连通域若干;
4. **欧氏距离变换**(两遍扫描近似):对道路掩膜求每个像素到掩膜边界的距离 `d`,供 5.4 中心线宽度(宽度 ≈ 2d)与 5.5 建筑高度采样。

### 5.4 矢量化(contours.js + skeleton.js)

**建筑(面状)→ 轮廓多边形**:

1. 对建筑二值掩膜跑 **Marching Squues**(亚像素插值可选)得到闭合等值线;
2. **Douglas–Peucker** 简化(容差 1.5px),转正交化(角度吸附 45° 可选)得到 footprint;
3. 面积/扁长比过滤;洞(天井)以次级轮廓保留;
4. 像素坐标 × metersPerPixel → 米制 XZ。

**道路(网状)→ 中心线图**:

1. 道路二值掩膜 → **Zhang-Suen 迭代细化**至单像素骨架;
2. 骨架像素按 8 邻域数分类:端点(=1)、链点(=2)、**交叉点**(≥3);
3. 从交叉点/端点出发沿链追踪,得到边序列;交叉点 3×3 邻域内的骨架像素并入节点;
4. 每条边在原始距离变换上采样中点 `d` → `widthM = 2d`(双车道街 ~7m,主干道 ~14m 的真实感来源);
5. 折线 RDP 简化 → `roads[]`;边表保留拓扑(交叉口共享节点)供街区划分。

**植被(散布)→ 采样点**:植被掩膜上做**步长抖动网格采样**(步长 = 期望树距/米换算成像素,随机偏移避免行状伪影),每采样点读局部 ExG 均值决定树高/冠幅,输出 `trees[]`。低矮草甸不建实例,由地形纹理/parcel 着色承担。

### 5.5 属性推导(pipeline.js)

- **建筑高度 —— 阴影测高(核心)**:无 DSM 时,利用正射影像中的投射阴影直接测量建筑高度:
  1. 阴影掩膜(§5.2 的 SHADOW 类,暗且低饱和);
  2. 对每个建筑 footprint,沿"太阳方位角 + 180°"方向(即影子延伸方向)从质心投射 K=5 条间隔射线(±20° 张角);
  3. 每条射线先步进到 footprint 边界,再继续穿过阴影带,容忍 ≤3px 间隙(屋顶边缘/车辆噪声),遇到相邻建筑即停;
  4. 阴影长度 L(px) → **`heightM = L × metersPerPixel × tan(sunElevation)`**,取各射线中位数;
  5. 无有效射线时按面积先验回退(小屋 6–10m、板楼 12–24m、大平层 22–42m);
  这与摄影测量中经典的单目阴影测高一致,只需用户给出拍摄时的太阳几何(UI 两个滑杆),实测对合成航拍的塔楼/板楼/小屋高度均能正确分层。**有 DSM 时优先 DSM**:对 footprint 内像素取灰度 P90 × 高度区间(0–80 m),跳过阴影估计;
- **屋顶类型**:house 区(矮建筑)叠加双坡屋顶(ridge 沿 OBB 长轴),其余平顶(多色屋顶面板材质);
- **道路等级**:宽度映射 class(≥16 m highway、≥8.5 m avenue、其余 street),宽度来自距离变换(中心线处 `2 × d`);
- **街区(社区)**:见 §6.3;
- **重叠消解**:建筑候选与道路膨胀带重叠 >50% 的连通域剔除(屋顶/路面同色误分),植被采样点落在建筑/道路/水域内则丢弃。

### 5.6 合成正射影像(自演示)

无真实航拍数据时,内置"合成航拍"生成器:在离屏 canvas 上按程序化路网/地块绘制带噪声、树冠斑块、路面磨损、屋顶阴影的俯视图——它既是程序化城市的纹理,也可反向喂给 vision 管线,验证"影像→语义→三维"闭环的端到端正确性(配合 `?e2e=1` 冒烟断言)。

---

## 6. 场景生成(city/)

### 6.1 地形(terrain.js)

- 平面网格(细分按 DSM 有无切换),默认尺寸 = 场景 extent;
- 有正射影像时作为地面纹理(`CanvasTexture`,各向异性、无 mipmap 抖动);
- 有 DSM 时顶点高度 = 双线性采样,道路/建筑通过 `sampleHeight(x,z)` 贴地不悬浮(three-map-terrain 的教训);
- 水域 parcel 半透明蓝面片。

### 6.2 建筑(buildings.js)

- footprint(米制)→ `THREE.Shape` → `ExtrudeGeometry`(depth = heightM,旋转 −90° 使挤出朝 +Y);
- 屋顶:flat 直接封顶;gable/hipped 在挤出顶上叠加屋顶网格(ridge 沿长轴);
- **批渲染**:按 wallColor/roofType 分组进共享几何,单材质多 draw call;每建筑 mesh 挂 `userData.buildingId` 供拾取;
- 立面:按高度分色(低层暖、高层冷)+ 微随机明度,近似城市白模的真实感;
- 阴影:建筑 castShadow,地面 receiveShadow。

### 6.3 街区与社区(parcels.js)

把路网当作平面图的边,**面提取**得到街区:

1. 道路折线按交叉点劈分;每条边向两侧 buffer(widthM/2 + sidewalk)成障碍带;
2. 障碍带栅格化到粗网格(2m/px),flood fill 求连通域 → 每个连通域即一个 block(街区);
3. 连通域轮廓 → RDP → parcel 多边形;按内含建筑占比/绿地占比打 kind 标签;
4. 建筑与树按质心归属 parcel —— 形成"社区"层级(CityModel.parcels),UI 可按街区选中、统计、改名。

### 6.4 道路(roads.js)

- 每条折线生成**带 miter 斜接的 ribbon 网格**(宽度 = widthM),贴地 + 0.05m 防 z-fighting;
- 路面:深灰 asphalt 主色 + 中央虚线(宽路)—— 用 UV 沿路径重复的划线纹理(canvas 生成);
- 人行道:ribbon 两侧再放一条浅色窄带(仅 primary 及以上);
- 路缘/交叉口:相邻边在共享节点处圆角补面,避免裂缝。

### 6.5 植被(vegetation.js)

- 树 = 两 InstancedMesh(树干圆柱 + 树冠:conifer 用锥、broadleaf 用球体,IcosahedronGeometry 低模);
- 位置/缩放/色相抖动写入 instance matrix/color,万级树 2 个 draw call;
- 草地:parcel kind=green 时地面叠加深绿色微噪 texture 层。

### 6.6 程序化兜底(procedural.js)

无任何输入时保证演示可用,同时复用全部下游网格生成:

1. **路网**:主干环 + 放射路 + 次级网格扰动(曼哈顿网格 + 有机弯曲叠加,InfiniTown 风格);
2. **街区**:由 §6.3 同一面提取得到地块;
3. **建筑**:地块内 OBB 递归二分(面积阈值停止)→ 每个子块内按红线率(0.3–0.7)放置建筑,高度按距市中心距离衰减 + 噪声,产生天际线;
4. **植被**:沿路网行道树(等距抖动)+ 公园地块内泊松盘采样;
5. 输出同样的 CityModel——与影像管线产物完全同构,可无缝进入编辑器。

---

## 7. 编辑器(edit/)

### 7.1 交互模型

| 工具(快捷键) | 操作 | 实现 |
| --- | --- | --- |
| Select (1) | 点击建筑/道路/树/街区;**拖拽建筑移动**(1 m 网格吸附,抬起时落命令) | Raycaster → userData 反查 CityModel;BoxHelper 高亮 |
| Build (2) | 点击地面放置建筑;右侧笔刷选类型(house/midrise/tower)与高度,±15° 随机朝向 | 命令栈 |
| Road (3) | 连点成折线,虚线实时预览 + 长度读数;双击/Enter 结束,Esc 取消;笔刷选等级(street 8m/avenue 14m/highway 24m) | 命令栈;完成后重建道路网格与车流图 |
| Tree (4) | 按住涂抹按间距笔刷种树,实时重建实例 | 命令栈(整笔合并为单命令) |
| Erase (5) | 点击删除建筑/道路/树 | 命令栈 |
| Zone (6) | 点击街区应用分区:residential/commercial/industrial 改街区标签并重排建筑风格;**park 拆除区内建筑并种树** | 复合命令(街区 + 建筑 + 树一起撤销) |
| Delete | 选中后 Del/按钮 | 命令栈 |
| Inspector | 楼高/分区、路宽/等级、树高、街区改名;input 实时预览、change 落命令 | 数值变更合并进命令栈 |

### 7.2 撤销/重做(history.js)

命令模式:`{ label, undo(), redo() }`,栈深 100;拖拽/连续笔刷在 pointerup 时以"前后快照差"合并为单命令;Ctrl+Z / Ctrl+Shift+Z。

### 7.3 持久化(persistence.js)

- 导出:CityModel JSON(+ 可选纹理 base64)下载;
- 导入:读 JSON → 校验 schema 版本 → 重建场景(与编辑结果 100% 往返);
- localStorage 自动草稿(3s 防抖)。

### 7.4 视图

OrbitControls(轨道/平移/缩放);预设机位(鸟瞰/街景/等轴);日照时间滑杆(太阳方向 + 阴影 + 天空色);图层开关(建筑/道路/树/街区标注/正射地面)。

---

## 8. 工程结构

```
demo/City-Online/
├── index.html                  # importmap(three → ./vendor)
├── package.json                # 仅 three 依赖;postinstall 拷 vendor(同 Robot-Arm-Simulator 约定)
├── scripts/
│   ├── prepare_vendor.mjs      # node_modules/three → vendor/
│   ├── serve.mjs               # 零依赖静态服务器(npm run serve,端口 4173)
│   ├── algorithms.test.mjs     # node --test:纯算法冒烟(8 用例)
│   └── e2e.mjs                 # headless 浏览器端到端(复用 Robot-Arm 的 puppeteer)
└── src/
    ├── main.js                 # 装配:UI 绑定 + 管线编排 + 渲染循环 + ?e2e=1 钩子
    ├── styles.css              # 5 主题 CSS 变量
    ├── scene.js                # renderer/camera/OrbitControls/太阳/主题应用
    ├── theme.js                # 主题注册表(daylight/dusk/night/blueprint/synthwave)
    ├── textures.js             # 程序化纹理:立面(昼/夜窗)、路面、草地、人行道、水面(零二进制资产)
    ├── random.js               # mulberry32 种子 RNG(重建确定性)
    ├── vision/                 # 影像 → 矢量(纯 JS,node 可测)
    │   ├── raster.js           # 图像装载/降采样/预览
    │   ├── classify.js         # 像素分类:ExG 植被、低饱和道路、阴影、水、建筑候选
    │   ├── morphology.js       # chamfer 距离变换、开闭、连通域
    │   ├── contours.js         # marching squares、RDP、多边形工具、正交化
    │   ├── skeleton.js         # Zhang-Suen 细化、分支数节点判据、交叉簇合并、链追踪
    │   ├── pipeline.js         # 编排 §5:分类→形态学→轮廓→道路图→阴影测高→街区
    │   └── synthetic.js        # 合成正射影像(程序化俯视图 + 投射阴影)
    ├── city/
    │   ├── model.js            # CityModel(可序列化)+ 变更操作 + 统计
    │   ├── build.js            # CityModel → THREE.Group:地面/水/道路 ribbon/建筑挤出/树实例/街区线
    │   └── cars.js             # 路网图 + 交通代理(InstancedMesh)
    └── edit/
        ├── editor.js           # 工具状态机、拾取、命令构造、inspector 描述器
        ├── history.js          # 撤销/重做命令栈
        └── persistence.js      # JSON 导入导出 + localStorage 草稿
```

依赖:仅 `three`(0.186,与 Robot-Arm-Simulator 同版本,vendor 离线化);无打包器,原生 ES modules。

---

## 9. 验证方案(已落地)

1. **单元冒烟(node --test,8 用例全绿)**:`scripts/algorithms.test.mjs` 直接测纯算法模块——距离变换量测、dilate/erode/open/close、连通域统计、矩形轮廓追踪、多边形工具、RDP 简化、十字路口骨架化(断言 5 节点/4 边/宽度 ≈6px)、斜线追踪。开发中借此抓出 4 个真实 bug(距离变换语义颠倒、Zhang-Suen 条件索引错位、链追踪死端误建节点、交叉簇未吸收相邻链像素);
2. **端到端(`scripts/e2e.mjs`,PASS)**:headless 浏览器加载 `?e2e=1` → 自动"合成航拍 → 重建 → 建城",断言:建筑 >5、路段 >3、树 >10、街区 >0;再经测试钩子跑完整编辑链路 **选建筑 → 楼高 +17m → 撤销还原 → 重做生效**,并校验序列化往返;截图存 `docs/screenshots/e2e-city.png`;页面零报错,渲染 60 fps;
3. **人肉验收**:合成航拍入口已可完成"选建筑→改高→撤销→重做→导出→导入"全流程;上传自有正射影像/DSM 即走同一管线。

---

## 10. 限制与路线图

**当前限制**(诚实声明):

- 浏览器启发式分类对**树冠浓密遮路、屋顶与路面同色**的正射影像会误分——建议离线 U-Net/SAM 掩膜,模块已留好接口;
- 阴影测高假设太阳几何已知且阴影未被相邻建筑截断;密集 CBD 会低估,建议配 DSM;
- 倾斜摄影只走 ODM 2.5D 产物路线,不做照片直接稠密重建;ODM 的纹理网格(OBJ)暂不导入(路线图 P2);
- 单区域(≈1–4 km²)设计,不做全球级流式瓦片;
- 建筑立面为程序化纹理(夜窗发光),不贴真实立面照片(路线图 P2:ODM 纹理网格或街景切片);
- 新画道路后街区划分不自动重算(编辑期局部更新,整城重算在重建设置里)。

**路线图**:

- **P1(本次,已交付)**:完整 vision 管线(分类/形态学/轮廓/骨架/阴影测高/街区)+ 六工具编辑器 + 车流 + 主题 + 导入导出 + 合成航拍自演示 + 双层测试;
- **P2**:离线 U-Net/SAM 掩膜输入口、ODM 纹理网格导入、NodeODM 服务端编排(上传照片→自动重建)、立面贴图、OSM Overpass 在线入口(拉取 building/highway 补齐楼高与路网,与影像掩膜融合——对应 §2.3 DLR 的"OSM 提示 + 影像精化"思路);
- **P3**:对接 city-digital-twin 总体设计——CityModel 转 `citymap` 适配器、SUMO 路网导出(netconvert 格式)、3D Tiles 导出,进入机器人/交通孪生仿真。

---

## 11. 参考

- Three-geo-play — https://github.com/lorenzoMezza/Three-geo-play
- three-map-terrain — https://github.com/whidrubeld/three-map-terrain
- OSMBuildings — https://github.com/OSMBuildings/OSMBuildings
- InfiniTown — https://demos.littleworkshop.fr/infinitown(仓库内 TS 复刻:`demo/InfiniTownTS/`)
- OpenDroneMap — https://www.opendronemap.org/ ,文档 https://docs.opendronemap.org/
- road_building_extraction (U-Net) — https://github.com/jeffwen/road_building_extraction
- Henry & Fraundorfer, *Worldwide High-Fidelity Road Extraction from Aerial and Satellite Imagery Enabled by Low-Fidelity OpenStreetMap Labels*, GCPR 2024
- He et al., *Sat2Graph: Road Graph Extraction through Graph-Tensor Encoding*, ECCV 2020
- Máttyus et al., *DeepRoadMapper*, ICCV 2017
- Mnih, *Machine Learning for Aerial Image Labeling*, U. Toronto 2013(Massachusetts 数据集)
- Woebbecke et al., *Color Indices for Weed Identification*, 1995(ExG 指数)
- Zhang & Suen, *A Fast Parallel Algorithm for Thinning Digital Patterns*, 1984
- Douglas & Peucker, *Algorithms for the Reduction of the Number of Points Required to Represent a Digitized Line or its Caricature*, 1973
- 本仓库相关:[city-digital-twin-design.md](city-digital-twin-design.md) · [opensource-tools-survey.md](opensource-tools-survey.md)
