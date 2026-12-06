# Spec: org-structure（组织架构）— V1

状态：proposed（夜间连续开发，醒后补评审）

## Objective

为协会提供组织架构管理：理事会/秘书处/分支机构（分会）等组织单元的树形结构维护，会员挂接到各单元并赋予职务（会长/副会长/秘书长/理事/会员）。这是供需对接与 AI 秘书理解协会层级的数据基础。

**验收标准**：
1. 组织单元树形管理：创建/改名/删除单元，父单元校验（不允许自为父级、不允许成环）。
2. 会员挂接：会员可挂到单元并设职务；一人可挂多个单元；可移除。
3. 树形读取一次返回整棵树（含各单元会员及职务）。
4. staff 只读（矩阵 org: staff=r）。
5. 跨租户隔离复验。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/007_org.sql
- backend/src/routes/org.ts（/api/org）
- frontend/admin/src/pages/Org.tsx

## Boundaries

- Always: 删除单元前检查子单元与挂接会员，非空先拒绝；树形操作在事务内
- Ask first: 单元类型扩展（如行业委员会子类）；树深限制调整
- Never: 物理删除有挂接会员的单元；跨租户操作单元

## Out of Scope (Deferred)

- 单元独立权限/子管理员（V2）；架构图可视化编辑（V2）；任期届次管理（V2）

## Open Questions

- 无
