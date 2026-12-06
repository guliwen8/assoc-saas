# Task List: platform-core

详细计划见 tasks/plan.md（任务完整版在那，本文件是执行清单）。

## Phase 1: 骨架与数据模型

- [ ] Task 1: 项目骨架与开发环境（monorepo + dev/test/lint/build 可用）
- [ ] Task 2: 迁移机制与核心表（tenants/users/wx_bindings，幂等可重跑）

## Checkpoint: Foundation
- [ ] dev/build/test/lint 全绿

## Phase 2: 认证与租户隔离

- [ ] Task 3: 登录与 session 认证（含到期租户拦截）
- [ ] Task 4: 租户隔离与 RBAC 中间件（权限矩阵常量表）
- [ ] Task 5: 跨租户隔离 + 角色矩阵集成测试（安全关卡，覆盖率 100%）

## Checkpoint: 安全关卡
- [ ] 隔离与 RBAC 测试全绿才继续

## Phase 3: 租户管理 UI 与微信绑定

- [ ] Task 6: 超管后台租户 CRUD（创建协会→生成管理员→登录）
- [ ] Task 7: 秘书处后台壳（3 角色菜单 + 改密码）
- [ ] Task 8: 微信 OpenID 绑定通道（mock 测试覆盖）

## Checkpoint: Complete
- [ ] spec 验收标准逐条通过 + 部署 39.108.105.89 跑通 + 人工评审
