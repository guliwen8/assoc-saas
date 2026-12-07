#!/usr/bin/env bash
# 商协会云 SaaS — 服务器一键安装（幂等，可重复执行）
# 用法（在本地执行）：
#   curl -sL https://raw.githubusercontent.com/guliwen8/assoc-saas/main/deploy/remote-install.sh \
#     | ssh -i ~/.ssh/tencent_ai_ed25519 root@39.108.105.89 bash
set -euo pipefail

APP_DIR=/var/www/assoc-saas
PORT=3000
BASE_PATH=/assoc/
API_BASE=/assoc/api
REPO=https://github.com/guliwen8/assoc-saas.git
# 私有仓库需要 GitHub Token：export GH_TOKEN=xxx（无 Token 时只能拉公开仓库）
GH_TOKEN="${GH_TOKEN:-}"

git_pull_repo() {
  if [ -n "$GH_TOKEN" ]; then
    git -c "http.extraheader=Authorization: Bearer $GH_TOKEN" "$@"
  else
    git "$@"
  fi
}

log() { echo "[install] $*"; }

# ---- 1. 依赖 ----
log "1/7 检查依赖…"
command -v git >/dev/null || (apt-get update -qq && apt-get install -y -qq git)
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 18 ]; then
  log "安装 Node.js 20…"
  apt-get update -qq && apt-get install -y -qq ca-certificates curl gnupg >/dev/null
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null 2>&1
  apt-get install -y -qq nodejs >/dev/null
fi
log "node $(node -v) / npm $(npm -v)"

# ---- 2. 代码 ----
log "2/7 拉取代码…"
mkdir -p "$APP_DIR"
cd "$APP_DIR"
if [ -d .git ]; then
  git_pull_repo pull --ff-only || { git_pull_repo fetch origin && git_pull_repo reset --hard origin/main; }
else
  git_pull_repo clone "$REPO" .
fi
git checkout main 2>/dev/null || true

# ---- 3. 依赖与构建 ----
log "3/7 安装依赖并构建（含前端，需要 devDependencies）…"
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund --loglevel=error
cd backend && npm run build && cd ..
export VITE_BASE_PATH="$BASE_PATH"
export VITE_API_BASE="$API_BASE"
npm run build --workspace frontend/admin
npm run build --workspace frontend/super
npm run build --workspace frontend/wx
log "构建完成"

# ---- 4. 环境变量 ----
log "4/7 配置 .env…"
cd "$APP_DIR/backend"
if [ ! -f .env ]; then
  SESSION_SECRET=$(openssl rand -hex 24)
  BRIDGE_TOKEN=$(openssl rand -hex 24)
  cat > .env << ENVEOF
NODE_ENV=production
PORT=$PORT
DB_PATH=$APP_DIR/data/assoc.db
SESSION_SECRET=$SESSION_SECRET
SUPER_ADMIN_PASSWORD=assoc-admin-2026
BRIDGE_TOKEN=$BRIDGE_TOKEN
WX_MOCK=1
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-chat
ENVEOF
  log "已生成 .env（超级管理员密码：assoc-admin-2026）"
else
  log ".env 已存在，保留现有配置"
fi
mkdir -p "$APP_DIR/data"

# ---- 5. 数据库迁移 ----
log "5/7 数据库迁移…"
node dist/db/migrate.js

# ---- 6. systemd 服务 ----
log "6/7 配置 systemd 服务…"
cat > /etc/systemd/system/assoc-saas.service << UNITEOF
[Unit]
Description=Assoc SaaS Backend
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR/backend
EnvironmentFile=$APP_DIR/backend/.env
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=5
StandardOutput=append:/var/log/assoc-saas.log
StandardError=append:/var/log/assoc-saas.err
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNITEOF
systemctl daemon-reload
systemctl enable assoc-saas >/dev/null 2>&1 || true
systemctl restart assoc-saas
sleep 3
curl -sf http://127.0.0.1:$PORT/health >/dev/null && log "后端健康检查通过" || { log "后端启动失败，见 /var/log/assoc-saas.err"; tail -20 /var/log/assoc-saas.err; exit 1; }

# ---- 7. Nginx 反向代理 ----
log "7/7 配置 Nginx…"
NGINX_FILE=/etc/nginx/conf.d/assoc-saas.conf
cat > "$NGINX_FILE" << NGEOF
# 商协会云 SaaS（与 Atoms 同 IP，用 /assoc/ 前缀区分）
location /assoc/api/ {
    proxy_pass http://127.0.0.1:$PORT/api/;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
}
location /payment-codes/ {
    proxy_pass http://127.0.0.1:$PORT/payment-codes/;
}
location /assoc/ {
    alias $APP_DIR/frontend/admin/dist/;
    try_files \$uri \$uri/ /assoc/index.html;
}
NGEOF

# 把 location 段注入到已有 server 块（Atoms 的站点）
SITE_CONF=/etc/nginx/sites-enabled/default
if [ -f "$SITE_CONF" ]; then
  if ! grep -q "location /assoc/api/" "$SITE_CONF"; then
    python3 - "$SITE_CONF" "$NGINX_FILE" << 'PYEOF'
import sys, re
site, inc = sys.argv[1], sys.argv[2]
block = open(inc).read()
s = open(site).read()
# 找到最后一个 server { ... } 块，在其闭合大括号前插入
idx = s.rfind('}')
s = s[:idx] + block + s[idx:]
open(site,'w').write(s)
print('nginx location injected')
PYEOF
  else
    log "Nginx location 已存在，跳过注入"
  fi
else
  log "未找到 $SITE_CONF，保留独立 conf.d 文件"
fi

nginx -t && systemctl reload nginx && log "Nginx 已重载"

log ""
log "部署完成 ✅"
log "秘书处后台：http://39.108.105.89${BASE_PATH}"
log "平台超管：http://39.108.105.89${BASE_PATH}super/"
log "超级管理员：super / assoc-admin-2026"
log "绍兴市人工智能协会管理员：shaoxing-admin / shaoxing-ai-2026"
