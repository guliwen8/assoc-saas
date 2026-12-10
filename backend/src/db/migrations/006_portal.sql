-- 006_portal: 协会门户（portal 模块）

-- 协会简介（每租户一行）
CREATE TABLE IF NOT EXISTS portal_profiles (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  intro TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- 动态文章
CREATE TABLE IF NOT EXISTS portal_posts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'post' CHECK (kind IN ('post','notice')),
  pinned INTEGER NOT NULL DEFAULT 0,   -- 公告置顶
  published_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_portal_posts ON portal_posts(tenant_id, kind, published_at DESC);
