# Spec: portal（协会门户）— V1

状态：proposed（夜间连续开发，醒后补评审）

## Objective

为每个协会租户提供公众号内的展示门户：协会简介、动态（新闻列表）、公告。秘书处维护内容，会员/公众在微信端 H5 浏览。这是"完整度"演示的关键门面模块。

**验收标准**：
1. 门户内容按租户管理：协会简介（富文本占位，本期纯文本）、动态文章（标题/正文/发布时间）、公告（标题/正文/置顶）。
2. 秘书处可增删改；staff 只读（矩阵 portal: staff=r）。
3. 会员端 H5 无需登录即可浏览本协会门户（按租户域名/参数识别协会）。
4. 公告置顶排序；动态按时间倒序。
5. 跨租户隔离复验。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/006_portal.sql
- backend/src/routes/portal.ts（/api/portal）
- frontend/admin/src/pages/Portal.tsx（内容管理）
- frontend/wx/src/pages/Portal.tsx（浏览页）

## Boundaries

- Always: 公开浏览接口只读且按租户隔离；内容转义防 XSS（前端渲染时文本插入）
- Ask first: 富文本编辑器引入；图片上传存储
- Never: 公开接口暴露草稿；跨租户读取内容

## Out of Scope (Deferred)

- 富文本/图片（V1.1）；SEO 与自定义域名（V2）；访问统计（V2）

## Open Questions

- 无
