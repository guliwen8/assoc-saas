# Spec: platform-core — V1

状态：approved（2026 人工评审通过，Open Questions 已全部解决）

## Objective

为商协会云 SaaS 提供多租户地基：协会（租户）的创建与管理、用户账号与角色权限、租户数据隔离、平台方超管后台。它是所有其他模块的依赖，本身不包含任何业务功能（会员、账单等属于下游模块）。

**用户故事**：

- 平台方（超管）：登录超管后台，创建一个协会租户，设置其订阅有效期（年费），生成秘书处管理员账号，协会即可开始使用。
- 秘书处管理员：用自己的账号登录所属协会的管理后台，只能看到和管理本协会的数据。
- 秘书处多角色：会长/秘书长/普通工作人员权限不同（如普通工作人员不能看会费金额）。
- 会员（微信端）：通过公众号进入 H5 时，系统通过 OpenID 识别其所属协会与会员身份（本模块只做"识别与绑定通道"，会员档案在 identity 模块）。

**验收标准**：

1. 超管可创建/停用/续期协会租户；租户到期后该协会所有端登录被拦截并提示续费。
2. 任意 API 请求在中间件层强制携带租户上下文，跨租户读写返回 403；用两个租户的账号实测无法读到对方任何数据。
3. 秘书处支持至少 3 种角色（超管、管理员、工作人员），权限按模块+操作（读/写）配置。
4. 会员微信端打开任意 H5 页面，未绑定时静默获取 OpenID 并进入绑定流程。
5. 全部验收标准有自动化测试覆盖。

## Tech Stack

- 前端：React 18 + Vite + React Router，管理后台 UI（沿用 Atoms 的陶土橙暖色编辑风）
- 后端：Node.js + Express，TypeScript
- 数据库：SQLite（better-sqlite3），schema 按可迁移 PostgreSQL 设计（主键用 UUID，避免依赖 SQLite 自增特性；不用 SQLite 特有函数）
- 认证：管理端 session cookie（express-session）；微信端 OpenID 获取走公众号网页授权（oauth2），绑定关系存库
- 部署：阿里云 ECS + Nginx 反代 + HTTPS

## Commands

```
安装依赖:     npm install
本地开发:     npm run dev          # 前后端并行，前端 Vite :5173，后端 :3000
构建:         npm run build
测试:         npm test             # vitest，单测+集成
测试覆盖率:   npm run test:coverage
Lint:         npm run lint -- --fix
数据库迁移:   npm run migrate      # 自研轻量迁移脚本（migrations/ 目录）
```

## Project Structure

```
backend/
  src/
    server.ts            # 入口
    middleware/
      tenant.ts          # 租户上下文中间件（每个 API 必经）
      auth.ts            # session 认证
      rbac.ts            # 角色权限检查
    routes/
      admin/             # 超管后台 API（租户管理）
      auth/              # 登录、微信 oauth 回调
    db/
      migrations/        # 递增迁移脚本
      schema.ts
    lib/
  tests/                 # 集成测试（supertest）
frontend/
  admin/                 # 秘书处管理后台（React）
  super/                 # 平台超管后台（React）
  wx/                    # 会员微信端 H5 壳（绑定流程在 core，业务页面归下游模块）
shared/                  # 前后端共享类型（API 契约）
```

## Code Style

```typescript
// 命名：文件 kebab-case，类型 PascalCase，变量/函数 camelCase
// 每个 API route 处理函数第一行显式取租户上下文，禁止静默依赖隐式状态

import type { Request, Response } from 'express';

interface TenantContext { tenantId: string; role: Role; userId: string; }

export async function listTenants(req: Request, res: Response): Promise<void> {
  const ctx = req.tenantContext;               // 中间件保证存在
  if (ctx.role !== 'superadmin') { res.status(403).json({ error: 'FORBIDDEN' }); return; }
  // ...
}
```

- 错误统一返回 `{ error: CODE }`，CODE 全大写蛇形，前端集中映射文案
- 禁止 `any`；API 响应类型定义在 shared/，前后端共用
- 数据库操作封装成 repository 函数，route 内不写裸 SQL

## Testing Strategy

- 框架：vitest + supertest，测试文件放 `backend/tests/`，与被测模块同名
- 覆盖率：本模块行覆盖 ≥ 80%（租户隔离中间件与 RBAC 必须 100%）
- 关键测试级别：
  - 集成测试：跨租户隔离（用 A/B 两个租户互测读写，逐个 API 路径验证）
  - 集成测试：角色权限矩阵（3 角色 × 读/写 × 模块）
  - 单元测试：订阅到期判断逻辑
- 微信网页授权用 mock 服务测试回调流程，真实回调上线时手工验证

## Boundaries

- **Always**: 新 API route 必须挂 tenant 中间件；迁移脚本递增且不可修改已合入的迁移；测试通过才提交
- **Ask first**: 数据库 schema 变更；新增依赖；session 存储方案变更；目录结构大调
- **Never**: 提交密钥/证书（.env 入 .gitignore）；跳过 tenant 中间件做"临时"接口；在 route 里写裸 SQL；删除失败的测试

## Success Criteria

- 超管后台可完成"创建协会 → 生成管理员 → 设置年费有效期"完整流程
- 用两个协会账号实测：跨租户所有 API 均返回 403（自动化测试证明）
- 微信端打开 H5 能完成 OpenID 获取与绑定，绑定关系落库
- `npm test` 全绿，覆盖率达标；`npm run build` 无错误
- 部署到阿里云测试机后全流程可跑通

## Out of Scope (Deferred)

- 会员档案/入会申请 → identity 模块（本模块只做识别与绑定通道）
- 小程序端（再议）
- SSO/三方登录、验证码登录（V2，先账号密码）
- PostgreSQL 实际迁移（V1 只保证 schema 可迁移）

## Open Questions

（已全部解决，结论如下）

1. 秘书处角色固定 3 种（超管/管理员/工作人员）；自定义角色放 V2。
2. 已有认证服务号，网页授权直接可用，无外部注册等待。
3. 部署复用现有阿里云 39.108.105.89，与 Atoms 共机，用 Nginx 按域名/路径分流。
