#!/usr/bin/env bash
# 商协会云 SaaS — 服务器一键安装（幂等，可重复执行）· PostgreSQL 原生版
set -eo pipefail

APP_DIR=/var/www/assoc-saas
PORT=3000
DOMAIN="${DOMAIN:-assoc.avandaai.com}"
DEPLOY_MODE="${DEPLOY_MODE:-domain}"   # domain | path
if [ "$DEPLOY_MODE" = "path" ]; then
  BASE_PATH="${BASE_PATH:-/assoc/}"; API_BASE="${API_BASE:-/assoc/api}"
else
  BASE_PATH="${BASE_PATH:-/}"; API_BASE="${API_BASE:-/api}"
fi
REPO=https://github.com/guliwen8/assoc-saas.git
GH_TOKEN="${GH_TOKEN:-}"

# PostgreSQL 连接参数（原生安装，仅监听本机）
PG_USER="${PG_USER:-assoc}"; PG_PASS="${PG_PASS:-assoc123}"; PG_DB="${PG_DB:-assoc_saas}"
DATABASE_URL="postgres://${PG_USER}:${PG_PASS}@localhost:5432/${PG_DB}"
export DATABASE_URL
export GIT_TERMINAL_PROMPT=0

REPO_AUTH="https://github.com/guliwen8/assoc-saas.git"
[ -n "$GH_TOKEN" ] && REPO_AUTH="https://x-access-token:${GH_TOKEN}@github.com/guliwen8/assoc-saas.git"
git_pull_repo() { git "$@"; }
log() { echo "[install] $*"; }

log "1/7 检查依赖…"
fix_apt_sources() {
  for f in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
    [ -f "$f" ] || continue
    sed -i 's|mirrors\.cloud\.aliyuncs\.com|mirrors.aliyun.com|g' "$f" 2>/dev/null || true
  done
}
node_major() { local b="$1"; [ -n "$b" ] && [ -x "$b" ] || { echo 0; return 0; }; local v; v=$("$b" -v 2>/dev/null|sed 's/^v//'|cut -d. -f1)||v=""; echo "${v:-0}"; }
find_node() {
  local c
  for c in /usr/local/bin/node /usr/bin/node /opt/node/bin/node "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
    [ -x "$c" ] && { echo "$c"; return 0; }
  done
  command -v node >/dev/null 2>&1 && { command -v node; return 0; }; return 1
}
NODE_BIN=$(find_node 2>/dev/null || true)
[ -n "$NODE_BIN" ] && { export PATH="$(dirname "$NODE_BIN"):$PATH"; log "发现已有 Node: $NODE_BIN (v$(node_major "$NODE_BIN"))"; }
if ! command -v git >/dev/null 2>&1; then
  log "安装 git…"; fix_apt_sources; apt-get update -qq >/dev/null 2>&1 || true
  apt-get install -y -qq git >/dev/null 2>&1 || log "警告: git 安装失败"
else log "git 已就绪"; fi
if [ "$(node_major "$NODE_BIN")" -lt 18 ]; then
  log "安装 Node.js 20…"; fix_apt_sources; apt-get update -qq >/dev/null 2>&1 || true
  if apt-get install -y -qq ca-certificates curl xz-utils >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null 2>&1 || log "警告: NodeSource 失败"
    apt-get install -y -qq nodejs >/dev/null 2>&1 || log "警告: apt 装 nodejs 失败"
  fi
  NODE_BIN=$(find_node 2>/dev/null || true); [ -n "$NODE_BIN" ] && export PATH="$(dirname "$NODE_BIN"):$PATH"
fi
if [ "$(node_major "$NODE_BIN")" -lt 18 ]; then
  log "改用二进制包安装 Node.js 20…"; cd /tmp || exit 1; NODE_TAR=""
  for u in "https://cdn.npmmirror.com/binaries/node/v20.18.1/node-v20.18.1-linux-x64.tar.xz" "https://nodejs.org/dist/v20.18.1/node-v20.18.1-linux-x64.tar.xz"; do
    curl -fsSL --retry 3 --connect-timeout 20 -o node.tar.xz "$u" && { NODE_TAR=ok; break; }
  done
  if [ -n "$NODE_TAR" ] && tar -xf node.tar.xz 2>/dev/null; then
    rm -rf /usr/local/node20; mv node-v20.18.1-linux-x64 /usr/local/node20
    ln -sf /usr/local/node20/bin/node /usr/local/bin/node
    ln -sf /usr/local/node20/bin/npm /usr/local/bin/npm
    ln -sf /usr/local/node20/bin/npx /usr/local/bin/npx
    export PATH="/usr/local/node20/bin:$PATH"; NODE_BIN=/usr/local/bin/node; log "二进制包安装完成"
  fi
fi
[ "$(node_major "$NODE_BIN")" -lt 18 ] && { log "ERROR: 未能安装 Node 18+"; exit 1; }
log "node $(node -v 2>/dev/null||echo unknown) / npm $(npm -v 2>/dev/null||echo unknown)"

log "1b/7 检查 / 安装 PostgreSQL…"
if ! command -v psql >/dev/null 2>&1; then
  log "安装 PostgreSQL…"; fix_apt_sources; apt-get update -qq >/dev/null 2>&1 || true
  apt-get install -y -qq postgresql postgresql-contrib >/dev/null 2>&1 \
    || { log "ERROR: PostgreSQL 安装失败，请手动 apt-get install postgresql 后重跑"; exit 1; }
else log "PostgreSQL 已就绪：$(psql --version 2>/dev/null||echo unknown)"; fi
systemctl enable postgresql >/dev/null 2>&1 || true
systemctl start postgresql >/dev/null 2>&1 || service postgresql start >/dev/null 2>&1 || true
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${PG_USER}'" | grep -q 1; then
  sudo -u postgres psql -c "ALTER ROLE ${PG_USER} WITH LOGIN PASSWORD '${PG_PASS}'" >/dev/null 2>&1 || true
  log "角色 ${PG_USER} 已存在（已校正密码）"
else
  sudo -u postgres psql -c "CREATE ROLE ${PG_USER} LOGIN PASSWORD '${PG_PASS}'" >/dev/null 2>&1 \
    && log "已创建角色 ${PG_USER}" || log "警告: 创建角色失败"
fi
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${PG_DB}'" | grep -q 1; then
  log "数据库 ${PG_DB} 已存在"
else
  sudo -u postgres createdb -O "${PG_USER}" "${PG_DB}" >/dev/null 2>&1 \
    && log "已创建数据库 ${PG_DB}" || log "警告: 创建数据库失败"
fi
if PGPASSWORD="${PG_PASS}" psql -h 127.0.0.1 -U "${PG_USER}" -d "${PG_DB}" -tAc "SELECT 1" >/dev/null 2>&1; then
  log "PostgreSQL 连接 OK（${PG_USER}@127.0.0.1/${PG_DB}）"
else
  log "ERROR: 业务账号无法 TCP 连接 PG，多半 pg_hba.conf 未放行 127.0.0.1（md5/scram）。请检查后重跑。"; exit 1
fi

log "2/7 拉取代码…"
if [ -n "$GH_TOKEN" ]; then
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $GH_TOKEN" https://api.github.com/repos/guliwen8/assoc-saas || echo 000)
  [ "$CODE" != "200" ] && { log "ERROR: GitHub Token 无效/无权限（$CODE）"; exit 1; }
  log "GitHub Token 校验通过"
fi
mkdir -p "$APP_DIR"; cd "$APP_DIR"
if [ -d .git ]; then
  git_pull_repo remote set-url origin "$REPO_AUTH"
  git_pull_repo pull --ff-only < /dev/null || { git_pull_repo fetch origin < /dev/null && git_pull_repo reset --hard origin/main; }
else
  git_pull_repo clone "$REPO_AUTH" . < /dev/null
fi
git checkout main 2>/dev/null || true
git_pull_repo remote set-url origin "$REPO" 2>/dev/null || true

log "3/7 安装依赖并构建…"
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund --loglevel=error
cd backend && npm run build && cd ..
if [ "$DEPLOY_MODE" = "domain" ]; then export VITE_API_BASE=/api; else export VITE_API_BASE=/assoc/api; fi
if [ "$DEPLOY_MODE" = "domain" ]; then
  VITE_BASE_PATH=/       npm run build --workspace frontend/admin
  VITE_BASE_PATH=/super/ npm run build --workspace frontend/super
  VITE_BASE_PATH=/wx/    npm run build --workspace frontend/wx
else
  VITE_BASE_PATH=/assoc/       npm run build --workspace frontend/admin
  VITE_BASE_PATH=/assoc/super/ npm run build --workspace frontend/super
  VITE_BASE_PATH=/assoc/wx/    npm run build --workspace frontend/wx
fi
log "构建完成"

log "4/7 配置 .env…"
cd "$APP_DIR/backend"
if [ ! -f .env ]; then
  SESSION_SECRET=$(openssl rand -hex 24); BRIDGE_TOKEN=$(openssl rand -hex 24)
  cat > .env << ENVEOF
NODE_ENV=production
PORT=$PORT
DATABASE_URL=$DATABASE_URL
SESSION_SECRET=$SESSION_SECRET
SUPER_ADMIN_PASSWORD=assoc-admin-2026
BRIDGE_TOKEN=$BRIDGE_TOKEN
WX_MOCK=1
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-chat
ENVEOF
  log "已生成 .env（超管密码：assoc-admin-2026）"
else
  log ".env 已存在，保留现有配置"
  grep -q '^DATABASE_URL=' .env || { echo "DATABASE_URL=$DATABASE_URL" >> .env; log "旧 .env 缺 DATABASE_URL，已追加"; }
fi
mkdir -p "$APP_DIR/data"

log "5/7 数据库迁移…"
node dist/db/migrate.js

if [ ! -f "$APP_DIR/.seeded" ]; then
  if [ -f dist/db/seed.js ]; then
    log "灌入种子数据…"
    node dist/db/seed.js && node dist/db/seed-shaoxing.js && touch "$APP_DIR/.seeded" && log "种子完成" || log "警告: 种子执行失败"
  else
    log "警告: 未找到 dist/db/seed.js，跳过种子（请确认种子入口文件名）"
  fi
else log "种子已存在，跳过"; fi

log "6/7 配置 systemd 服务…"
NODE_EXEC="$(command -v node || true)"; [ -z "$NODE_EXEC" ] && [ -n "$NODE_BIN" ] && NODE_EXEC="$NODE_BIN"
[ ! -x "$NODE_EXEC" ] && { log "ERROR: 找不到 node"; exit 1; }
log "systemd 使用 node: $NODE_EXEC"
cat > /etc/systemd/system/assoc-saas.service << UNITEOF
[Unit]
Description=Assoc SaaS Backend
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
WorkingDirectory=$APP_DIR/backend
EnvironmentFile=$APP_DIR/backend/.env
ExecStart=$NODE_EXEC dist/server.js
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

log "7/7 配置 Nginx…"
if [ "$DEPLOY_MODE" = "domain" ]; then
  cat > /etc/nginx/conf.d/assoc-saas.conf << SRVEOF
server {
    listen 80;
    server_name DOMAINNAME;
    location /api/ { proxy_pass http://127.0.0.1:PORT/api/; proxy_set_header Host \$host; proxy_set_header X-Real-IP \$remote_addr; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; }
    location /payment-codes/ { proxy_pass http://127.0.0.1:PORT/payment-codes/; }
    location /super/ { alias APPDIR/frontend/super/dist/; try_files \$uri \$uri/ /super/index.html; }
    location /wx/ { alias APPDIR/frontend/wx/dist/; try_files \$uri \$uri/ /wx/index.html; }
    location / { alias APPDIR/frontend/admin/dist/; try_files \$uri \$uri/ /index.html; }
}
SRVEOF
  sed -i "s|DOMAINNAME|$DOMAIN|g; s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /etc/nginx/conf.d/assoc-saas.conf
  log "已写入 /etc/nginx/conf.d/assoc-saas.conf"
else
  cat > /tmp/assoc-locations.conf << LOCEOF
location /assoc/api/ { proxy_pass http://127.0.0.1:PORT/api/; proxy_set_header Host \$host; proxy_set_header X-Real-IP \$remote_addr; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto \$scheme; }
location /payment-codes/ { proxy_pass http://127.0.0.1:PORT/payment-codes/; }
location /assoc/super/ { alias APPDIR/frontend/super/dist/; try_files \$uri \$uri/ /assoc/super/index.html; }
location /assoc/wx/ { alias APPDIR/frontend/wx/dist/; try_files \$uri \$uri/ /assoc/wx/index.html; }
location /assoc/ { alias APPDIR/frontend/admin/dist/; try_files \$uri \$uri/ /assoc/index.html; }
LOCEOF
  sed -i "s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /tmp/assoc-locations.conf
  python3 << 'PYEOF'
import glob, os
locs = open('/tmp/assoc-locations.conf').read()
cands = []
for pat in ('/etc/nginx/sites-enabled/*', '/etc/nginx/conf.d/*.conf'):
    for f in glob.glob(pat):
        try: s = open(f).read()
        except Exception: continue
        if 'server_name' in s and 'location' in s and '/assoc/api/' not in s:
            cands.append((os.path.getmtime(f), f, s))
if not cands:
    print('NO_TARGET_SITE'); raise SystemExit(0)
cands.sort(); _, f, s = cands[-1]
idx = s.rfind('}'); s = s[:idx] + locs + s[idx:]
open(f, 'w').write(s); print('INJECTED_INTO', f)
PYEOF
  log "路径模式：location 已注入站点配置"
fi
nginx -t && systemctl reload nginx && log "Nginx 已重载"

log ""; log "部署完成 ✅"
if [ "$DEPLOY_MODE" = "domain" ]; then
  log "秘书处后台：http://$DOMAIN/"; log "平台超管：http://$DOMAIN/super/"
else
  log "秘书处后台：http://39.108.105.89${BASE_PATH}"; log "平台超管：http://39.108.105.89${BASE_PATH}super/"
fi
log "超级管理员：super / assoc-admin-2026"
log "绍兴市人工智能协会管理员：shaoxing-admin / shaoxing-ai-2026"
