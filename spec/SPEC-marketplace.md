# Spec: marketplace（供需对接）— V1

状态：proposed（夜间连续开发，醒后补评审）

## Objective

为协会提供会员企业名录与商机发布/浏览：会员展示企业信息（行业/主营/联系方式），发布供需信息（供应/求购/合作），促进会员间资源对接。这是协会价值感最直观的模块。

**验收标准**：
1. 会员企业名录：从会员档案自动生成（姓名/企业/职务/联系方式），秘书处可维护行业标签。
2. 商机发布：会员微信端发布（类型：供应/求购/合作，标题/详情/联系方式）；秘书处审核后展示。
3. 秘书处可发布/下架/删除商机；staff 可读写（矩阵 marketplace: staff=rw）。
4. 浏览：公开接口按租户展示已过审商机与企业名录。
5. 跨租户隔离复验。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/008_marketplace.sql
- backend/src/routes/marketplace.ts（/api/marketplace）
- frontend/admin/src/pages/Marketplace.tsx

## Boundaries

- Always: 商机发布默认待审核（pending），过审（approved）才在公开接口可见；联系方式属会员自主公开字段
- Ask first: 站内私信/对接撮合功能（V2）
- Never: 公开接口暴露待审/已下架商机；跨租户读写

## Out of Scope (Deferred)

- 商机撮合算法与推荐（V2，归 ai-secretary 协同）；图片附件（V1.1）；浏览量统计（V2）

## Open Questions

- 无
