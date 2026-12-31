#!/bin/sh
set -e
rm -rf dist
mkdir -p dist

# 后端源码 + 启动脚本（run.sh 必须进入 dist，运行时工作根目录即 dist）
cp server/*.js dist/
cp run.sh dist/
chmod 755 dist/run.sh

# 官网静态文件 + 后台前端
mkdir -p dist/public
cp index.html styles.css script.js dist/public/ 2>/dev/null || true
if [ -d assets ]; then cp -r assets dist/public/assets; fi
mkdir -p dist/public/app
cp -r app/. dist/public/app/ 2>/dev/null || true

# 氧芙商城（独立 H5 单页，/shop）
mkdir -p dist/public/shop
cp -r shop/. dist/public/shop/ 2>/dev/null || true

# 飞书备份 / 恢复演练脚本（P0-5）：随版本发布，systemd timer 调用 current 下的脚本
mkdir -p dist/ops/backup dist/ops/deploy
cp ops/backup/*.js dist/ops/backup/
cp ops/backup/*.service ops/backup/*.timer ops/backup/*.example dist/ops/backup/ 2>/dev/null || true
# 发布前字段预检（P0-3）：03-deploy 在切换软链后调用
cp ops/deploy/preflight-fields.js dist/ops/deploy/

for required in dist/server.js dist/run.sh dist/public/index.html; do
  if [ ! -f "$required" ]; then
    echo "missing required runtime file: $required" >&2
    exit 1
  fi
done
if [ ! -x dist/run.sh ]; then
  echo "dist/run.sh is not executable" >&2
  exit 1
fi

echo "build done"
