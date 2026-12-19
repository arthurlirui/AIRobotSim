#!/bin/bash
# D0-1 构建驱动：CARLA 1.0 源码构建 + AIR* 插件注入验证
#
# 用法（本机 Ubuntu 24.04 + RTX 5090，无免密 sudo）：
#   nohup bash desktop/d0/build_carla_d0.sh > ~/tools/carla-build.log 2>&1 &
#
# 前置（脚本自行处理）：
#   - AIR* 插件已注入 ~/tools/carla-src/Unreal/CarlaUnreal/Plugins/（见 runbook D0-1）
#   - git-lfs 本地二进制 ~/tools/bin（apt 缺 git-lfs，无法 sudo 安装）
#   - --skip-prerequisites：apt 依赖已逐项核对，仅缺 libxml2-dev /
#     libnss3-dev（先试构建，UE 自带 clang 工具链下载不需要 sudo）
set -o pipefail

CARLA_SRC="$HOME/tools/carla-src"
CARLA_PYROOT="$HOME/miniconda3/envs/carla"   # Python 3.12 conda 环境
LOG="$HOME/tools/carla-build.log"

export PATH="$HOME/tools/bin:$PATH"
command -v git-lfs >/dev/null || { echo "FATAL: git-lfs 不在 PATH"; exit 1; }
git lfs install --skip-repo 2>/dev/null || true

cd "$CARLA_SRC" || exit 1

echo "[D0-1] $(date -Is) 开始 CarlaSetup.sh（内容包 + DLSS SDK + UE 5.8 构建 + CARLA CMake）"
bash CarlaSetup.sh \
    --skip-prerequisites \
    --python-root "$CARLA_PYROOT" 2>&1
rc=$?
echo "[D0-1] $(date -Is) CarlaSetup.sh 退出码 $rc"

# AIR* 插件进入构建的直接证据：UE 插件二进制 + BuildManifest
echo "[D0-1] AIR* 插件二进制检查："
find "$CARLA_SRC/Unreal/CarlaUnreal/Plugins/AIR"* \
    -name "*.so" -o -name "*.modules" 2>/dev/null

exit $rc
