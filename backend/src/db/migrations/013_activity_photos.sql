-- 013_activity_photos: 活动照片墙
CREATE TABLE IF NOT EXISTS activity_photos (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  url TEXT NOT NULL,                       -- /uploads/activities/xxx.jpg（静态托管）
  uploaded_by TEXT REFERENCES users(id),   -- 秘书处上传者
  caption TEXT,                            -- 图注（可选）
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_activity_photos ON activity_photos(tenant_id, activity_id);
