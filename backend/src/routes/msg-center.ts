import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { DB } from '../db/db';

/**
 * 消息中心（notifications 模块扩展，挂 /api/msg）。
 *
 * - 会员端（微信会话）：拉取发给我的消息列表（按 openid），未读数，标记已读
 * - 已读记录按 (log_id, openid) 幂等
 * - 秘书处发送的通知（催缴/审批结果/活动提醒）落 notification_logs，
 *   会员端仅展示 receiver_openid = 本人 的记录
 */

export function msgCenterRouter(db: DB): Router {
  const r = Router();

  // 消息列表（本人，最近 50 条 + 是否已读）
  r.get('/my', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string } | undefined;
    if (!binding) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    const rows = await db.prepare(
      `SELECT n.id, n.scene, n.title, n.content, n.status, n.created_at,
              (r.id IS NOT NULL) AS is_read
       FROM notification_logs n
       LEFT JOIN notification_reads r ON r.log_id = n.id AND r.openid = ?
       WHERE n.receiver_openid = ? AND n.status = 'sent'
       ORDER BY n.created_at DESC LIMIT 50`
    ).all(openid, openid) as Array<Record<string, unknown>>;
    res.json(rows.map(x => ({ ...x, is_read: !!x.is_read })));
  });

  // 未读数（底部导航小红点用）
  r.get('/my/unread-count', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await wx_tenant_guard(db, openid, res);
    if (!binding) return;

    const row = await db.prepare(
      `SELECT COUNT(*) AS c FROM notification_logs n
       WHERE n.receiver_openid = ? AND n.status = 'sent'
         AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.log_id = n.id AND r.openid = ?)`
    ).get(openid, openid) as { c: number };
    res.json({ count: row.c });
  });

  // 标记单条已读（幂等）
  r.post('/my/:id/read', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string } | undefined;
    if (!binding) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    // 只能标记发给我的消息
    const msg = await db.prepare(
      "SELECT id, tenant_id FROM notification_logs WHERE id = ? AND receiver_openid = ? AND status = 'sent'"
    ).get(req.params.id, openid) as { id: string; tenant_id: string } | undefined;
    if (!msg) { res.status(404).json({ error: 'NOT_FOUND' }); return; }

    await db.prepare(
      `INSERT INTO notification_reads (id, tenant_id, log_id, openid) VALUES (?, ?, ?, ?)
       ON CONFLICT(log_id, openid) DO NOTHING`
    ).run(crypto.randomUUID(), msg.tenant_id, msg.id, openid);
    res.json({ ok: true });
  });

  // 全部已读
  r.post('/my/read-all', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string } | undefined;
    if (!binding) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    // 把发给我的所有未读消息一次性标记已读（幂等：ON CONFLICT 跳过已有）
    const unread = await db.prepare(
      `SELECT n.id, n.tenant_id FROM notification_logs n
       WHERE n.receiver_openid = ? AND n.status = 'sent'
         AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.log_id = n.id AND r.openid = ?)`
    ).all(openid, openid) as Array<{ id: string; tenant_id: string }>;
    for (const m of unread) {
      await db.prepare(
        `INSERT INTO notification_reads (id, tenant_id, log_id, openid) VALUES (?, ?, ?, ?)
         ON CONFLICT(log_id, openid) DO NOTHING`
      ).run(crypto.randomUUID(), m.tenant_id, m.id, openid);
    }
    res.json({ ok: true, marked: unread.length });
  });

  return r;
}

/** 辅助：校验 openid 绑定存在（未绑定返回 403 并已写响应） */
async function wx_tenant_guard(db: DB, openid: string, res: Response): Promise<{ tenant_id: string } | null> {
  const binding = await db.prepare('SELECT tenant_id FROM wx_bindings WHERE openid = ?').get(openid) as
    | { tenant_id: string } | undefined;
  if (!binding) { res.status(403).json({ error: 'FORBIDDEN' }); return null; }
  return binding;
}
