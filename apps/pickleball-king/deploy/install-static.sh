#!/usr/bin/env bash
# 安装/更新匹克球国王赛静态站点：解压代码包到 /opt/pickleball-king
# 用法：bash install-static.sh /tmp/pickleball-king.tar.gz
# 代码包结构：web/*（html/css/js）+ engine/king.js
set -euo pipefail

APP_DIR=/opt/pickleball-king
TARBALL="${1:?用法: install-static.sh <tarball>}"

if [ ! -f "$TARBALL" ]; then
  echo "找不到代码包: $TARBALL" >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

tar -xzf "$TARBALL" -C "$work"

if [ ! -d "$work/web" ] || [ ! -f "$work/engine/king.js" ]; then
  echo "代码包结构不对：需要 web/ 与 engine/king.js" >&2
  exit 1
fi

mkdir -p "$APP_DIR"
rm -rf "$APP_DIR/engine"
cp -r "$work/engine" "$APP_DIR/engine"

# 站点根目录放 html/css/js，页面里的 ../engine/king.js 仍解析到 /engine/king.js
find "$APP_DIR" -maxdepth 1 -type f \( -name '*.html' -o -name '*.css' -o -name '*.js' \) -delete
cp "$work"/web/*.html "$APP_DIR"/
cp "$work"/web/*.css "$APP_DIR"/
cp "$work"/web/*.js "$APP_DIR"/

chown -R root:root "$APP_DIR"
chmod -R a+rX "$APP_DIR"

echo "站点文件已更新: $APP_DIR"
ls -1 "$APP_DIR"