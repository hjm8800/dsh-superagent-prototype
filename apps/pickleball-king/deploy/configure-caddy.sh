#!/usr/bin/env bash
# 在 Caddyfile 中写入/更新匹克球国王赛站点（不覆盖其他站点）
# 用法：DOMAIN=pk.morebrighter.cn bash configure-caddy.sh
set -euo pipefail

DOMAIN="${DOMAIN:?用法: DOMAIN=pk.morebrighter.cn bash configure-caddy.sh}"
ROOT_DIR="${ROOT_DIR:-/opt/pickleball-king}"
CADDYFILE=/etc/caddy/Caddyfile
MARK_START="# >>> dsh-apps: pickleball-king"
MARK_END="# <<< dsh-apps: pickleball-king"
TS=$(date +%s)
BACKUP="$CADDYFILE.bak.pickleball-king-$TS"

cp "$CADDYFILE" "$BACKUP"
echo "已备份: $BACKUP"

if grep -qF "$MARK_START" "$CADDYFILE"; then
  awk -v start="$MARK_START" -v end="$MARK_END" '
    index($0, start) { skip = 1 }
    !skip { print }
    index($0, end) { skip = 0 }
  ' "$CADDYFILE" > "$CADDYFILE.tmp"
  mv "$CADDYFILE.tmp" "$CADDYFILE"
fi

cat >> "$CADDYFILE" <<EOF

$MARK_START
https://$DOMAIN {
	encode zstd gzip
	root * $ROOT_DIR
	header / Cache-Control "no-cache"
	header /index.html Cache-Control "no-cache, no-store, must-revalidate"
	header /game.html Cache-Control "no-cache, no-store, must-revalidate"
	header /rank.html Cache-Control "no-cache, no-store, must-revalidate"
	header /rules.html Cache-Control "no-cache, no-store, must-revalidate"
	header /assets/* Cache-Control "public, max-age=31536000, immutable"
	try_files {path} {path}/ /index.html
	file_server
}
$MARK_END
EOF

if ! caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
  echo "Caddyfile 校验失败，回滚到 $BACKUP" >&2
  cp "$BACKUP" "$CADDYFILE"
  exit 1
fi

# 全局配置里 admin off，caddy reload 不可用，只能 restart
systemctl restart caddy
sleep 3

if ! systemctl is-active --quiet caddy; then
  echo "Caddy 启动失败，回滚到 $BACKUP 并重启" >&2
  cp "$BACKUP" "$CADDYFILE"
  systemctl restart caddy
  exit 1
fi

echo "已写入站点 https://$DOMAIN（根目录 $ROOT_DIR）并重启 Caddy"
if [ "${WAIT_CERT:-0}" = "1" ]; then
  echo "本机验证："
  curl -s -o /dev/null -w '  主页 HTTP %{http_code}\n' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/"
  curl -s -o /dev/null -w '  engine HTTP %{http_code}\n' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/engine/king.js"
fi
if ! getent hosts "$DOMAIN" >/dev/null 2>&1; then
  echo "提示：$DOMAIN 还没有 DNS 解析，Caddy 会在解析生效后自动申请证书。"
fi