import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import { sendNotification } from '../lib/notify';
import type { DB } from '../db/db';

/**
 * 消息通知 API（notifications 模块，模块名 notifications）。
 * 矩阵：superadmin/admin 读写，staff 只读。
 */
export function notificationsRouter(db: DB): Router {
  const r = Router();

  // 模板列表
  r.get('/templates', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    res.json(await db.prepare(
      'SELECT id, scene, name, content, wx_template_id, created_at FROM notification_templates WHERE tenant_id = ? ORDER BY created_at DESC'
    ).all(tenantId));
  });

  // 创建/更新模板（按租户+场景 upsert）
  r.post('/templates', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { scene, name, content, wxTemplateId } = req.body ?? {};
    if (
      typeof scene !== 'string' || !['dunning', 'activity_reminder', 'apply_result'].includes(scene) ||
      typeof name !== 'string' || !name.trim() ||
      typeof content !== 'string' || !content.trim()
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    await db.prepare(
      `INSERT INTO notification_templates (id, tenant_id, scene, name, content, wx_template_id) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, scene) DO UPDATE SET name = excluded.name, content = excluded.content, wx_template_id = excluded.wx_template_id`
    ).run(crypto.randomUUID(), tenantId, scene, name.trim(), content.trim(), wxTemplateId ?? null);
    res.status(201).json({ ok: true });
  });

  // 发送记录列表
  r.get('/logs', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    res.json(await db.prepare(
      'SELECT id, scene, channel, receiver_openid, title, content, status, error, created_at FROM notification_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200'
    ).all(tenantId));
  });

  // 测试发送：给定场景+变量（秘书处验证模板效果）
  r.post('/send', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { scene, variables } = req.body ?? {};
    if (typeof scene !== 'string' || typeof variables !== 'object' || variables === null) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    sendNotification(db, {
      tenantId, scene, variables: variables as Record<string, string>,
    }).then(result => res.json(result));
  });

  return r;
}
