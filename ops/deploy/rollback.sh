#!/usr/bin/env bash
# 手工回滚：把 current 软链切到指定版本（或上一个版本）并重启 + 健康检查
# 用法：rollback.sh            → 回到上一个版本
#       rollback.sh <版本目录名> → 回到指定版本，如 20261227-101500
set -euo pipefail

APP_ROOT="${APP_ROOT:-/srv/cocoacai}"
PORT="${PORT:-8000}"
TARGET="${1:-}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf '[%s] 错误：%s\n' "$(date '+%F %T')" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行"
current="$(readlink -f "${APP_ROOT}/current" 2>/dev/null || true)"
[ -n "$current" ] || die "current 软链不存在，无法判断当前版本"

if [ -z "$TARGET" ]; then
  TARGET="$(ls -1dt "${APP_ROOT}/releases/"* | grep -v "^${current}$" | head -1 | xargs -r basename)"
  [ -n "$TARGET" ] || die "没有可回滚的历史版本"
fi

DEST="${APP_ROOT}/releases/${TARGET}"
[ -d "$DEST" ] || die "目标版本不存在：$DEST"

log "当前版本：$(basename "$current")；回滚目标：${TARGET}"
ln -sfn "$DEST" "${APP_ROOT}/current"
systemctl restart cocoacai-api

for _ in $(seq 1 20); do
  if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" | grep -q '"ok":true'; then
    log "回滚完成且健康检查通过：${TARGET}"
    exit 0
  fi
  sleep 1
done

die "回滚后健康检查失败，当前软链指向 ${TARGET}，需要人工介入"
