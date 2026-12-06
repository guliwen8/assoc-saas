# Task List: platform-core（已完成 ✅）

详细计划见 tasks/plan.md。执行记录：

## Phase 1: 骨架与数据模型
- [x] Task 1: 项目骨架与开发环境（monorepo + dev/test/lint/build 可用）
- [x] Task 2: 迁移机制与核心表（tenants/users/wx_bindings，幂等可重跑）

## Phase 2: 认证与租户隔离
- [x] Task 3: 登录与 session 认证（含到期租户拦截）
- [x] Task 4: 租户隔离与 RBAC 中间件（权限矩阵常量表）
- [x] Task 5: 跨租户隔离 + 角色矩阵集成测试（安全关卡通过，tenant/rbac 行覆盖 100%）

## Phase 3: 租户管理 UI 与微信绑定
- [x] Task 6: 超管后台租户 CRUD（创建协会→生成管理员→登录）
- [x] Task 7: 秘书处后台壳（3 角色菜单 + 改密码）
- [x] Task 8: 微信 OpenID 绑定通道（mock 模式 + 真实 oauth 双模式）

## Checkpoint: Complete ✅
- [x] 37 个自动化测试全绿（含隔离/矩阵安全关卡）
- [ ] 部署 39.108.105.89（待用户配合域名/HTTPS 环节）
- [ ] 人工评审（用户醒来后确认）

# Task List: identity（会员台账）— 已完成 ✅

- [x] Task 9: identity 规格与数据模型（members 表、入会申请、会员等级、状态流转）
- [x] Task 10: 会员 CRUD API + 秘书处后台会员管理界面
- [x] Task 11: 入会申请流程（微信端提交 + 秘书处审批闭环）
- [x] Task 12: 微信绑定关联会员档案（审批通过自动关联 member_id）
- [x] Task 13: identity 集成测试（隔离+矩阵复验，44 tests 全绿）

# Task List: billing（会费收缴）— 后端+秘书处界面已完成 ✅

- [x] Task 14: billing 规格与数据模型（费项/账单/催缴记录表，金额以分存整数）
- [x] Task 15: 账单生成与列表 API（admin 读写、staff 403）
- [x] Task 16: 支付接口（mock 模式闭环已测；生产模式微信支付 JSAPI 留 TODO，待商户号）
- [x] Task 17: 催缴记录生成（通道占位，接 notifications 后真实发送）
- [x] Task 18: 秘书处会费管理界面（统计卡/费项/批量账单/催缴）；会员端缴费页待 wx 前端任务
- [x] Task 19: billing 集成测试（staff 不可见、他人不能代付，50 tests 全绿）
- [ ] 待办: 微信支付商户号申请（外部流程，需用户操作）；会员端 wx 前端缴费页

# Task List: notifications（消息通知）— 下一个模块

- [ ] Task 20: notifications 规格与数据模型（通知模板/发送记录）
- [ ] Task 21: 站内通知 + 微信模板消息（生产模式）/模拟通道（开发模式）
- [ ] Task 22: 与 billing 催缴打通（真实发送通道）
- [ ] Task 23: notifications 集成测试
