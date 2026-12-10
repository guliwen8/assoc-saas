import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * AI 秘书配置 API（ai-secretary 模块，模块名 ai）。
 * 矩阵：superadmin/admin 读写，staff 只读。
 */
export function aiRouter(db: DB): Router {
  const r = Router();

  // 配置读取（开关/人格/群绑定）
  r.get('/config', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const row = await db.prepare('SELECT enabled, persona FROM ai_configs WHERE tenant_id = ?').get(tenantId) as
      | { enabled: number; persona: string } | undefined;
    const bindings = await db.prepare('SELECT group_id, group_name, source FROM ai_group_bindings WHERE tenant_id = ?')
      .all(tenantId) as Array<{ group_id: string; group_name: string; source: string }>;
    res.json({
      enabled: !!row?.enabled,
      persona: row?.persona ?? '我是协会的 AI 秘书，热心为会员服务。',
      bindings,
    });
  });

  // 配置保存（开关+人格）
  r.put('/config', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { enabled, persona } = req.body ?? {};
    if (typeof enabled !== 'boolean' || typeof persona !== 'string' || !persona.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    await db.prepare(
      'INSERT INTO ai_configs (tenant_id, enabled, persona) VALUES (?, ?, ?) ON CONFLICT(tenant_id) DO UPDATE SET enabled = excluded.enabled, persona = excluded.persona'
    ).run(tenantId, enabled ? 1 : 0, persona.trim());
    res.json({ ok: true });
  });

  // 绑定群（群 ID → 租户映射）
  r.post('/bindings', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { groupId, groupName, source } = req.body ?? {};
    if (
      typeof groupId !== 'string' || !groupId.trim() ||
      (source !== undefined && !['personal', 'wecom'].includes(source))
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    try {
      await db.prepare('INSERT INTO ai_group_bindings (id, tenant_id, group_id, group_name, source) VALUES (?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), tenantId, groupId.trim(), groupName ?? '', source ?? 'personal');
    } catch {
      res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'GROUP_ALREADY_BOUND' });
      return;
    }
    res.status(201).json({ ok: true });
  });

  // 解绑群
  r.delete('/bindings/:groupId', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare('DELETE FROM ai_group_bindings WHERE group_id = ? AND tenant_id = ?')
      .run(req.params.groupId, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  return r;
}
