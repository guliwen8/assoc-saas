#!/usr/bin/env bash
# 商协会云 SaaS — 服务器一键安装（幂等，可重复执行）
# 用法（在本地执行）：
#   curl -sL https://raw.githubusercontent.com/guliwen8/assoc-saas/main/deploy/remote-install.sh \
#     | ssh -i ~/.ssh/tencent_ai_ed25519 root@39.108.105.89 bash
set -eo pipefail

APP_DIR=/var/www/assoc-saas
PORT=3000
# 域名模式（推荐）：assoc.avandaai.com 独立站点，不与 Atoms 路径混用
# 若需临时用 IP 访问，改为：BASE_PATH=/assoc/ API_BASE=/assoc/api
DOMAIN="${DOMAIN:-assoc.avandaai.com}"
BASE_PATH="${BASE_PATH:-/}"
API_BASE="${API_BASE:-/api}"
DEPLOY_MODE="${DEPLOY_MODE:-domain}"   # domain | path
REPO=https://github.com/guliwen8/assoc-saas.git
# 私有仓库需要 GitHub Token：export GH_TOKEN=xxx（无 Token 时只能拉公开仓库）
GH_TOKEN="${GH_TOKEN:-}"

# 禁止 git 交互式索要账号密码（否则会挂住并报 could not read Username）
export GIT_TERMINAL_PROMPT=0

# 带凭据的仓库地址：私有仓库用 x-access-token:<token>@ 形式
# （http.extraheader 在部分 git 版本上对 clone 无效，会退化成索要账号密码）
REPO_AUTH="https://github.com/guliwen8/assoc-saas.git"
if [ -n "$GH_TOKEN" ]; then
  REPO_AUTH="https://x-access-token:${GH_TOKEN}@github.com/guliwen8/assoc-saas.git"
fi

git_pull_repo() {
  git "$@"
}

log() { echo "[install] $*"; }

# ---- 1. 依赖 ----
log "1/7 检查依赖…"

# apt 源：阿里云内网镜像(100.100.2.148)常不通，替换为公网可达镜像
fix_apt_sources() {
  for f in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
    [ -f "$f" ] || continue
    sed -i 's|mirrors\.cloud\.aliyuncs\.com|mirrors.aliyun.com|g' "$f" 2>/dev/null || true
  done
}

node_major() {
  local bin="$1"
  [ -n "$bin" ] && [ -x "$bin" ] || { echo 0; return 0; }
  local v
  v=$("$bin" -v 2>/dev/null | sed 's/^v//' | cut -d. -f1) || v=""
  echo "${v:-0}"
}

find_node() {
  local c
  for c in /usr/local/bin/node /usr/bin/node /opt/node/bin/node \
           "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node; do
    if [ -x "$c" ]; then echo "$c"; return 0; fi
  done
  if command -v node >/dev/null 2>&1; then command -v node; return 0; fi
  return 1
}

NODE_BIN=""
NODE_BIN=$(find_node 2>/dev/null || true)
if [ -n "$NODE_BIN" ]; then
  export PATH="$(dirname "$NODE_BIN"):$PATH"
  log "发现已有 Node: $NODE_BIN (v$(node_major "$NODE_BIN"))"
fi

if ! command -v git >/dev/null 2>&1; then
  log "安装 git…"
  fix_apt_sources
  apt-get update -qq >/dev/null 2>&1 || true
  apt-get install -y -qq git >/dev/null 2>&1 || log "警告: git 安装失败，请手动确认"
else
  log "git 已就绪"
fi

if [ "$(node_major "$NODE_BIN")" -lt 18 ]; then
  log "安装 Node.js 20…"
  # 方式一：apt（先修源再试）
  fix_apt_sources
  apt-get update -qq >/dev/null 2>&1 || log "警告: apt-get update 失败"
  if apt-get install -y -qq ca-certificates curl xz-utils >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null 2>&1 || log "警告: NodeSource 源配置失败"
    apt-get install -y -qq nodejs >/dev/null 2>&1 || log "警告: apt 安装 nodejs 失败"
  else
    log "警告: apt 基础依赖安装失败"
  fi
  NODE_BIN=$(find_node 2>/dev/null || true)
  [ -n "$NODE_BIN" ] && export PATH="$(dirname "$NODE_BIN"):$PATH"
fi

# 方式二：二进制包兜底（npmmirror 镜像，完全不依赖 apt）
if [ "$(node_major "$NODE_BIN")" -lt 18 ]; then
  log "改用二进制包安装 Node.js 20…"
  cd /tmp || exit 1
  NODE_TAR=""
  for u in \
    "https://cdn.npmmirror.com/binaries/node/v20.18.1/node-v20.18.1-linux-x64.tar.xz" \
    "https://nodejs.org/dist/v20.18.1/node-v20.18.1-linux-x64.tar.xz"; do
    if curl -fsSL --retry 3 --connect-timeout 20 -o node.tar.xz "$u"; then NODE_TAR="ok"; break; fi
  done
  if [ -n "$NODE_TAR" ] && [ -f node.tar.xz ]; then
    if tar -xf node.tar.xz 2>/dev/null; then
      rm -rf /usr/local/node20
      mv node-v20.18.1-linux-x64 /usr/local/node20
      ln -sf /usr/local/node20/bin/node /usr/local/bin/node
      ln -sf /usr/local/node20/bin/npm /usr/local/bin/npm
      ln -sf /usr/local/node20/bin/npx /usr/local/bin/npx
      export PATH="/usr/local/node20/bin:$PATH"
      NODE_BIN=/usr/local/bin/node
      log "二进制包安装完成"
    else
      log "ERROR: 解压 node.tar.xz 失败"
    fi
  else
    log "ERROR: Node 二进制包下载失败（apt 与镜像均不通）"
  fi
fi

if [ "$(node_major "$NODE_BIN")" -lt 18 ]; then
  log "ERROR: 未能安装 Node.js 18+，部署中止。服务器可执行：bash -x 手动排查"
  exit 1
fi
log "node $(node -v 2>/dev/null || echo unknown) / npm $(npm -v 2>/dev/null || echo unknown)"

# ---- 2. 代码 ----
log "2/7 拉取代码…"
if [ -n "$GH_TOKEN" ]; then
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $GH_TOKEN" \
    https://api.github.com/repos/guliwen8/assoc-saas || echo 000)
  if [ "$CODE" != "200" ]; then
    log "ERROR: GitHub Token 无效或无权访问该仓库（API 返回 $CODE）"
    log "请确认 token 有效，且对 guliwen8/assoc-saas 有 Contents 读权限"
    exit 1
  fi
  log "GitHub Token 校验通过"
fi
mkdir -p "$APP_DIR"
cd "$APP_DIR"
if [ -d .git ]; then
  git_pull_repo remote set-url origin "$REPO_AUTH"
  git_pull_repo pull --ff-only < /dev/null || { git_pull_repo fetch origin < /dev/null && git_pull_repo reset --hard origin/main; }
else
  git_pull_repo clone "$REPO_AUTH" . < /dev/null
fi
git checkout main 2>/dev/null || true
# 拉取完成后把 remote 改回无凭据地址，避免 token 落在服务器磁盘
git_pull_repo remote set-url origin "$REPO" 2>/dev/null || true

# ---- 3. 依赖与构建 ----
log "3/7 安装依赖并构建（含前端，需要 devDependencies）…"
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund --loglevel=error
cd backend && npm run build && cd ..
export VITE_API_BASE="$API_BASE"
if [ "$DEPLOY_MODE" = "domain" ]; then
  # 域名模式：秘书处后台在根路径，超管在 /super/，会员端 H5 也在根路径下 /wx/
  VITE_BASE_PATH=/        npm run build --workspace frontend/admin
  VITE_BASE_PATH=/super/ npm run build --workspace frontend/super
  VITE_BASE_PATH=/wx/     npm run build --workspace frontend/wx
else
  VITE_BASE_PATH="$BASE_PATH" npm run build --workspace frontend/admin
  VITE_BASE_PATH="$BASE_PATH" npm run build --workspace frontend/super
  VITE_BASE_PATH="$BASE_PATH" npm run build --workspace frontend/wx
fi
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
NODE_EXEC="$(command -v node || true)"
if [ -z "$NODE_EXEC" ] && [ -n "$NODE_BIN" ]; then NODE_EXEC="$NODE_BIN"; fi
if [ ! -x "$NODE_EXEC" ]; then log "ERROR: 找不到 node 可执行文件，systemd 无法启动"; exit 1; fi
log "systemd 使用 node: $NODE_EXEC"
cat > /etc/systemd/system/assoc-saas.service << UNITEOF
[Unit]
Description=Assoc SaaS Backend
After=network.target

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

# ---- 7. Nginx 反向代理 ----
log "7/7 配置 Nginx…"
if [ "$DEPLOY_MODE" = "domain" ]; then
  # 独立域名站点：assoc.avandaai.com
  cat > /etc/nginx/conf.d/assoc-saas.conf << SRVEOF
# 商协会云 SaaS（独立子域名，与 Atoms 完全隔离）
server {
    listen 80;
    server_name DOMAINNAME;

    location /api/ {
        proxy_pass http://127.0.0.1:PORT/api/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    location /payment-codes/ {
        proxy_pass http://127.0.0.1:PORT/payment-codes/;
    }
    location /super/ {
        alias APPDIR/frontend/super/dist/;
        try_files \$uri \$uri/ /super/index.html;
    }
    location /wx/ {
        alias APPDIR/frontend/wx/dist/;
        try_files \$uri \$uri/ /wx/index.html;
    }
    location / {
        alias APPDIR/frontend/admin/dist/;
        try_files \$uri \$uri/ /index.html;
    }
}
SRVEOF
  sed -i "s|DOMAINNAME|$DOMAIN|g; s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /etc/nginx/conf.d/assoc-saas.conf
  log "已写入 /etc/nginx/conf.d/assoc-saas.conf（server_name $DOMAIN）"
else
  # 路径模式：与 Atoms 同 IP，用 /assoc/ 前缀
  # 注意：不设 default_server，避免与 Atoms 站点冲突导致 nginx 配置校验失败
  cat > /etc/nginx/conf.d/assoc-saas.conf << SRVEOF
server {
    listen 80;
    server_name 39.108.105.89;
    location /assoc/api/ {
        proxy_pass http://127.0.0.1:PORT/api/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
    location /payment-codes/ {
        proxy_pass http://127.0.0.1:PORT/payment-codes/;
    }
    location /assoc/super/ {
        alias APPDIR/frontend/super/dist/;
        try_files \$uri \$uri/ /assoc/super/index.html;
    }
    location /assoc/ {
        alias APPDIR/frontend/admin/dist/;
        try_files \$uri \$uri/ /assoc/index.html;
    }
}
SRVEOF
  sed -i "s|PORT|$PORT|g; s|APPDIR|$APP_DIR|g" /etc/nginx/conf.d/assoc-saas.conf
  log "已写入路径模式配置（/assoc/ 前缀）"

  # 额外：把 location 段注入已有站点（Atoms）配置，使 IP 直连 + /assoc/ 也能访问
  python3 << 'PYEOF'
import glob, os
locs = open('/etc/nginx/conf.d/assoc-saas.conf').read()
# 取出 server 块内的 location 部分
import re
# 按行提取所有 location 块（从 location 起到对应闭合大括号）
lines = locs.split('\n')
body_lines = []
i = 0
while i < len(lines):
    if lines[i].strip().startswith('location '):
        depth = lines[i].count('{') - lines[i].count('}')
        body_lines.append(lines[i])
        i += 1
        while i < len(lines) and depth > 0:
            body_lines.append(lines[i])
            depth += lines[i].count('{') - lines[i].count('}')
            i += 1
        body_lines.append('')
    else:
        i += 1
body = '\n'.join(body_lines)
if not body:
    print('NO_LOC_BLOCK'); raise SystemExit(0)
cands = []
for pat in ('/etc/nginx/sites-enabled/*', '/etc/nginx/conf.d/*.conf'):
    for f in glob.glob(pat):
        if f.endswith('assoc-saas.conf'): continue
        try: s = open(f).read()
        except Exception: continue
        if 'server_name' in s and 'listen' in s and '/assoc/api/' not in s:
            cands.append((os.path.getmtime(f), f, s))
if not cands:
    print('NO_TARGET'); raise SystemExit(0)
cands.sort()
_, f, s = cands[-1]
idx = s.rfind('}')
s = s[:idx] + body + s[idx:]
open(f, 'w').write(s)
print('INJECTED', f)
PYEOF
fi

nginx -t && systemctl reload nginx && log "Nginx 已重载"

log ""
log "部署完成 ✅"
if [ "$DEPLOY_MODE" = "domain" ]; then
  log "秘书处后台：http://$DOMAIN/"
  log "平台超管：http://$DOMAIN/super/"
else
  log "秘书处后台：http://39.108.105.89${BASE_PATH}"
  log "平台超管：http://39.108.105.89${BASE_PATH}super/"
fi
log "超级管理员：super / assoc-admin-2026"
log "绍兴市人工智能协会管理员：shaoxing-admin / shaoxing-ai-2026"
