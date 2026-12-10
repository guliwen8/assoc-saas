-- 007_org: 组织架构（org-structure 模块）

CREATE TABLE IF NOT EXISTS org_units (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  parent_id TEXT REFERENCES org_units(id),
  name TEXT NOT NULL,
  unit_type TEXT NOT NULL DEFAULT 'branch' CHECK (unit_type IN ('council','secretariat','branch','committee')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_org_units_tenant ON org_units(tenant_id, parent_id);

-- 会员挂接：一人可挂多单元并任职务
CREATE TABLE IF NOT EXISTS org_members (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  unit_id TEXT NOT NULL REFERENCES org_units(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  title_in_unit TEXT NOT NULL DEFAULT '成员',
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (unit_id, member_id)
);
