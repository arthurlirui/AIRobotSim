# CARLA 仿真环境运维手册

> 本机 CARLA 0.9.16 测试环境的**安装记录、配置信息、使用指南与运维手册**。安装于 2026-11-22，作为 AIRobotSim 的主要运行测试环境（自动驾驶 / 传感器 / SLAM / 集群算法的仿真数据源与验证场）。
>
> CARLA 能力概览与选型分析见 [开源工具调研](opensource-tools-survey.md)；本文档只关注**本机环境**的配置与维护。

---

## 1. 主机与环境概览

| 项目 | 配置 |
|---|---|
| 操作系统 | Ubuntu 22.04.5 LTS（内核 6.8.0-134-generic） |
| GPU | 2 × NVIDIA RTX 5880 Ada（48GB 显存），驱动 580.159.03，CUDA 13.0 |
| CPU / 内存 | 32 核 / 94GB |
| Vulkan | loader 1.3.204 + `nvidia_icd.json`（CARLA/UE4 渲染必需，已验证可用） |
| 存储 | 系统盘 1.8T；`/mnt` mergerfs 池 5.2T（6 × 880G，`disk01`–`disk06`） |
| CARLA 安装路径 | **`/srv/mergerfs-disks/disk03/carla/`**（勿用 `/mnt/carla`，原因见 §5.1） |
| CARLA 版本 | 0.9.16（UE4.26，最新稳定线） |
| conda 环境 | `carla`（Python 3.10.21 + `carla==0.9.16` + numpy + Pillow） |

**可用地图（21 张）**：Town01–Town07（含 `_Opt` 变体）、Town10HD（含 `_Opt`）、Town11、Town12、Town13、Town15。基础包自带 Town01–05，其余来自 AdditionalMaps 包。

**磁盘占用**：解压后约 50GB；另保留两个安装包共 23GB（`CARLA_0.9.16.tar.gz` 8.3G、`AdditionalMaps_0.9.16.tar.gz` 14.8G），确认不再需要重装时可删除。

## 2. 日常使用

### 2.1 启动 / 停止服务端

```bash
# 启动（无头渲染，绑定 GPU 0 —— GPU 1 常被其他任务占用）
cd /srv/mergerfs-disks/disk03/carla && DISPLAY= ./CarlaUE4.sh -RenderOffScreen -graphicsadapter=0 -quality-level=Epic

# 停止
pkill -f CarlaUE4

# 就绪检查（端口 2000/2001/2002 监听即就绪）
ss -tln | grep 2000
```

- 首次加载约 10–30 秒；端口可监听 ≠ 完全就绪，客户端连接前建议先跑一次 `get_server_version()`。
- 新增地图文件后**必须重启服务端**才能被发现。

### 2.2 客户端开发

```bash
conda activate carla

# 环境自检（连接 → 加载地图 → 生成车辆 → 相机采集 → 存截图）
python /srv/mergerfs-disks/disk03/carla/test_carla_load.py Town03   # 任意可用地图名
```

官方示例在 `PythonAPI/examples/`（`tutorial.py`、`generate_traffic.py`、`dynamic_weather.py`、`automatic_control.py` 等）；需要图形窗口的示例（`manual_control.py` 等）本机无显示器跑不了，除非安装 Xvfb（需 sudo）。

### 2.3 常用演示流程（教程三件套）

```bash
# 1) 注入 80 辆自动驾驶车 + 行人（务必用 --async，原因见 §5.4）
python PythonAPI/examples/generate_traffic.py -n 80 --async

# 2) 动态天气（昼夜循环、云雨变化）
python PythonAPI/examples/dynamic_weather.py

# 3) 三传感器截图（RGB / 语义分割 / 深度，3 个时间点）
python /srv/mergerfs-disks/disk03/carla/tutorial_out/capture_screenshots.py
# 输出 → tutorial_out/screenshots/round{1,2,3}_{rgb,sem,dep}.png
```

### 2.4 世界清理（演示脚本被强杀后遗留 actor 时）

```bash
conda activate carla && python -c "
import carla
c = carla.Client('localhost', 2000); c.set_timeout(15)
actors = [a for a in c.get_world().get_actors()
          if a.type_id.startswith(('vehicle.', 'walker.', 'sensor.'))]
c.apply_batch([carla.command.DestroyActor(a.id) for a in actors])
print(f'已清理 {len(actors)} 个 actor')"
```

## 3. 自研脚本清单

| 脚本 | 位置 | 用途 |
|---|---|---|
| `test_carla_load.py` | carla 安装目录 | 环境自检：地图加载 + 车辆生成 + 相机采集 |
| `capture_screenshots.py` | `tutorial_out/` | 三传感器多时间点截图（队列取帧防竞态） |
| `parallel_dl.sh` | `~/scripts/` | 多连接并行分块下载器（Range + 206 校验 + max-filesize 防污染） |
| `fix_part5.sh` | `~/scripts/` | 单分块修复工具（AdditionalMaps 下载事故产物，可留作模板） |

## 4. 安装记录（复现步骤）

> 完整过程耗时约 2.5 小时（下载约 40 分钟，其余为解压/测试）。

1. **下载**（官方 S3 桶 `carla-releases.s3.amazonaws.com` 已私有化返回 403，改用官方文档指向的下载站）：
   ```bash
   ~/scripts/parallel_dl.sh https://downloads.carlasim.com/Linux/CARLA_0.9.16.tar.gz \
       /srv/mergerfs-disks/disk03/carla/CARLA_0.9.16.tar.gz 12
   # AdditionalMaps_0.9.16.tar.gz 同理（14.8GB）
   ```
2. **校验 + 解压**：`gzip -t` 通过后 `tar -xzf` 解压到安装目录；地图包同样解压到 CARLA 根目录（自动落入 `CarlaUE4/Content/Carla/Maps/`）。
3. **conda 环境**：
   ```bash
   conda create -n carla python=3.10 -y
   conda activate carla && pip install carla==0.9.16 numpy pillow
   ```
4. **验证**：`test_carla_load.py Town03` 与 `Town10HD`（额外地图）先后通过。

## 5. 已知问题与坑（重要）

### 5.1 `/mnt` 合并视图不可写（mergerfs + 内核 6.8）
`/mnt` 以 `default_permissions` 挂载，内核 6.8 **不支持 FUSE POSIX ACL**（需 6.9+），权限检查只看 mode 位——目录 ACL 对普通用户形同虚设，`mkdir`/写入报 `权限不够`。**底层直连路径 `/srv/mergerfs-disks/disk03/...` 走 ext4 原生 VFS，ACL 正常生效**，故一律使用直连路径。若管理员执行 `sudo chown <user>:<group> /mnt/carla`，则两条路径等价。

### 5.2 下载源与限速
- 官方 S3 桶已私有（403），用 `downloads.carlasim.com`。
- 单连接限速 ~2MB/s；并行 12 连接可达 ~26MB/s。
- **服务器偶发忽略 Range 请求头**（返回 200 + 完整文件），会污染断点续传的分块。防护：下载脚本校验 HTTP 状态码必须为 206，且 `--max-filesize` 提前中止超量响应。

### 5.3 UE4 服务端随机崩溃
长时间运行（本机约 1 小时）后可能 SIGSEGV（Signal 11）段错误。属 CARLA/UE4 已知稳定性问题。**生产使用建议**：`systemd` 自动重启单元，或改用官方 Docker 镜像（`carlasim/carla:0.9.16`）+ `--restart` 策略。

### 5.4 同步模式的"隐形 actor"陷阱
`generate_traffic.py` 默认开启**同步模式**：若无客户端持续 `world.tick()`，客户端快照不刷新——`get_actors()` 返回过期数据（可能显示 0 车辆），但服务端实际有车。演示/巡检场景一律加 `--async`；确需同步模式（RL 训练等）时，保证唯一的 tick 驱动方。

### 5.5 传感器落盘竞态
相机 `listen` 回调持续覆写同一文件，外部 `cp` 会撞上写入产生截断 PNG。正确做法：回调入内存 `queue`（maxsize=1 滚动覆盖），取帧后一次性 `save_to_disk`。

### 5.6 其它
- 测试脚本结束前必须恢复异步模式并销毁自建 actor，避免污染后续实验。
- `pkill -f <脚本名>` 会匹配到包含该字符串的自身命令行，注意错开写法。

## 6. 维护清单

| 事项 | 操作 | 频率 |
|---|---|---|
| 服务端健康 | `ss -tln \| grep 2000` + `test_carla_load.py Town03` | 每次使用前 |
| 世界残留清理 | §2.4 命令 | 每次异常中断后 |
| 版本升级 | 下载新版包 → 解压到新目录 → `pip install carla==<新版本>` → 跑自检；旧目录回滚备用 | 按需 |
| 磁盘回收 | 删除两个 tar.gz（-23GB） | 确认稳定后 |
| 崩溃自动恢复 | systemd unit 或 Docker `--restart`（待办） | 建议尽快 |

## 7. 与 AIRobotSim 的集成点（规划）

- **传感器模块**（`sensors/`）：CARLA 相机/激光雷达/IMU/GPS 数据流 ↔ 自研传感器物理模型对照验证
- **SLAM / 导航**（`algorithms/`）：利用 CARLA 真值位姿与 HD Map 做基准
- **RL 训练**（`rl/`）：同步模式 + 固定步长做 Gym 风格环境封装
- **交通 / 城市数字孪生**（v0.9.0 规划）：CARLA ↔ SUMO 联合仿真（`Co-Simulation/Sumo/` 自带桥接）
