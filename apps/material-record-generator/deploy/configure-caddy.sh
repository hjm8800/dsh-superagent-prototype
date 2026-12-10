#!/bin/bash
# 在服务器上（root）为记录表生成器写入 Caddy 反向代理站点（带 HTTP Basic 认证）。
# 用法：
#   DOMAIN=wz.morebrighter.cn PORT=8092 AUTH_USER=material AUTH_PASSWORD='xxx' bash configure-caddy.sh
# 幂等：已存在同名 # >>> dsh-apps: material-record-generator 区块时整体替换。
set -euo pipefail

DOMAIN=${DOMAIN:?需要 DOMAIN}
PORT=${PORT:-8092}
AUTH_USER=${AUTH_USER:-material}
AUTH_PASSWORD=${AUTH_PASSWORD:?需要 AUTH_PASSWORD}
TAG=material-record-generator
CADDYFILE=/etc/caddy/Caddyfile

if ! command -v caddy >/dev/null 2>&1; then
  echo "[error] 服务器没有 caddy" >&2
  exit 1
fi

echo "== 1. 生成 Basic Auth 密码哈希 =="
HASH=$(caddy hash-password --plaintext "$AUTH_PASSWORD")

echo "== 2. 备份 Caddyfile =="
cp -a "$CADDYFILE" "${CADDYFILE}.bak.$(date +%s)"

echo "== 3. 写入站点区块 =="
DOMAIN="$DOMAIN" PORT="$PORT" AUTH_USER="$AUTH_USER" HASH="$HASH" TAG="$TAG" python3 - <<'PY'
import os
import re
from pathlib import Path

path = Path('/etc/caddy/Caddyfile')
text = path.read_text(encoding='utf-8')
domain = os.environ['DOMAIN']
port = os.environ['PORT']
user = os.environ['AUTH_USER']
hashed = os.environ['HASH']
tag = os.environ['TAG']

block = f'''# >>> dsh-apps: {tag}
https://{domain} {{
\tencode zstd gzip

\tbasic_auth {{
\t\t{user} {hashed}
\t}}

\treverse_proxy 127.0.0.1:{port}
}}
# <<< dsh-apps: {tag}'''

pattern = re.compile(
    r'# >>> dsh-apps: ' + re.escape(tag) + r'.*?# <<< dsh-apps: ' + re.escape(tag),
    re.S,
)
if pattern.search(text):
    updated = pattern.sub(block, text)
    action = 'replaced'
else:
    updated = text.rstrip('\n') + '\n\n' + block + '\n'
    action = 'appended'
path.write_text(updated, encoding='utf-8')
print('caddyfile', action)

# 把本次写入的区块另存一份，Caddyfile 被 dsh-webui 重新生成后可用 restore-caddy.sh 直接恢复（不需要密码）
saved = Path('/opt/material-record-generator/deploy/caddy-site-block.caddy')
saved.parent.mkdir(parents=True, exist_ok=True)
saved.write_text(block + '\n', encoding='utf-8')
print('saved block ->', saved)
PY

echo "== 4. 校验并重启 Caddy（admin off，不能 reload） =="
caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
systemctl restart caddy
sleep 3
systemctl is-active caddy

echo "== 5. 本机验证（Host 解析到 127.0.0.1） =="
echo -n "  无认证访问 => "
curl -sk -o /dev/null -w '%{http_code}\n' --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/"
echo -n "  带认证访问 => "
curl -sk -o /dev/null -w '%{http_code}\n' -u "${AUTH_USER}:${AUTH_PASSWORD}" --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/api/status"
echo "完成：https://${DOMAIN}/（用户名 ${AUTH_USER}）"
