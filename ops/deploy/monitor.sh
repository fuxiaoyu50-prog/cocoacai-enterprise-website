#!/usr/bin/env bash
# 主机健康检查：磁盘、内存、服务存活、数据库可用、备份新鲜度
# 用法：monitor.sh [--quiet]
# 退出码：0 全部正常；1 有告警（可直接接 cron/阿里云云监控自定义脚本）
set -euo pipefail

QUIET="${1:-}"
DSK_MAX="${DSK_MAX:-85}"
MEM_MIN="${MEM_MIN:-300}"
BACKUP_MAX_AGE_H="${BACKUP_MAX_AGE_H:-30}"
APP_HEALTH="http://127.0.0.1:${PORT:-8000}/api/health"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cocoacai}"

say() { [ "$QUIET" = "--quiet" ] || printf '%s\n' "$*"; }
warn() { printf 'ALERT %s\n' "$*"; ALERT=1; }
ALERT=0

# 磁盘
while read -r use mount; do
  u=${use%\%}
  if [ "$u" -ge "$DSK_MAX" ]; then warn "磁盘 ${mount} 使用率 ${u}%（阈值 ${DSK_MAX}%）"; fi
  say "磁盘 ${mount}: ${u}%"
done < <(df -P -x tmpfs -x devtmpfs | awk 'NR>1 {print $5, $6}')

# 可用内存
avail=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
if [ "$avail" -lt "$MEM_MIN" ]; then warn "可用内存仅 ${avail}MB（阈值 ${MEM_MIN}MB）"; fi
say "可用内存: ${avail}MB"

# 服务存活
for unit in cocoacai-api nginx; do
  if systemctl is-active --quiet "$unit"; then say "服务 ${unit}: active"; else warn "服务 ${unit} 未运行"; fi
done

# 应用健康
if curl -fsS --max-time 3 "$APP_HEALTH" | grep -q '"ok":true'; then say "健康检查: ok"; else warn "健康检查失败"; fi

# 数据库（本机回环）
if command -v psql >/dev/null; then
  if psql -h 127.0.0.1 -tAc 'select 1' >/dev/null 2>&1; then say "PostgreSQL: 可连接"; else warn "PostgreSQL 无法连接"; fi
fi

# 飞书业务表备份新鲜度（P0-5）：快照目录形如 feishu-YYYYMMDD-HHMMSS，以 manifest.json 为落点
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cocoacai/feishu}"
latest=$(ls -1dt "${BACKUP_DIR}"/feishu-* 2>/dev/null | head -1 || true)
if [ -z "$latest" ]; then
  warn "未找到飞书备份快照（${BACKUP_DIR}）"
else
  mark="$latest/manifest.json"
  [ -f "$mark" ] || mark="$latest"
  age_h=$(( ( $(date +%s) - $(stat -c %Y "$mark") ) / 3600 ))
  if [ "$age_h" -ge "$BACKUP_MAX_AGE_H" ]; then warn "最近飞书备份已 ${age_h} 小时（阈值 ${BACKUP_MAX_AGE_H}h）"; fi
  say "最近飞书备份: $(basename "$latest")（${age_h}h 前）"
  if [ -f "$latest/manifest.json" ] && command -v node >/dev/null; then
    if ! node -e '
      const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      const bad = (m.errors || []).length + (m.required_missing || []).length;
      process.exit(bad ? 1 : 0);
    ' "$latest/manifest.json" >/dev/null 2>&1; then
      warn "最近快照 manifest 标记了失败或必需表缺失（$(basename "$latest")）"
    fi
  fi
fi

exit "$ALERT"
