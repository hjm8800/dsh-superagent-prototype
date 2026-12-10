#!/bin/bash
# 服务器上恢复记录表生成器的 Caddy 站点区块。
# 背景：/etc/caddy/Caddyfile 由 dsh-webui 管理，整文件重新生成时可能丢掉本应用的
#       # >>> dsh-apps: material-record-generator 区块（market-dept-tracker 也遇到过）。
# 用法：bash /opt/material-record-generator/deploy/restore-caddy.sh
# 依赖：configure-caddy.sh 曾执行过，区块已保存到同目录 caddy-site-block.caddy。
set -euo pipefail

TAG=material-record-generator
CADDYFILE=/etc/caddy/Caddyfile
BLOCK_FILE=/opt/material-record-generator/deploy/caddy-site-block.caddy

if [ ! -f "$BLOCK_FILE" ]; then
  echo "[error] 找不到已保存的站点区块：$BLOCK_FILE（请先执行一次 configure-caddy.sh）" >&2
  exit 1
fi

python3 - "$CADDYFILE" "$BLOCK_FILE" "$TAG" <<'PY'
import re
import sys
from pathlib import Path

caddyfile, block_file, tag = sys.argv[1], sys.argv[2], sys.argv[3]
path = Path(caddyfile)
text = path.read_text(encoding='utf-8')
block = Path(block_file).read_text(encoding='utf-8').strip('\n')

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
if updated != text:
    backup = Path(f'/etc/caddy/Caddyfile.bak.restore-{int(__import__("time").time())}')
    backup.write_text(text, encoding='utf-8')
    path.write_text(updated, encoding='utf-8')
    print('caddyfile', action, 'backup:', backup)
else:
    print('caddyfile unchanged')
PY

caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
systemctl restart caddy
sleep 3
systemctl is-active caddy
echo "已恢复 material-record-generator 的 Caddy 站点区块"
