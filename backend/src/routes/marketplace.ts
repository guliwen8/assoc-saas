import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 供需对接 API（marketplace 模块，模块名 marketplace）。
 * 矩阵：superadmin/admin/staff 读写（staff=rw）。
 * 会员端发布走微信会话（白名单 /publish）；公开浏览走白名单 /public。
 */
export function marketplaceRouter(db: DB): Router {
  const r = Router();

  // ============ 秘书处（租户上下文）============

  // 商机管理列表（全状态）
  r.get('/opportunities', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      'SELECT id, member_id, publisher_name, contact, type, title, detail, status, created_at FROM business_opportunities WHERE tenant_id = ? ORDER BY created_at DESC'
    ).all(tenantId);
    res.json(rows);
  });

  // 秘书处代发商机（直接过审）
  r.post('/opportunities', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { publisherName, contact, type, title, detail } = req.body ?? {};
    if (
      typeof publisherName !== 'string' || !publisherName.trim() ||
      typeof contact !== 'string' || !contact.trim() ||
      !['supply', 'demand', 'cooperation'].includes(type) ||
      typeof title !== 'string' || !title.trim() ||
      typeof detail !== 'string' || !detail.trim()
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO business_opportunities (id, tenant_id, member_id, publisher_name, contact, type, title, detail, status, reviewed_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'approved', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z')"
    ).run(id, tenantId, publisherName.trim(), contact.trim(), type, title.trim(), detail.trim());
    res.status(201).json({ id });
  });

  // 审核：通过
  r.post('/opportunities/:id/approve', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare(
      "UPDATE business_opportunities SET status = 'approved', reviewed_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' WHERE id = ? AND tenant_id = ? AND status = 'pending'"
    ).run(req.params.id, tenantId);
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true });
  });

  // 下架
  r.post('/opportunities/:id/offline', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare(
      "UPDATE business_opportunities SET status = 'offline' WHERE id = ? AND tenant_id = ? AND status = 'approved'"
    ).run(req.params.id, tenantId);
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true });
  });

  // 删除
  r.delete('/opportunities/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare('DELETE FROM business_opportunities WHERE id = ? AND tenant_id = ?').run(req.params.id, tenantId);
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true });
  });

  // 企业名录：本协会 active 会员生成
  r.get('/directory', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      "SELECT id, name, company, title, phone, level FROM members WHERE tenant_id = ? AND status = 'active' ORDER BY created_at DESC"
    ).all(tenantId);
    res.json(rows);
  });

  // ============ 会员端（微信会话，白名单）============

  // 会员发布商机（默认待审）
  r.post('/publish', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    const { contact, type, title, detail } = req.body ?? {};
    if (
      typeof contact !== 'string' || !contact.trim() ||
      !['supply', 'demand', 'cooperation'].includes(type) ||
      typeof title !== 'string' || !title.trim() ||
      typeof detail !== 'string' || !detail.trim()
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const member = await db.prepare('SELECT name FROM members WHERE id = ?').get(binding.member_id) as { name: string } | undefined;
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO business_opportunities (id, tenant_id, member_id, publisher_name, contact, type, title, detail, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')"
    ).run(id, binding.tenant_id, binding.member_id, member?.name ?? '会员', contact.trim(), type, title.trim(), detail.trim());
    res.status(201).json({ ok: true, id });
  });

  // ============ 公开浏览（白名单，按 tenantId 隔离）============

  // 过审商机列表
  r.get('/public/opportunities', async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    if (!tenantId) { res.status(400).json({ error: 'VALIDATION_ERROR' }); return; }
    const tenant = await db.prepare("SELECT id FROM tenants WHERE id = ? AND status = 'active'").get(tenantId);
    if (!tenant) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    const rows = await db.prepare(
      "SELECT id, publisher_name, contact, type, title, detail, created_at FROM business_opportunities WHERE tenant_id = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 100"
    ).all(tenantId);
    res.json(rows);
  });

  // 公开企业名录
  r.get('/public/directory', async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    if (!tenantId) { res.status(400).json({ error: 'VALIDATION_ERROR' }); return; }
    const tenant = await db.prepare("SELECT id FROM tenants WHERE id = ? AND status = 'active'").get(tenantId);
    if (!tenant) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    const rows = await db.prepare(
      "SELECT name, company, title, level FROM members WHERE tenant_id = ? AND status = 'active' ORDER BY created_at DESC"
    ).all(tenantId);
    res.json(rows);
  });

  return r;
}
