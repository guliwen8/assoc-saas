#!/usr/bin/env bash
# 商协会云 SaaS — 一键部署脚本（阿里云 39.108.105.89，与 Atoms 共机）
#
# 用法：
#   ./deploy/deploy.sh                 # 构建 + 迁移 + 重启服务
#   ./deploy/deploy.sh --skip-build    # 只迁移 + 重启
#
# 前提：代码已 clone 到 /var/www/assoc-saas，且 backend/.env 已配置。

set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/assoc-saas}"
BACKEND_DIR="$APP_DIR/backend"
LOG_TAG="[deploy]"

echo "$LOG_TAG 1/5 安装依赖…"
cd "$APP_DIR"
npm install --registry=https://registry.npmmirror.com --omit=dev --no-audit --no-fund

echo "$LOG_TAG 2/5 构建后端…"
cd "$BACKEND_DIR"
npm run build

echo "$LOG_TAG 3/5 构建前端…"
cd "$APP_DIR"
# BASE_PATH：部署在子路径（如 /assoc/）时指定；独立域名部署留空
BASE_PATH="${BASE_PATH:-/assoc/}"
API_BASE="${API_BASE:-/assoc/api}"
export VITE_BASE_PATH="$BASE_PATH"
export VITE_API_BASE="$API_BASE"
npm run build --workspace frontend/admin
npm run build --workspace frontend/super
npm run build --workspace frontend/wx

echo "$LOG_TAG 4/5 同步静态资源…"
mkdir -p /var/www/assoc-saas/dist /var/www/assoc-saas/dist-super /var/www/assoc-saas/dist-wx
rm -rf /var/www/assoc-saas/dist/* /var/www/assoc-saas/dist-super/* /var/www/assoc-saas/dist-wx/*
cp -r "$APP_DIR/frontend/admin/dist/." /var/www/assoc-saas/dist/
cp -r "$APP_DIR/frontend/super/dist/." /var/www/assoc-saas/dist-super/
cp -r "$APP_DIR/frontend/wx/dist/." /var/www/assoc-saas/dist-wx/

echo "$LOG_TAG 5/5 数据库迁移 + 重启服务…"
cd "$BACKEND_DIR"
# 生产环境用编译产物执行迁移（SQL 已随构建拷贝到 dist）
node dist/db/migrate.js

if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files | grep -q assoc-saas; then
  systemctl restart assoc-saas
  systemctl --no-pager status assoc-saas | head -10 || true
else
  echo "$LOG_TAG 未检测到 systemd 服务，改用 pm2/nohup 手动重启："
  echo "  pm2 restart assoc-saas || nohup node dist/server.js > /var/log/assoc-saas.log 2>&1 &"
fi

echo "$LOG_TAG 部署完成。访问：http://39.108.105.89${BASE_PATH}  健康检查：curl http://127.0.0.1:3000/health"
