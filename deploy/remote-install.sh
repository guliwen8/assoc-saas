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
  git_pull_repo pull --ff-only < /dev/null || { git_pull_repo fetch origin < /dev/null && git_pull_repo reset --hard origin/main; }
else
  git_pull_repo clone "$REPO" . < /dev/null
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
cat > /etc/nginx/conf.d/assoc-saas-locations.conf << 'LOCEOF'
# 商协会云 SaaS（与 Atoms 同 IP，用 /assoc/ 前缀区分）
location /assoc/api/ {
    proxy_pass http://127.0.0.1:PORT/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location /payment-codes/ {
    proxy_pass http://127.0.0.1:PORT/payment-codes/;
}
location /assoc/super/ {
    alias APPDIR/frontend/super/dist/;
    try_files $uri $uri/ /assoc/super/index.html;
}
location /assoc/ {
    alias APPDIR/frontend/admin/dist/;
    try_files $uri $uri/ /assoc/index.html;
}
LOCEOF
sed -i "s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /etc/nginx/conf.d/assoc-saas-locations.conf

# 复用已有 server 块：找到含 server_name 且 listen 80 的配置，把 location 段插进去
python3 - << 'PYEOF'
import glob, os, re
locs = open('/etc/nginx/conf.d/assoc-saas-locations.conf').read()
cands = []
for pat in ('/etc/nginx/sites-enabled/*', '/etc/nginx/conf.d/*.conf'):
    for f in glob.glob(pat):
        if f.endswith('assoc-saas-locations.conf'):
            continue
        try:
            s = open(f).read()
        except Exception:
            continue
        if 'server_name' in s and 'listen' in s and '/assoc/api/' not in s:
            cands.append((os.path.getmtime(f), f, s))
if not cands:
    print('NO_EXISTING_SERVER_BLOCK')
    raise SystemExit(0)
cands.sort()
_, f, s = cands[-1]
# 定位最后一个 server 块的闭合大括号
idx = s.rfind('}')
s = s[:idx] + locs + s[idx:]
open(f, 'w').write(s)
print('INJECTED_INTO', f)
PYEOF

# 没有可复用块时，自建 server 块
if ! grep -rq "/assoc/api/" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null; then
  log "新建独立 server 块"
  cat > /etc/nginx/conf.d/assoc-saas.conf << 'SRVEOF'
server {
    listen 80;
    server_name 39.108.105.89;
    location /assoc/api/ {
        proxy_pass http://127.0.0.1:PORT/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location /payment-codes/ {
        proxy_pass http://127.0.0.1:PORT/payment-codes/;
    }
    location /assoc/super/ {
        alias APPDIR/frontend/super/dist/;
        try_files $uri $uri/ /assoc/super/index.html;
    }
    location /assoc/ {
        alias APPDIR/frontend/admin/dist/;
        try_files $uri $uri/ /assoc/index.html;
    }
}
SRVEOF
  sed -i "s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /etc/nginx/conf.d/assoc-saas.conf
fi

nginx -t && systemctl reload nginx && log "Nginx 已重载"

log ""
log "部署完成 ✅"
log "秘书处后台：http://39.108.105.89${BASE_PATH}"
log "平台超管：http://39.108.105.89${BASE_PATH}super/"
log "超级管理员：super / assoc-admin-2026"
log "绍兴市人工智能协会管理员：shaoxing-admin / shaoxing-ai-2026"
