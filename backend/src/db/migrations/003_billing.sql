-- 003_billing: 会费收缴（billing 模块）
-- 金额一律以"分"存整数，避免浮点误差

CREATE TABLE IF NOT EXISTS fee_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,                -- 如"2026 年度会费"
  year INTEGER NOT NULL,
  amount_regular INTEGER NOT NULL,   -- 普通会员标准（分）
  amount_director INTEGER NOT NULL,  -- 理事标准（分）
  amount_vice INTEGER NOT NULL,      -- 副会长标准（分）
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (tenant_id, year, name)
);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  fee_item_id TEXT NOT NULL REFERENCES fee_items(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  amount INTEGER NOT NULL,           -- 本账单应收（分）
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','void')),
  paid_at TEXT,
  pay_method TEXT,                   -- wxpay / mock
  wx_transaction_id TEXT,            -- 微信支付单号（生产模式）
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (fee_item_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_bills_tenant_status ON bills(tenant_id, status);

CREATE TABLE IF NOT EXISTS dunning_notices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  bill_id TEXT NOT NULL REFERENCES bills(id),
  channel TEXT NOT NULL DEFAULT 'placeholder',   -- 后续接 notifications：wxa_template / wechat_group
  sent_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
