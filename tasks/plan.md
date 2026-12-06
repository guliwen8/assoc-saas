# Implementation Plan: platform-core（多租户地基）

Source spec: spec/SPEC-platform-core.md（已批准，2026）

## Overview

搭建商协会云 SaaS 的多租户地基：项目骨架、租户/账号/角色的数据模型、租户隔离与 RBAC 中间件、超管后台 API 与界面、秘书处登录、微信 OpenID 绑定通道。完成本模块后，后续 9 个业务模块都挂在这套地基上开发。

## Architecture Decisions

- **TypeScript 全栈 + Express**：前后端共享类型（shared/），API 契约类型化，减少联调成本。
- **租户隔离在中间件层强制**：每个 API 必经 tenant 中间件，从 session 解析租户上下文，禁止 route 层自行取租户 ID——把隔离做成架构约束而非纪律约束。
- **UUID 主键 + 标准 SQL**：SQLite 起步但 schema 不用 SQLite 特有特性，保证可迁移 PostgreSQL。
- **垂直切片**：按"创建协会→登录→隔离→微信绑定"每个完整用户路径切片，不做"先写完所有表再写所有接口"的水平切片。
- **迁移自研轻量脚本**：migrations/ 递增编号，记录到 schema_migrations 表，不引重依赖。

## Task List

### Phase 1: 骨架与数据模型

- [ ] Task 1: 项目骨架与开发环境
  - Description: 建 monorepo（backend/frontend/shared）、TS 配置、ESLint、vitest、npm scripts、.gitignore（.env 排除）、git 初始化。
  - Acceptance:
    - [ ] `npm run dev` 前后端并行启动，后端 /health 返回 ok
    - [ ] `npm test`、`npm run lint`、`npm run build` 均可运行
  - Verification: 手动跑 dev/build/test/lint 各一次
  - Dependencies: None
  - Files: package.json, tsconfig.json, backend/src/server.ts, frontend/admin/（Vite 脚手架）, shared/index.ts
  - Estimated scope: Medium

- [ ] Task 2: 数据库迁移机制与核心表
  - Description: 自研迁移脚本；建 tenants（含订阅到期字段）、users（含角色、租户外键）、wx_bindings（openid↔租户+会员占位）三张表及种子超管。
  - Acceptance:
    - [ ] `npm run migrate` 空库一键建表，重复执行幂等
    - [ ] schema_migrations 表记录已应用脚本；UUID 主键、无 SQLite 特有语法
  - Verification: 单测覆盖迁移幂等性
  - Dependencies: Task 1
  - Files: backend/src/db/migrations/001_init.sql, backend/src/db/migrate.ts, backend/src/db/schema.ts
  - Estimated scope: Medium

### Checkpoint: Foundation
- [ ] dev/build/test/lint 全绿，迁移幂等测试通过

### Phase 2: 认证与租户隔离

- [ ] Task 3: 超管/秘书处登录与 session 认证
  - Description: express-session + 密码哈希（argon2），登录/登出/当前用户 API；租户到期拦截（过期租户登录返回 TENANT_EXPIRED）。前端两个登录页（超管、秘书处）。
  - Acceptance:
    - [ ] 登录成功种 cookie，登出清除；错误密码 401
    - [ ] 到期租户登录被拦截并提示续费
    - [ ] supertest 集成测试覆盖以上三条
  - Verification: npm test -- auth
  - Dependencies: Task 2
  - Files: backend/src/routes/auth/, backend/src/middleware/auth.ts, frontend/admin/src/pages/Login.tsx, frontend/super/src/pages/Login.tsx
  - Estimated scope: Medium

- [ ] Task 4: 租户隔离与 RBAC 中间件
  - Description: tenant 中间件从 session 构造租户上下文注入 req；rbac 中间件按 3 角色 × 读/写 × 模块做权限矩阵（默认矩阵：工作人员不可读会费类数据，具体由 rbac.ts 常量表定义）。
  - Acceptance:
    - [ ] 无租户上下文的请求一律 403（除白名单 auth/health）
    - [ ] 权限矩阵有常量表，集中可改
  - Verification: npm test -- tenant rbac
  - Dependencies: Task 3
  - Files: backend/src/middleware/tenant.ts, backend/src/middleware/rbac.ts
  - Estimated scope: Small

- [ ] Task 5: 跨租户隔离与角色矩阵集成测试（安全关卡）
  - Description: 种子 A/B 两协会数据，逐 API 验证跨租户 403；3 角色 × 读/写矩阵全组合测试。隔离与 RBAC 中间件行覆盖 100%。
  - Acceptance:
    - [ ] A 租户 session 访问 B 租户任意数据 403（自动化，非抽查）
    - [ ] 角色矩阵测试全绿；覆盖率报告达 100%（这两个文件）
  - Verification: npm run test:coverage
  - Dependencies: Task 4
  - Files: backend/tests/tenant-isolation.test.ts, backend/tests/rbac-matrix.test.ts
  - Estimated scope: Medium

### Checkpoint: 安全关卡
- [ ] 跨租户测试与角色矩阵全绿，覆盖率达标——此关不过不往下走

### Phase 3: 租户管理 UI 与微信绑定通道

- [ ] Task 6: 超管后台 API + 界面（协会租户 CRUD）
  - Description: 租户列表/创建/停用/续期 API（仅 superadmin）+ 超管后台界面：协会列表、新建（生成秘书处管理员初始密码）、续期设年费到期日。
  - Acceptance:
    - [ ] 完整流程可演示：创建协会→生成管理员→秘书处用初始密码登录
    - [ ] 停用租户后其用户登录被拒
  - Verification: npm test -- tenants + 手动演示流程
  - Dependencies: Task 5
  - Files: backend/src/routes/admin/tenants.ts, frontend/super/src/pages/TenantList.tsx, frontend/super/src/pages/TenantForm.tsx
  - Estimated scope: Medium

- [ ] Task 7: 秘书处后台壳（布局与角色菜单）
  - Description: 管理后台整体布局（侧边栏按角色显示菜单占位：会员/会费/活动等菜单先灰置）、账号信息、修改密码。
  - Acceptance:
    - [ ] 3 种角色登录看到不同菜单；灰置菜单点击提示"模块建设中"
    - [ ] 修改密码可用并强制重新登录
  - Verification: 手动 3 角色各登录一次
  - Dependencies: Task 6
  - Files: frontend/admin/src/layouts/AdminLayout.tsx, frontend/admin/src/pages/Profile.tsx
  - Estimated scope: Medium

- [ ] Task 8: 微信网页授权 OpenID 绑定通道
  - Description: /wx/oauth 回调路由（snsapi_base 拿 openid）、未绑定会员进入绑定引导页（输手机号+姓名匹配预留档案槽位，本期仅记录绑定关系）、mock 微信服务写集成测试。
  - Acceptance:
    - [ ] mock 流程：带 openid 首次访问→引导绑定→落库→二次访问直接识别
    - [ ] 真实服务号回调留好配置项（appid/secret 走 .env）
  - Verification: npm test -- wx-oauth
  - Dependencies: Task 6
  - Files: backend/src/routes/auth/wx.ts, frontend/wx/src/pages/Bind.tsx, backend/tests/wx-oauth.test.ts
  - Estimated scope: Medium

### Checkpoint: Complete
- [ ] 全部验收标准通过（spec Success Criteria 逐条核对）
- [ ] 部署到 39.108.105.89 测试路径跑通全流程（Nginx 分流）
- [ ] 人工评审后进入下一模块（identity）

## Risks and Mitigations

| 风险 | 影响 | 缓解 |
|------|------|------|
| 与 Atoms 共机部署互相干扰 | 高 | Nginx 按子域名分流，独立进程与端口，先测试路径后切生产 |
| 微信回调需外网可达+HTTPS | 中 | 用现有域名子域提前配好 SSL；开发期用 mock 服务不阻塞 |
| SQLite 并发写锁 | 中 | 单进程 Node + WAL 模式；流量升高前按计划迁 PostgreSQL |
| 角色矩阵定义遗漏场景 | 中 | 权限集中为常量表 + 全组合测试，改矩阵即改表 |

## Open Questions

- 无（spec 阶段已全部解决）
