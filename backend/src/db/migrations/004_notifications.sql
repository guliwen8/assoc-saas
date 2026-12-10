-- 004_notifications: 消息通知（notifications 模块）

CREATE TABLE IF NOT EXISTS notification_templates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  scene TEXT NOT NULL,               -- 场景：dunning（会费催缴）/ activity_reminder / apply_result
  name TEXT NOT NULL,
  content TEXT NOT NULL,             -- 支持 {{name}} {{amount}} 等变量占位
  wx_template_id TEXT,               -- 微信模板消息 ID（生产模式）
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (tenant_id, scene)
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  scene TEXT NOT NULL,
  channel TEXT NOT NULL,             -- mock / wxa_template / group
  receiver_openid TEXT,              -- 微信接收人
  receiver_member_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,             -- 渲染后内容
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_notify_logs_tenant ON notification_logs(tenant_id, created_at DESC);
