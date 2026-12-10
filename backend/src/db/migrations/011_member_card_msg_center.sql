-- 011_member_card_msg_center: 会员名片 + 消息中心
-- 1) members 表补名片公开字段（会员可编辑，秘书处控制是否公开）
ALTER TABLE members ADD COLUMN card_intro TEXT;              -- 个人/企业简介
ALTER TABLE members ADD COLUMN card_products TEXT;           -- 产品/服务介绍
ALTER TABLE members ADD COLUMN card_phone_public INTEGER NOT NULL DEFAULT 0;  -- 手机号是否公开 0/1
ALTER TABLE members ADD COLUMN card_public INTEGER NOT NULL DEFAULT 0;        -- 名片是否公开可浏览 0/1（秘书处开关）

-- 2) 消息中心：会员端按 openid 拉取自己的通知；已读状态按 (log_id, openid) 记录
CREATE TABLE IF NOT EXISTS notification_reads (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  log_id TEXT NOT NULL REFERENCES notification_logs(id),
  openid TEXT NOT NULL,
  read_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  UNIQUE (log_id, openid)
);

CREATE INDEX IF NOT EXISTS idx_notify_reads_openid ON notification_reads(tenant_id, openid);
