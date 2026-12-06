# 商协会云 SaaS 平台

生产级多租户商协会运营平台：秘书处用网页后台管理，会员在微信公众号内交费、填资料、收通知，AI 秘书在微信群内答疑与播报。

## 技术栈

- 前端：React 18 + Vite（三个应用：`frontend/admin` 秘书处后台、`frontend/super` 平台超管、`frontend/wx` 会员端 H5）
- 后端：Node.js + Express + TypeScript
- 数据库：SQLite（UUID 主键、标准 SQL，可平滑迁 PostgreSQL）
- 部署：阿里云 ECS + Nginx + HTTPS

## 快速开始

```bash
# 1. 安装依赖（国内镜像更快）
npm install --registry=https://registry.npmmirror.com

# 2. 配置环境变量
cp backend/.env.example backend/.env
# 编辑 backend/.env：至少改 SESSION_SECRET、BRIDGE_TOKEN

# 3. 初始化数据库（幂等，可重复执行）
npm run migrate

# 4. 本地开发
npm run dev                                # 后端 :3000，秘书处后台 :5173
npm run dev --workspace frontend/super    # 超管后台 :5174
npm run dev --workspace frontend/wx       # 会员端 :5175

# 5. 测试与构建
npm test
npm run test:coverage
npm run build
```

默认超管账号：用户名 `super`，密码取 `.env` 的 `SUPER_ADMIN_PASSWORD`（默认 `assoc-admin-2026`，生产必改）。

## 模块清单

| 模块 | 说明 | 秘书处入口 |
|---|---|---|
| platform-core | 多租户隔离、角色权限、微信绑定 | 超管后台建协会 → 生成管理员 |
| identity | 会员台账、入会申请审批 | 会员管理 |
| billing | 会费收缴（微信支付/模拟支付）、催缴 | 会费收缴 |
| notifications | 通知模板、发送记录、催缴通道 | 会费收缴 → 一键催缴 |
| activities | 活动发布、报名、签到 | 活动管理 |
| portal | 协会简介、动态、公告 | 协会门户 |
| org-structure | 理事会/分会、会员挂接 | 组织架构 |
| marketplace | 企业名录、商机对接 | 供需对接 |
| dashboard | 收缴率、会员增长、趋势 | 数据看板 |
| ai-secretary | 群答疑、播报、指令查询 | AI 秘书 |

## 角色权限矩阵

定义在 `backend/src/middleware/rbac.ts` 的 `PERMISSIONS` 常量表：

- `superadmin`：全部模块读写（平台运营）
- `admin`（秘书处管理员）：全部业务模块读写
- `staff`（工作人员）：会员/活动/门户/通知/组织/供需可读写，会费金额与看板不可见

## AI 秘书接入（对接你自研的个人微信机器人）

平台提供 HTTP 桥接，机器人对接两步：

```bash
# 1) 机器人收到群消息 → 推给平台 → 拿到 reply（reply 非空则发回群）
curl -X POST http://<host>/api/bridge/message \
  -H "x-bridge-token: $BRIDGE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"groupId":"群ID","groupName":"协会一群","speaker":"张三","text":"查一下欠费名单"}'

# 2) 平台主动播报到群（催缴、活动提醒）
curl -X POST http://<host>/api/bridge/broadcast \
  -H "x-bridge-token: $BRIDGE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"groupId":"群ID","content":"请尚未缴纳会费的会员尽快联系秘书处"}'
```

群需先在秘书处后台「AI 秘书」页绑定（群 ID 与租户映射）。LLM 未配置 `LLM_API_KEY` 时为演示模式。

## 部署到阿里云（与 Atoms 共机 39.108.105.89）

```bash
# 1. 代码放到服务器
git clone https://github.com/guliwen8/assoc-saas.git /var/www/assoc-saas
cd /var/www/assoc-saas

# 2. 配置环境变量
cp backend/.env.example backend/.env && vi backend/.env   # 必改 SESSION_SECRET、BRIDGE_TOKEN、SUPER_ADMIN_PASSWORD

# 3. 装 systemd 服务并启动
sudo cp deploy/assoc-saas.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now assoc-saas

# 4. Nginx 按子域名分流（不改 Atoms 现有配置）
sudo cp deploy/nginx.conf.example /etc/nginx/conf.d/assoc-saas.conf
sudo vi /etc/nginx/conf.d/assoc-saas.conf     # 改 server_name 为你的域名
sudo nginx -t && sudo systemctl reload nginx

# 5. 后续发布：拉代码后跑一键脚本
./deploy/deploy.sh
```

端口规划：后端 `127.0.0.1:3000`，秘书处后台 `assoc.你的域名`，超管后台 `assoc-admin.你的域名`。
会员端 H5 挂在 `assoc.你的域名/wx/` 或独立子域，公众号菜单链接携带 `?tenantId=<协会ID>`。

## 文档

- `spec/capability-map.md`：能力地图与构建顺序
- `spec/SPEC-*.md`：各模块规格（目标、验收标准、边界、暂缓项）
- `tasks/plan.md`、`tasks/todo.md`：实施计划与任务清单

