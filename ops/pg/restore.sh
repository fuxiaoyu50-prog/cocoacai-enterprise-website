#!/usr/bin/env bash
# PostgreSQL 恢复（把指定备份恢复到目标库，并做完整性校验）
# 用法：restore.sh <备份文件> [目标库]
# 安全要求：默认恢复到 <目标库>_restore，绝不覆盖业务库；只有显式 RESTORE_IN_PLACE=1 才允许覆盖同名库。
# 记录：版本、备份时间与大小、校验和、恢复起止时间、关键表行数、日志
set -euo pipefail

DUMP="${1:-}"
TARGET="${2:-${DB_NAME:-cocoacai}_restore}"
LOG_DIR="${LOG_DIR:-/var/log/cocoacai}"
mkdir -p "$LOG_DIR"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*" | tee -a "${LOG_DIR}/restore.log"; }
die() { log "失败：$*"; exit 1; }

[ -n "$DUMP" ] || die "用法：restore.sh <备份文件> [目标库]"
[ -f "$DUMP" ] || die "备份文件不存在：$DUMP"
[ -s "$DUMP" ] || die "备份文件为空，视为失败"
if [ "${RESTORE_IN_PLACE:-0}" != "1" ] && [ "$TARGET" = "${DB_NAME:-cocoacai}" ]; then
  die "拒绝覆盖业务库；请使用其他目标库名，或显式设置 RESTORE_IN_PLACE=1"
fi

log "PostgreSQL 版本：$(psql -tAc 'select version()')"
size=$(stat -c %s "$DUMP")
if [ -f "${DUMP}.sha256" ]; then
  expect=$(awk '{print $1}' "${DUMP}.sha256")
  actual=$(sha256sum "$DUMP" | awk '{print $1}')
  [ "$expect" = "$actual" ] || die "校验和不匹配，拒绝恢复"
  log "校验和通过：${actual}"
else
  log "警告：无 .sha256 旁证文件，跳过校验和比对"
fi
log "备份文件：$(basename "$DUMP")（${size} 字节，修改时间 $(date -r "$DUMP" '+%F %T')）"

log "重建目标库 ${TARGET}"
dropdb --if-exists "$TARGET"
createdb "$TARGET"

start_epoch=$(date +%s)
if ! pg_restore -d "$TARGET" --no-owner --no-privileges --exit-on-error "$DUMP"; then
  die "pg_restore 失败"
fi
secs=$(( $(date +%s) - start_epoch ))
log "恢复完成，耗时 ${secs}s"

log "关键表行数检查"
tables=$(psql -v ON_ERROR_STOP=1 -d "$TARGET" -tAc "select relname from pg_stat_user_tables order by relname" | tr -d '\r')
[ -n "$tables" ] || die "恢复后没有任何业务表，视为失败"
while IFS= read -r t; do
  [ -n "$t" ] || continue
  n=$(psql -v ON_ERROR_STOP=1 -d "$TARGET" -tAc "select count(*) from \"$t\"" | tr -d '\r')
  case "$n" in ''|*[!0-9]*) die "统计表 $t 失败" ;; esac
  log "  ${t}: ${n} 行"
done <<< "$tables"

log "恢复演练结束：耗时 ${secs}s，目标库 ${TARGET}（未触碰业务库）"
