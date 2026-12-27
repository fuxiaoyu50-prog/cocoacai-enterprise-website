#!/usr/bin/env bash
# 安装运行时：Node.js 22 + Nginx + PostgreSQL 16 客户端
# 版本固定，避免"最新版"带来的行为漂移；Node 22 与 CI 保持一致。
set -euo pipefail

NODE_MAJOR="${NODE_MAJOR:-22}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf '[%s] 错误：%s\n' "$(date '+%F %T')" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行"
export DEBIAN_FRONTEND=noninteractive

log "安装 Nginx 与 PostgreSQL 客户端"
apt-get update -qq
apt-get install -y -qq nginx postgresql-client-16

log "安装 Node.js ${NODE_MAJOR}（NodeSource 源）"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != "$NODE_MAJOR" ]; then
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs
fi
node -v
npm -v

log "校验版本与 CI 一致（Node 22）"
node -p 'process.versions.node.split(".")[0]' | grep -qx "$NODE_MAJOR" || die "Node 版本不符合预期"

log "Nginx 基础校验"
nginx -v

log "完成。数据库初始化请执行 ops/pg/init-cluster.sh"
