#!/usr/bin/env bash
# 应用部署：源码 → 版本目录 → 切换软链 → 重启 → 健康检查 → 失败自动回滚
# 用法：03-deploy.sh <源码目录>
# 设计：releases/<时间戳> 保留历史版本，current 软链指向运行版本，回滚 = 切软链 + 重启
set -euo pipefail

SRC="${1:-}"
APP_USER="${APP_USER:-cocoacai}"
APP_ROOT="${APP_ROOT:-/srv/cocoacai}"
PORT="${PORT:-8000}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf '[%s] 错误：%s\n' "$(date '+%F %T')" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行"
[ -n "$SRC" ] && [ -d "$SRC" ] || die "用法：03-deploy.sh <源码目录>"
[ -f "/etc/cocoacai/api.env" ] || die "缺少 /etc/cocoacai/api.env（参考 ops/deploy/api.env.example，权限需 600）"

TS="$(date '+%Y%m%d-%H%M%S')"
REL="${APP_ROOT}/releases/${TS}"
PREV="$(readlink -f "${APP_ROOT}/current" 2>/dev/null || true)"

log "构建产物到 ${REL}"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$REL"
rsync -a --delete "${SRC}/" "${REL}/"
[ -f "${REL}/server/server.js" ] || die "产物缺少 server/server.js，疑似构建失败"
chown -R "$APP_USER:$APP_USER" "$REL"

log "安装/刷新 systemd 单元与 Nginx 站点"
install -m 644 "$(dirname "$0")/../cocoacai-api.service" /etc/systemd/system/cocoacai-api.service
install -m 644 "$(dirname "$0")/nginx-cocoacai.conf" /etc/nginx/sites-available/cocoacai.conf
ln -sf /etc/nginx/sites-available/cocoacai.conf /etc/nginx/sites-enabled/cocoacai.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t || die "Nginx 配置校验失败"

# 飞书备份定时任务（P0-5）：单元随发布更新，凭据在 /etc/cocoacai/backup.env（600，缺失时先用 RESTORE/备份脚本手工验证）
if [ -f "${SRC}/ops/backup/cocoacai-feishu-backup.service" ]; then
  install -d -m 700 -o "$APP_USER" -g "$APP_USER" /var/backups/cocoacai/feishu
  install -m 644 "${SRC}/ops/backup/cocoacai-feishu-backup.service" /etc/systemd/system/cocoacai-feishu-backup.service
  install -m 644 "${SRC}/ops/backup/cocoacai-feishu-backup.timer" /etc/systemd/system/cocoacai-feishu-backup.timer
  install -d -m 750 /etc/cocoacai
  if [ ! -f /etc/cocoacai/backup.env ]; then
    install -m 600 -o root -g root "${SRC}/ops/backup/backup.env.example" /etc/cocoacai/backup.env
    log "已生成 /etc/cocoacai/backup.env 模板，请填入飞书凭据与告警 Webhook 后再启用 timer"
  fi
  systemctl daemon-reload
  systemctl enable cocoacai-feishu-backup.timer >/dev/null 2>&1 || true
fi

log "切换软链并重启"
ln -sfn "$REL" "${APP_ROOT}/current"
systemctl daemon-reload

# 扩展字段预检：在发布窗口内补建「请求ID / 通知状态 / 服务销售经理」，
# 避免上线后由首位客户下单触发生产表结构变更；失败不阻断发布，但必须人工确认
if [ -f "${REL}/ops/deploy/preflight-fields.js" ] && [ -f /etc/cocoacai/api.env ]; then
  log "扩展字段预检"
  ( set -a; . /etc/cocoacai/api.env; set +a; cd "$REL" && node ops/deploy/preflight-fields.js ) \
    || log "扩展字段预检未通过，请到后台确认字段是否已存在"
fi

systemctl enable cocoacai-api >/dev/null 2>&1 || true
systemctl restart cocoacai-api
systemctl reload nginx

log "健康检查（最多等 30 秒）"
ok=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" | grep -q '"ok":true'; then ok=1; break; fi
  sleep 1
done

if [ "$ok" != "1" ]; then
  log "健康检查失败，开始回滚"
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    ln -sfn "$PREV" "${APP_ROOT}/current"
    systemctl restart cocoacai-api
    sleep 3
    if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/api/health" | grep -q '"ok":true'; then
      log "回滚成功，当前恢复到 $(basename "$PREV")；新版本 ${TS} 保留待排查"
      die "部署失败已回滚（新版本未生效）"
    fi
    die "回滚后仍不健康，需要人工介入；当前软链指向 $(basename "$PREV")"
  fi
  die "部署失败且无可回滚版本，需要人工介入"
fi
log "部署成功：$(basename "$REL")"

log "清理旧版本，保留最近 ${KEEP_RELEASES} 份（current 指向的版本始终保留）"
current="$(readlink -f "${APP_ROOT}/current")"
ls -1dt "${APP_ROOT}/releases/"* 2>/dev/null | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
  [ "$(readlink -f "$old")" = "$current" ] && continue
  rm -rf "$old"
  log "已删除旧版本 $(basename "$old")"
done

log "内存占用快照（供 4GB 预算复核）"
systemctl show cocoacai-api -p MemoryCurrent 2>/dev/null || true
free -m | sed -n '1,2p'
