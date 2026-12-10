#!/bin/bash
# 在服务器上（root）安装/更新《工程物资全过程管理记录表生成器》为 systemd 常驻服务。
# 用法：bash install-server.sh [代码包路径]（默认 /tmp/material-record-generator.tar.gz）
set -euo pipefail

APP_DIR=/opt/material-record-generator
SERVICE=material-record-generator
APP_USER=matrec
PORT=${MATERIAL_RECORD_PORT:-8092}
PACKAGE=${1:-/tmp/material-record-generator.tar.gz}

if [ ! -f "$PACKAGE" ]; then
  echo "[error] 找不到代码包：$PACKAGE" >&2
  exit 1
fi

echo "== 1. 系统依赖 =="
if ! command -v python3 >/dev/null 2>&1; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3 python3-venv python3-pip
fi
if ! python3 -m venv --help >/dev/null 2>&1; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-venv python3-pip
fi
python3 -V

echo "== 2. 应用用户与目录 =="
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi
mkdir -p "$APP_DIR/data"

echo "== 3. 解压代码（保留 data/ 与 .venv/） =="
tar -xzf "$PACKAGE" -C "$APP_DIR"
mkdir -p "$APP_DIR/data"

echo "== 4. Python 虚拟环境与依赖 =="
if [ ! -x "$APP_DIR/.venv/bin/python" ]; then
  python3 -m venv "$APP_DIR/.venv"
fi
"$APP_DIR/.venv/bin/pip" install --quiet --upgrade pip
"$APP_DIR/.venv/bin/pip" install --quiet -r "$APP_DIR/requirements.txt"

echo "== 5. 权限 =="
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod -R go-w "$APP_DIR"
chmod 750 "$APP_DIR/data"

echo "== 6. systemd 服务 =="
cat > "/etc/systemd/system/${SERVICE}.service" <<UNIT
[Unit]
Description=Material Record Generator (工程物资全过程管理记录表生成器)
After=network.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}
Environment=MATERIAL_RECORD_DATA_DIR=${APP_DIR}/data
Environment=PYTHONDONTWRITEBYTECODE=1
Environment=PYTHONUNBUFFERED=1
ExecStart=${APP_DIR}/.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port ${PORT}
Restart=always
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=${APP_DIR}/data
IPAddressDeny=any
IPAddressAllow=localhost

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null 2>&1 || true
systemctl restart "$SERVICE"
sleep 2
systemctl is-active "$SERVICE"
echo -n "本地健康检查："
curl -s -o /dev/null -w "%{http_code}\n" "http://127.0.0.1:${PORT}/api/status"
echo "完成：systemctl status ${SERVICE}"
