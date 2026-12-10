-- 009_ai: AI 秘书（ai-secretary 模块）

-- 租户级机器人配置
CREATE TABLE IF NOT EXISTS ai_configs (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  enabled INTEGER NOT NULL DEFAULT 0,
  persona TEXT NOT NULL DEFAULT '我是协会的 AI 秘书，热心为会员服务。',
  group_bindings TEXT NOT NULL DEFAULT '[]'   -- JSON 数组：[{groupId, groupName, source: 'personal'|'wecom'}]
);

-- 群消息→租户映射（群 ID 唯一归属一个协会）
CREATE TABLE IF NOT EXISTS ai_group_bindings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  group_id TEXT NOT NULL UNIQUE,           -- 微信群/企微群 ID
  group_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'personal' CHECK (source IN ('personal','wecom')),
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- 对话与播报记录（审计）
CREATE TABLE IF NOT EXISTS ai_conversations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  group_id TEXT NOT NULL,
  speaker TEXT NOT NULL,                    -- 群内发送人昵称
  direction TEXT NOT NULL CHECK (direction IN ('inbound','outbound')),
  content TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat','query','broadcast','error')),
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE INDEX IF NOT EXISTS idx_ai_conv ON ai_conversations(tenant_id, group_id, created_at DESC);

-- 秘书处配置页的指令查询白名单在代码常量中定义（lib/assistant.ts），不落表
