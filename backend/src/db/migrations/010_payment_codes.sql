-- 010_payment_codes: 收款码模式（个人微信静态收款码，异步核销）
-- 背景：个人微信收款码无商户号，无法走 JSAPI 自动回调到账。
-- 流程：会员扫码付款 → 提交"已付款" → 秘书处核销确认 → 账单置为已缴。

CREATE TABLE IF NOT EXISTS payment_codes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  method TEXT NOT NULL DEFAULT 'static_qr' CHECK (method IN ('static_qr')),
  account_name TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (tenant_id, method)
);

-- 账单异步核销状态：unpaid → submitted（已付待核销）→ confirmed（已核销）
ALTER TABLE bills ADD COLUMN payment_state TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE bills ADD COLUMN confirmed_by TEXT REFERENCES users(id);
ALTER TABLE bills ADD COLUMN confirmed_at TEXT;
ALTER TABLE bills ADD COLUMN pay_note TEXT;
ALTER TABLE bills ADD COLUMN submitted_at TEXT;
