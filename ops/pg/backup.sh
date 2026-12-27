#!/usr/bin/env bash
# PostgreSQL 逻辑备份（pg_dump 自定义格式）+ 校验 + 保留策略 + 结构化日志
# 用法：backup.sh
# 环境变量：DB_NAME（默认 cocoacai）、BACKUP_DIR（默认 /var/backups/cocoacai）、KEEP（默认 7）
# 退出码：0 成功；非 0 失败（供 systemd timer / 监控告警使用）
set -euo pipefail

DB_NAME="${DB_NAME:-cocoacai}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cocoacai}"
KEEP="${KEEP:-7}"
LOG_DIR="${LOG_DIR:-/var/log/cocoacai}"

mkdir -p "$BACKUP_DIR" "$LOG_DIR"
TS="$(date '+%Y%m%d-%H%M%S')"
FILE="${BACKUP_DIR}/${DB_NAME}_${TS}.dump"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*" | tee -a "${LOG_DIR}/backup.log"; }
die() { log "失败：$*"; exit 1; }

start_epoch=$(date +%s)
log "开始备份 ${DB_NAME} -> ${FILE}"
pg_dump -d "$DB_NAME" -Fc --no-owner --no-privileges -f "$FILE" || die "pg_dump 失败"
[ -s "$FILE" ] || die "备份文件为空"
size=$(stat -c %s "$FILE")
[ "$size" -gt 1024 ] || die "备份文件仅 ${size} 字节，视为失败"

sum=$(sha256sum "$FILE" | awk '{print $1}')
printf '%s  %s\n' "$sum" "$(basename "$FILE")" > "${FILE}.sha256"
pg_restore --list "$FILE" > /dev/null || die "备份文件无法被 pg_restore 解析，视为损坏"

secs=$(( $(date +%s) - start_epoch ))
printf 'ts=%s db=%s file=%s bytes=%s sha256=%s elapsed=%ss\n' \
  "$TS" "$DB_NAME" "$(basename "$FILE")" "$size" "$sum" "$secs" >> "${LOG_DIR}/backup.index"
log "完成：${size} 字节，sha256=${sum}，耗时 ${secs}s"

log "应用保留策略：保留最近 ${KEEP} 份"
ls -1t "${BACKUP_DIR}/${DB_NAME}_"*.dump 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r old; do
  rm -f "$old" "${old}.sha256"
  log "已删除旧备份 $(basename "$old")"
done
