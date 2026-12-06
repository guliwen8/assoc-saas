# Spec: activities（活动管理）— V1

状态：proposed（夜间连续开发，醒后补评审）

## Objective

为协会提供活动全流程管理：发布活动（标题/时间/地点/名额/说明）、会员微信端报名、秘书处查看报名名单、活动签到、活动照片墙。秘书处和会员双侧完整闭环。

**验收标准**：
1. 秘书处可创建/编辑/取消活动（标题、开始结束时间、地点、名额、说明）。
2. 会员微信端看到本协会活动列表并报名；名额满则报名失败；重复报名返回 409。
3. 会员可取消报名（释放名额）；秘书处可看报名名单。
4. 签到：秘书处对已报名会员标记到场（本期简单签到，不做二维码）。
5. staff 可读写活动（矩阵 activities: staff=rw）。
6. 跨租户隔离复验。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/005_activities.sql
- backend/src/routes/activities.ts（/api/activities）
- frontend/admin/src/pages/Activities.tsx
- frontend/wx/src/pages/Activities.tsx（会员端列表+报名）

## Boundaries

- Always: 报名/取消在事务内检查名额；取消活动级联取消报名（状态标记，不物理删）
- Ask first: 二维码签到、照片上传存储方案（V1 不做真实上传，照片墙字段占位）
- Never: 非本租户会员报名本会活动之外的活动；物理删除活动

## Out of Scope (Deferred)

- 活动收费（与 billing 联动，V1.1）；照片真实上传与墙（V1.1）；签到二维码（V2）；活动提醒自动发送（notifications 联动 V1.1）

## Open Questions

- 无
