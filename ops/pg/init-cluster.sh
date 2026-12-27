#!/usr/bin/env bash
# PostgreSQL 16 单机初始化（Ubuntu 24.04 / 2C4G）
# 用途：在目标 ECS 上首次安装并加固数据库。可重复执行（幂等）。
# 前置：T2 阶段尚无业务 Schema，本脚本只建角色、库与扩展；建表迁移见 docs/V2/MIGRATION_TO_ALIYUN.md。
# 注意：不会自动执行任何破坏性操作；已存在的角色/库跳过创建。
set -euo pipefail

DB_NAME="${DB_NAME:-cocoacai}"
DB_USER="${DB_USER:-cocoacai}"
DB_PASS="${DB_PASS:-}"
PG_VERSION="${PG_VERSION:-16}"
PG_UNIT="postgresql@${PG_VERSION}-main"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf '[%s] 错误：%s\n' "$(date '+%F %T')" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行"
[ -n "$DB_PASS" ] || die "必须通过环境变量提供 DB_PASS（至少 16 位），脚本不生成也不打印密码"

log "安装 PostgreSQL ${PG_VERSION}"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "postgresql-${PG_VERSION}" "postgresql-client-${PG_VERSION}"

log "应用内存与连接配置（与 ops/postgresql.conf.snippet 一致）"
CONF_DIR="/etc/postgresql/${PG_VERSION}/main"
[ -d "$CONF_DIR" ] || die "未找到配置目录 $CONF_DIR"
install -m 644 "$(dirname "$0")/../postgresql.conf.snippet" "${CONF_DIR}/conf.d/cocoacai.conf" 2>/dev/null || \
  cp "$(dirname "$0")/../postgresql.conf.snippet" "${CONF_DIR}/conf.d/cocoacai.conf"

log "加固监听与认证：仅本机回环，禁止公网直连"
sed -i "s/^#\?listen_addresses.*/listen_addresses = 'localhost'/" "${CONF_DIR}/postgresql.conf"
cat > "${CONF_DIR}/pg_hba.conf" <<'HBA'
# 仅允许本机：系统用户走 peer，应用走 scram-sha-256；禁止任何 0.0.0.0/0 条目
local   all             postgres                                peer
local   all             all                                     peer
host    all             all             127.0.0.1/32            scram-sha-256
host    all             all             ::1/128                 scram-sha-256
HBA

log "应用 systemd 内存限制（2200M / OOMScoreAdjust -300）"
install -d -m 755 "/etc/systemd/system/${PG_UNIT}.service.d"
install -m 644 "$(dirname "$0")/../postgresql-memory.conf" "/etc/systemd/system/${PG_UNIT}.service.d/memory.conf"

systemctl daemon-reload
systemctl enable --now "$PG_UNIT"
systemctl restart "$PG_UNIT"
sleep 2
systemctl is-active --quiet "$PG_UNIT" || die "PostgreSQL 未启动成功"

log "创建角色与数据库（已存在则跳过）"
su - postgres -c "psql -v ON_ERROR_STOP=1 -tAc \"select 1 from pg_roles where rolname='${DB_USER}'\"" | grep -q 1 \
  || su - postgres -c "psql -v ON_ERROR_STOP=1 -c \"create role ${DB_USER} login password '${DB_PASS}'\""
su - postgres -c "psql -v ON_ERROR_STOP=1 -tAc \"select 1 from pg_database where datname='${DB_NAME}'\"" | grep -q 1 \
  || su - postgres -c "createdb -O ${DB_USER} ${DB_NAME}"

log "收敛权限：业务账号不是超级用户，不能建库建角色"
su - postgres -c "psql -v ON_ERROR_STOP=1 -d ${DB_NAME} -c \"revoke all on schema public from public; grant usage, create on schema public to ${DB_USER};\""

log "记录版本与配置供备份演练引用"
su - postgres -c "psql -tAc 'select version()'" | tee /var/log/cocoacai-pg-version.txt
log "完成。校验：ss -lntp | grep 5432 应仅见 127.0.0.1"
