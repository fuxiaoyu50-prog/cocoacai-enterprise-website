#!/usr/bin/env bash
# PostgreSQL 备份 + 恢复演练脚本（T1-P0-5）
#
# 目标：每次执行都真的恢复一次，而不是只做备份就宣布「有备份」。
#   RPO ≤ 24 小时（每日全量；WAL 归档/PITR 属 T1-P1，需云资源确定后实施）
#   RTO 4–24 小时（本脚本恢复耗时即为实测值，需记录到运维记录）
#
# 用法：
#   ./scripts/pg-backup-restore-drill.sh --check          # 只检查工具与连通性
#   ./scripts/pg-backup-restore-drill.sh                  # 备份 + 恢复到演练库 + 比对行数
#   BACKUP_DIR=/data/backup KEEP=7 ./scripts/pg-backup-restore-drill.sh
#
# 环境变量（不要写进仓库）：PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
# 建议用 ~/.pgpass 或 systemd 的 EnvironmentFile 提供密码，不要写在命令行里。
#
# 验证层级（截至 2026-12-27，勿混淆）：
#   [x] 脚本编写完成
#   [x] 本机临时 PostgreSQL 16.2 实例正反向实跑通过（备份 15,198 字节、恢复 2 秒、
#       3 表 1800 行行数一致；空库反证退出码 1）。完整命令、样本 SQL、工具版本与
#       脚本 SHA-256 见 docs/V2/evidence/pg-drill-20261227.log。
#   [ ] 真实 ECS 上执行    [ ] OSS 异地备份与告警    [ ] 生产体量恢复演练
# 因此本机结果不等同于生产可用：样本仅 3 表 1800 行，恢复耗时不可作为生产 RTO。

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/cocoacai}"
KEEP="${KEEP:-7}"
DB="${PGDATABASE:-cocoacai}"
TS="$(date +%Y%m%dT%H%M%S)"
DUMP_FILE="${BACKUP_DIR}/${DB}_${TS}.dump"
DRILL_DB="${DB}_drill_${TS}"

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { printf '错误：%s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "缺少命令 $1，请先安装 PostgreSQL 客户端"; }

check_tools() {
  need pg_dump; need pg_restore; need psql; need createdb; need dropdb
  log "pg_dump: $(pg_dump --version)"
  log "psql:    $(psql --version)"
  psql -d "$DB" -tAc 'select 1' >/dev/null || die "无法连接数据库 ${DB}（检查 PGHOST/PGPORT/PGUSER/PGPASSWORD）"
  log "数据库 ${DB} 连接正常"
  log "备份目录：${BACKUP_DIR}；保留份数：${KEEP}"
}

table_counts() {
  # 输出 "表名 行数"，用于备份前后一致性比对。
  # 注意：Windows 上 psql 输出带 \r，必须剥掉，否则表名会被污染成 "t\r"；
  # 同时逐一校验行数必须是纯数字，任何一个统计失败都要中断，不能让「两边一样地失败」被当成一致。
  local db="$1"
  local tables t n
  tables="$(psql -v ON_ERROR_STOP=1 -d "$db" -tA -c "
    select relname from pg_stat_user_tables order by relname
  " | tr -d '\r')"
  [ -n "$tables" ] || die "数据库 ${db} 中没有业务表，无法比对（是否连错库？）"
  while IFS= read -r t; do
    [ -n "$t" ] || continue
    n="$(psql -v ON_ERROR_STOP=1 -d "$db" -tA -c "select count(*) from \"$t\"" | tr -d '\r')"
    case "$n" in
      ''|*[!0-9]*) die "统计表 ${t} 行数失败（返回：${n}）" ;;
    esac
    printf '%s %s\n' "$t" "$n"
  done <<< "$tables"
}

main() {
  if [ "${1:-}" = "--check" ]; then
    mkdir -p "$BACKUP_DIR"
    check_tools
    log "自检通过（未执行备份与恢复）"
    exit 0
  fi

  mkdir -p "$BACKUP_DIR"
  check_tools

  log "1/6 备份：${DUMP_FILE}"
  pg_dump -d "$DB" -Fc -f "$DUMP_FILE"
  local dump_bytes
  dump_bytes="$(wc -c < "$DUMP_FILE" | tr -d ' ')"
  [ "$dump_bytes" -gt 1024 ] || die "备份文件只有 ${dump_bytes} 字节，视为失败"
  log "    备份完成，${dump_bytes} 字节"

  log "2/6 记录源库行数"
  local src_counts
  src_counts="$(table_counts "$DB")"
  local src_tables
  src_tables="$(printf '%s\n' "$src_counts" | grep -c . || true)"
  log "    源库 ${src_tables} 张业务表"

  log "3/6 创建演练库 ${DRILL_DB}"
  createdb "$DRILL_DB"

  cleanup() {
    log "清理演练库 ${DRILL_DB}"
    dropdb --if-exists "$DRILL_DB" || true
  }
  trap cleanup EXIT

  log "4/6 恢复备份到演练库（计时）"
  local t0 t1
  t0="$(date +%s)"
  pg_restore -d "$DRILL_DB" --no-owner --exit-on-error "$DUMP_FILE"
  t1="$(date +%s)"
  log "    恢复耗时 $((t1 - t0)) 秒"

  log "5/6 比对行数（源库 vs 演练库）"
  local drill_counts
  drill_counts="$(table_counts "$DRILL_DB")"
  if [ "$src_counts" != "$drill_counts" ]; then
    printf '源库：\n%s\n演练库：\n%s\n' "$src_counts" "$drill_counts" >&2
    die "行数不一致，恢复结果不可信"
  fi
  log "    全部 ${src_tables} 张表行数一致"

  log "6/6 轮转旧备份（保留最近 ${KEEP} 份）"
  ls -1t "${BACKUP_DIR}/${DB}_"*.dump 2>/dev/null | tail -n "+$((KEEP + 1))" | while read -r old; do
    rm -f -- "$old"
    log "    删除旧备份 $(basename "$old")"
  done

  log "演练完成：备份 ${DUMP_FILE}，恢复耗时 $((t1 - t0)) 秒，行数全部一致"
}

main "$@"
