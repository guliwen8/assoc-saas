# Spec: dashboard（数据看板）— V1

状态：proposed（用户授权夜间连续开发，醒后补评审）

## Objective

为秘书处提供协会运营总览：会费收缴、会员规模与增长、催缴效果等核心指标聚合，一屏看清协会运转状况。数据全部来自 identity/billing/notifications 已落库数据，不做独立数据录入。

**验收标准**：
1. 总览 API 一次返回：会员总数/本月新增、会费收缴率（应收/实收/收缴率%）、待缴账单数、本月发送通知数。
2. 趋势 API：近 6 个月会员增长与缴费金额按月聚合。
3. staff 不可见（矩阵 dashboard: staff=none）。
4. 跨租户隔离复验。
5. 看板界面以统计卡+简单趋势呈现（陶土橙风格）。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/routes/dashboard.ts（/api/dashboard）
- frontend/admin/src/pages/Dashboard.tsx

## Boundaries

- Always: 聚合 SQL 只读；金额以分计算、界面转元
- Ask first: 新增聚合维度（涉及大表扫描时）
- Never: 在看板暴露其他租户数据；staff 访问

## Out of Scope (Deferred)

- 自定义看板拖拽配置（V2）；导出报表（V1.1）；AI 智能解读（归 ai-secretary 模块）

## Open Questions

- 无
