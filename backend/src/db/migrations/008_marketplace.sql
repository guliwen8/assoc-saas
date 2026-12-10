-- 008_marketplace: 供需对接（marketplace 模块）

-- 商机：供应/求购/合作
CREATE TABLE IF NOT EXISTS business_opportunities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  member_id TEXT REFERENCES members(id),      -- 会员发布时关联；秘书处代发可空
  publisher_name TEXT NOT NULL,               -- 发布人显示名（会员名或秘书处代填）
  contact TEXT NOT NULL,                      -- 联系方式（发布人自主公开）
  type TEXT NOT NULL CHECK (type IN ('supply','demand','cooperation')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','offline')),
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  reviewed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_bizops_tenant ON business_opportunities(tenant_id, status, created_at DESC);
