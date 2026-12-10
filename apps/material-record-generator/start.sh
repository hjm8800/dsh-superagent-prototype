#!/usr/bin/env bash
# 启动《工程物资全过程管理记录表生成器》本地网页服务
set -euo pipefail
cd "$(dirname "$0")"

PORT="${MATERIAL_RECORD_PORT:-8092}"
PYTHON_BIN="${PYTHON:-python3}"
command -v "$PYTHON_BIN" >/dev/null 2>&1 || PYTHON_BIN=python

echo "启动记录表生成器：http://127.0.0.1:${PORT}"
exec "$PYTHON_BIN" -m uvicorn app:app --host 127.0.0.1 --port "$PORT"
