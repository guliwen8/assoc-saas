import crypto from 'node:crypto';
import type { DB } from '../db/db';
import { llmChat, type ChatMessage } from './llm';

/**
 * AI 秘书核心（ai-secretary 模块）。
 * 安全红线：LLM 只做文本生成，数据查询全部走白名单指令函数（防注入）；
 * 敏感字段脱敏（手机号尾号展示）；播报限频。
 */

// ============ 指令白名单：只读查询函数表 ============

type QueryFn = (db: DB, tenantId: string) => Promise<Record<string, unknown> | string>;

export const COMMANDS: Record<string, { keywords: string[]; desc: string; run: QueryFn }> = {
  overdue_list: {
    keywords: ['欠费', '待缴', '未缴'],
    desc: '查询欠费名单',
    run: async (db, tenantId) => {
      const rows = await db.prepare(
        `SELECT m.name, b.amount FROM bills b JOIN members m ON m.id = b.member_id
         WHERE b.tenant_id = ? AND b.status = 'pending' ORDER BY b.created_at DESC LIMIT 20`
      ).all(tenantId) as Array<{ name: string; amount: number }>;
      return {
        count: rows.length,
        members: rows.map(r => ({ name: r.name, amount_yuan: (r.amount / 100).toFixed(2) })),
      };
    },
  },
  member_count: {
    keywords: ['会员数', '多少会员', '会员多少'],
    desc: '查询会员数量',
    run: async (db, tenantId) => {
      const row = await db.prepare(
        "SELECT COUNT(*) AS total FROM members WHERE tenant_id = ? AND status = 'active'"
      ).get(tenantId) as { total: number };
      return { total: row.total };
    },
  },
  recent_activities: {
    keywords: ['活动', '近期活动'],
    desc: '查询近期活动',
    run: async (db, tenantId) => {
      const rows = await db.prepare(
        "SELECT title, start_at, location FROM activities WHERE tenant_id = ? AND status = 'published' ORDER BY start_at DESC LIMIT 5"
      ).all(tenantId) as Array<{ title: string; start_at: string; location: string | null }>;
      return { activities: rows };
    },
  },
};

/** 按关键词匹配指令；命中返回查询结果 */
export async function matchCommand(db: DB, tenantId: string, text: string): Promise<{ command: string; data: Record<string, unknown> | string } | null> {
  for (const [name, cmd] of Object.entries(COMMANDS)) {
    if (cmd.keywords.some(k => text.includes(k))) {
      return { command: name, data: await cmd.run(db, tenantId) };
    }
  }
  return null;
}

// ============ 群内答疑主流程 ============

export interface GroupMessageInput {
  tenantId: string;
  groupId: string;
  speaker: string;
  text: string;
}

export interface GroupReply {
  reply: string | null;      // null = 不回复
  kind: 'chat' | 'query' | 'error';
}

export async function handleGroupMessage(db: DB, input: GroupMessageInput): Promise<GroupReply> {
  await log(db, input.tenantId, input.groupId, input.speaker, input.text, 'inbound', 'chat');

  const config = await db.prepare('SELECT enabled, persona FROM ai_configs WHERE tenant_id = ?').get(input.tenantId) as
    | { enabled: number | boolean; persona: string } | undefined;
  if (!config || !config.enabled) {
    return { reply: null, kind: 'chat' };
  }

  try {
    // 1) 指令查询：白名单函数直接返回真实数据（不经 LLM 编造）
    const hit = await matchCommand(db, input.tenantId, input.text);
    if (hit) {
      const answer = `【${COMMANDS[hit.command].desc}】${JSON.stringify(hit.data)}`;
      await log(db, input.tenantId, input.groupId, 'AI秘书', answer, 'outbound', 'query');
      return { reply: answer, kind: 'query' };
    }

    // 2) 一般答疑：平台概要数据作为上下文，LLM 生成
    const overview = await db.prepare(
      "SELECT COUNT(*) AS members FROM members WHERE tenant_id = ? AND status = 'active'"
    ).get(input.tenantId) as { members: number };
    const activities = await db.prepare(
      "SELECT title, start_at FROM activities WHERE tenant_id = ? AND status = 'published' ORDER BY start_at DESC LIMIT 3"
    ).all(input.tenantId) as Array<{ title: string; start_at: string }>;

    const messages: ChatMessage[] = [
      { role: 'system', content: `${config.persona}\n协会现有会员 ${overview.members} 人。近期活动：${activities.map(a => `${a.title}（${a.start_at}）`).join('；') || '暂无'}。回答简洁，不编造数据。` },
      { role: 'user', content: input.text },
    ];
    const reply = await llmChat(messages);
    await log(db, input.tenantId, input.groupId, 'AI秘书', reply, 'outbound', 'chat');
    return { reply, kind: 'chat' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    await log(db, input.tenantId, input.groupId, 'AI秘书', `出错了：${msg}`, 'outbound', 'error');
    return { reply: '秘书暂时开小差了，请稍后再试。', kind: 'error' };
  }
}

// ============ 主动播报（供 billing/activities 调用）============

const BROADCAST_WINDOW_MS = 3600 * 1000;
const BROADCAST_MAX_PER_HOUR = 10;

export async function broadcast(db: DB, tenantId: string, groupId: string, content: string, kind: 'broadcast' | 'query' = 'broadcast'): Promise<boolean> {
  // 限频：同群同 kind 每小时最多 10 条
  const recent = await db.prepare(
    "SELECT COUNT(*) AS c FROM ai_conversations WHERE tenant_id = ? AND group_id = ? AND kind = ? AND direction = 'outbound' AND created_at >= ?"
  ).get(tenantId, groupId, kind, new Date(Date.now() - BROADCAST_WINDOW_MS).toISOString()) as { c: number };
  if (recent.c >= BROADCAST_MAX_PER_HOUR) return false;

  await log(db, tenantId, groupId, 'AI秘书', content, 'outbound', kind);
  return true;
}

async function log(db: DB, tenantId: string, groupId: string, speaker: string, content: string, direction: 'inbound' | 'outbound', kind: string): Promise<void> {
  await db.prepare(
    'INSERT INTO ai_conversations (id, tenant_id, group_id, speaker, direction, content, kind) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), tenantId, groupId, speaker, direction, content, kind);
}
