# Spec: identity（会员台账）— V1

状态：proposed（用户授权夜间连续开发，评审在醒后补做；与 capability-map.md 的 identity 条目一致）

## Objective

为每个协会租户提供会员台账：会员档案、入会申请与审批、会员等级、续费状态；并让 platform-core 的微信绑定通道（wx_bindings）关联到会员档案，实现"会员在公众号里交费/填资料"的身份底座。

**验收标准**：
1. 秘书处可增删改查会员档案（姓名/手机号/企业/职务/等级/状态），仅限本租户。
2. 会员在微信端 H5 提交入会申请 → 秘书处后台审批通过 → 生成会员档案并自动关联其 wx_bindings。
3. 会员等级至少 3 档（普通/理事/副会长），秘书处可调整。
4. staff 角色只读会员、不可写（复用 platform-core 权限矩阵）。
5. 跨租户隔离测试复验通过（新接口全部纳入）。

## Tech Stack / Commands / Structure

沿用 platform-core 规格（Express + SQLite + React）。新增：
- backend/src/db/migrations/002_members.sql
- backend/src/routes/members.ts（挂载 /api/members，替换占位）
- frontend/admin/src/pages/Members.tsx
- frontend/wx/src/pages/Apply.tsx（入会申请）

## Boundaries

- Always: 新接口走 tenant 中间件 + rbac；手机号唯一性在租户内校验
- Ask first: members 表结构变更（影响 billing/ai-secretary）
- Never: 删除会员做物理删除（一律置 status='removed' 软删除）

## Out of Scope (Deferred)

- 会员积分/贡献值（V2）；批量导入 Excel（V1.1）；会员卡样式自定义（V2）

## Open Questions

- 入会申请需要上传营业执照图片吗？（默认 V1 不做附件，文本字段足够）
