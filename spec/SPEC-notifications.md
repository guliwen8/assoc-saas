# Spec: notifications（消息通知）— V1

状态：proposed（用户授权夜间连续开发，醒后补评审）

## Objective

为各模块提供统一的通知发送底座：通知模板、发送记录、多通道（站内/微信公众号模板消息/群播报占位）。billing 的催缴、activities 的活动提醒等通过本模块真实触达会员。

**验收标准**：
1. 通知模板按租户+场景管理（会费催缴、活动报名提醒、入会审批结果），支持变量占位（{{name}}、{{amount}}）。
2. 发送接口：给定模板+接收人+变量 → 渲染内容 → 落发送记录 → 按通道发送（开发模式模拟成功；生产模式调微信模板消息接口）。
3. billing 催缴改为真实调用 notifications，发送记录可见。
4. 秘书处可查看发送记录（时间/接收人/通道/状态）。
5. staff 只读；跨租户隔离复验。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/004_notifications.sql
- backend/src/routes/notifications.ts（/api/notifications）
- backend/src/lib/notify.ts（供其他模块 import 的发送函数）

## Boundaries

- Always: 发送必须落记录（含失败状态）；模板变量渲染失败按原文发送并标记
- Ask first: 新增通道类型；修改微信模板消息字段映射
- Never: 把 appsecret 写进代码；给非本租户会员发通知

## Out of Scope (Deferred)

- 短信通道（V2）；邮件通道（V2）；定时批量群发（V1.1）

## Open Questions

- 微信模板消息需在服务号后台申请模板 ID——你能否提供服务号管理权限或已有模板 ID？（未提供前用模拟通道开发）
