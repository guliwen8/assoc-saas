import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 会员台账 API（identity 模块，模块名 members）。
 * admin 读写，staff 只读（矩阵已定义）。
 * 全部接口强制本租户上下文。
 */
export function membersRouter(db: DB): Router {
  const r = Router();

  // 会员列表（本租户，排除已移除）
  r.get('/', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      "SELECT id, name, phone, company, title, level, status, card_public, created_at FROM members WHERE tenant_id = ? AND status != 'removed' ORDER BY created_at DESC"
    ).all(tenantId);
    res.json(rows);
  });

  // 新增会员（秘书处代录）
  r.post('/', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { name, phone, company, title, level } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    if (level && !['regular', 'director', 'vice_president'].includes(level)) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    if (phone) {
      const dup = await db.prepare('SELECT id FROM members WHERE tenant_id = ? AND phone = ? AND status != ?')
        .get(tenantId, phone, 'removed');
      if (dup) {
        res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'PHONE_DUPLICATED' });
        return;
      }
    }
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO members (id, tenant_id, name, phone, company, title, level, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')"
    ).run(id, tenantId, name.trim(), phone ?? null, company ?? null, title ?? null, level ?? 'regular');
    res.status(201).json({ id });
  });

  // 修改会员（含等级调整）
  r.put('/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { name, phone, company, title, level } = req.body ?? {};
    if (level && !['regular', 'director', 'vice_president'].includes(level)) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const member = await db.prepare('SELECT id FROM members WHERE id = ? AND tenant_id = ? AND status != ?')
      .get(req.params.id, tenantId, 'removed');
    if (!member) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await db.prepare(
      "UPDATE members SET name = COALESCE(?, name), phone = COALESCE(?, phone), company = COALESCE(?, company), title = COALESCE(?, title), level = COALESCE(?, level), updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' WHERE id = ? AND tenant_id = ?"
    ).run(name ?? null, phone ?? null, company ?? null, title ?? null, level ?? null, req.params.id, tenantId);
    res.json({ ok: true });
  });

  // 软删除
  r.delete('/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare("UPDATE members SET status = 'removed', updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' WHERE id = ? AND tenant_id = ?")
      .run(req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // 入会申请列表（秘书处审批用）
  r.get('/applications', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      "SELECT id, name, phone, company, title, status, created_at FROM membership_applications WHERE tenant_id = ? ORDER BY created_at DESC"
    ).all(tenantId);
    res.json(rows);
  });

  // 审批通过：生成会员档案并关联微信绑定
  r.post('/applications/:id/approve', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const app = await db.prepare("SELECT * FROM membership_applications WHERE id = ? AND tenant_id = ? AND status = 'pending'")
      .get(req.params.id, tenantId) as { id: string; name: string; phone: string; company: string | null; title: string | null; wx_openid: string | null } | undefined;
    if (!app) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const memberId = crypto.randomUUID();
    await db.tx(async (t) => {
      await t.prepare(
        "INSERT INTO members (id, tenant_id, name, phone, company, title, status) VALUES (?, ?, ?, ?, ?, ?, 'active')"
      ).run(memberId, tenantId, app.name, app.phone, app.company, app.title);
      await t.prepare("UPDATE membership_applications SET status = 'approved', reviewed_by = ?, reviewed_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') WHERE id = ?")
        .run(req.tenantContext!.userId, app.id);
      if (app.wx_openid) {
        await t.prepare('UPDATE wx_bindings SET member_id = ? WHERE tenant_id = ? AND openid = ?')
          .run(memberId, tenantId, app.wx_openid);
      }
    });
    res.json({ ok: true, memberId });
  });

  // 驳回
  r.post('/applications/:id/reject', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare("UPDATE membership_applications SET status = 'rejected', reviewed_by = ?, reviewed_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' WHERE id = ? AND tenant_id = ? AND status = 'pending'")
      .run(req.tenantContext!.userId, req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  return r;
}
