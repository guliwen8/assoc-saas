-- 012_auto_billing: 年度账单自动生成
-- 费项加 auto_renew 标记：开启后系统在跨年时自动滚出本年度费项并给未生成账单的会员补账单

ALTER TABLE fee_items ADD COLUMN auto_renew INTEGER NOT NULL DEFAULT 0;
