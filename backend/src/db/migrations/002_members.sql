-- 002_members: 会员台账（identity 模块）
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  phone TEXT,
  company TEXT,
  title TEXT,
  level TEXT NOT NULL DEFAULT 'regular' CHECK (level IN ('regular','director','vice_president')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','removed')),
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- 租户内手机号唯一（允许 NULL）
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_phone ON members(tenant_id, phone) WHERE phone IS NOT NULL;

-- 入会申请表：微信端提交 → 秘书处审批
CREATE TABLE IF NOT EXISTS membership_applications (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  company TEXT,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  wx_openid TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
