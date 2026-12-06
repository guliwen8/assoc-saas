# Spec: billing（会费收缴）— V1

状态：proposed（用户授权夜间连续开发，醒后补评审）

## Objective

为协会租户提供会费收缴闭环：费项定义（年度会费标准）、账单生成（按会员批量）、微信支付真实收款（生产模式）/模拟支付（开发模式）、催缴提醒、收缴统计。这是平台对秘书处价值最核心的一环——"用系统收上会费"。

**验收标准**：
1. 秘书处可定义费项（如"2026 年度会费"，普通/理事/副会长分档金额）。
2. 一键按会员等级批量生成本年度账单，账单状态：待缴/已缴/已作废。
3. 会员微信端看到自己账单并发起支付；开发模式模拟支付成功落账；生产模式走微信支付 JSAPI 下单+回调，回调验签后落账。
4. staff 角色完全不可见会费模块（矩阵 billing: staff=none，接口 403）。
5. 催缴：对超期待缴账单生成催缴通知记录（通知发送通道接 notifications 模块，本期先落表）。
6. 收缴统计：应收/实收/欠收金额与笔数。
7. 跨租户隔离测试复验通过。

## Tech Stack / Commands / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/003_billing.sql
- backend/src/routes/billing.ts（/api/billing）
- frontend/admin/src/pages/Billing.tsx
- frontend/wx/src/pages/Pay.tsx（会员端账单+支付）

## Boundaries

- Always: 支付回调必须验签后才落账；金额一律以"分"存整数；账单不可物理删除（作废）
- Ask first: 微信支付商户号配置变更；退款流程（V1 只做全额退款占位）
- Never: staff 访问 billing 接口；把 secret/api key 写进代码

## Out of Scope (Deferred)

- 分期缴费、优惠减免（V2）；发票（V2）；批量导入历史欠费（V1.1）

## Open Questions

- 微信支付商户号是否已申请？（生产模式联调需要；未申请前先用模拟支付开发）
