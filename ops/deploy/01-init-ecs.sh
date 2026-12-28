#!/usr/bin/env bash
# 阿里云 ECS 初始化（Ubuntu 24.04，2C4G）
# 只做系统层加固与目录准备，不安装业务、不改 DNS、不碰任何云 API。
# 幂等：可重复执行。
set -euo pipefail

APP_USER="${APP_USER:-cocoacai}"
ADMIN_USER="${ADMIN_USER:-deploy}"
APP_ROOT="${APP_ROOT:-/srv/cocoacai}"
SSH_PORT="${SSH_PORT:-22}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { printf '[%s] 错误：%s\n' "$(date '+%F %T')" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 执行"

log "时区与基础包"
timedatectl set-timezone Asia/Shanghai
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg ufw fail2ban logrotate rsync unzip jq htop

log "创建业务账号与目录（不使用 root 运行应用）"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$APP_ROOT" "$APP_ROOT/releases" "$APP_ROOT/shared"
install -d -o "$APP_USER" -g "$APP_USER" -m 750 /var/log/cocoacai
install -d -o "$APP_USER" -g "$APP_USER" -m 750 /var/backups/cocoacai
install -d -m 700 /etc/cocoacai

log "2G swap（4GB 内存下作为 OOM 兜底，不替代内存预算）"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-cocoacai.conf
fi

log "防火墙：默认拒绝入站，仅放行 SSH 与 HTTP/HTTPS；数据库与 Redis 不出网"
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing
ufw allow "${SSH_PORT}/tcp" comment 'ssh'
ufw allow 80/tcp comment 'http'
ufw allow 443/tcp comment 'https'
ufw --force enable
ufw status verbose

log "创建运维登录账号（关闭 root 直登后仍需保留可用入口）"
if ! id -u "$ADMIN_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$ADMIN_USER"
fi
usermod -aG sudo "$ADMIN_USER"
install -d -o "$ADMIN_USER" -g "$ADMIN_USER" -m 700 "/home/${ADMIN_USER}/.ssh"
if [ -s /root/.ssh/authorized_keys ]; then
  install -o "$ADMIN_USER" -g "$ADMIN_USER" -m 600 /root/.ssh/authorized_keys "/home/${ADMIN_USER}/.ssh/authorized_keys"
fi
printf '%s ALL=(ALL) NOPASSWD:ALL\n' "$ADMIN_USER" > /etc/sudoers.d/90-cocoacai-ops
chmod 440 /etc/sudoers.d/90-cocoacai-ops
visudo -cf /etc/sudoers.d/90-cocoacai-ops >/dev/null || die "sudoers 校验失败"

log "SSH 加固：禁用密码登录与 root 直登（务必先确认已配置密钥，否则会锁死自己）"
if [ -s "/home/${ADMIN_USER}/.ssh/authorized_keys" ]; then
  install -d -m 755 /etc/ssh/sshd_config.d
  cat > /etc/ssh/sshd_config.d/99-cocoacai.conf <<'SSHD'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
MaxAuthTries 4
SSHD
  sshd -t && systemctl reload ssh 2>/dev/null || systemctl reload sshd
  log "SSH 已加固"
else
  log "跳过 SSH 加固：未发现 authorized_keys，直接禁用密码登录会导致无法登录"
fi

log "日志轮转（应用与 Nginx 访问日志）"
cat > /etc/logrotate.d/cocoacai <<'LR'
/var/log/cocoacai/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
LR

log "journald 限制，避免日志吃满磁盘"
install -d -m 755 /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=200M\nSystemMaxFileSize=50M\n' > /etc/systemd/journald.conf.d/99-cocoacai.conf
systemctl restart systemd-journald

log "完成。后续步骤：02-install-runtime.sh → 03-deploy.sh"
