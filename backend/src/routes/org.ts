import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 组织架构 API（org-structure 模块，模块名 org）。
 * 矩阵：superadmin/admin 读写，staff 只读。
 * 树形结构：单元创建校验父级合法性，删除前校验子单元与挂接会员。
 */
export function orgRouter(db: DB): Router {
  const r = Router();

  // 树形读取：一次返回全部单元+挂接会员，前端组树
  r.get('/tree', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const units = await db.prepare(
      'SELECT id, parent_id, name, unit_type, sort_order FROM org_units WHERE tenant_id = ? ORDER BY sort_order, created_at'
    ).all(tenantId) as Array<{ id: string; parent_id: string | null; name: string; unit_type: string; sort_order: number }>;
    const members = await db.prepare(
      `SELECT om.unit_id, om.id AS om_id, om.title_in_unit, m.id AS member_id, m.name AS member_name, m.company
       FROM org_members om JOIN members m ON m.id = om.member_id
       WHERE om.tenant_id = ? AND m.status != 'removed'`
    ).all(tenantId) as Array<{ unit_id: string; om_id: string; title_in_unit: string; member_id: string; member_name: string; company: string | null }>;

    res.json({
      units,
      members,
    });
  });

  // 创建单元
  r.post('/units', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { name, parentId, unitType } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    if (parentId) {
      const parent = await db.prepare('SELECT id FROM org_units WHERE id = ? AND tenant_id = ?').get(parentId, tenantId);
      if (!parent) {
        res.status(404).json({ error: 'NOT_FOUND', detail: 'PARENT_NOT_FOUND' });
        return;
      }
    }
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO org_units (id, tenant_id, parent_id, name, unit_type) VALUES (?, ?, ?, ?, ?)"
    ).run(id, tenantId, parentId ?? null, name.trim(), unitType ?? 'branch');
    res.status(201).json({ id });
  });

  // 改名/换父级（换父级校验不成环）
  r.put('/units/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { name, parentId } = req.body ?? {};
    const unit = await db.prepare('SELECT id, parent_id FROM org_units WHERE id = ? AND tenant_id = ?')
      .get(req.params.id, tenantId) as { id: string; parent_id: string | null } | undefined;
    if (!unit) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    if (parentId !== undefined) {
      if (parentId === unit.id) {
        res.status(400).json({ error: 'VALIDATION_ERROR', detail: 'SELF_PARENT' });
        return;
      }
      if (parentId) {
        // 环检测：沿新父级向上走，不能回到自己
        const visited = new Set<string>([unit.id]);
        let cursor = parentId;
        while (cursor) {
          if (visited.has(cursor)) {
            res.status(400).json({ error: 'VALIDATION_ERROR', detail: 'CYCLE' });
            return;
          }
          visited.add(cursor);
          const row = await db.prepare('SELECT parent_id FROM org_units WHERE id = ? AND tenant_id = ?').get(cursor, tenantId) as
            | { parent_id: string | null } | undefined;
          if (!row) {
            res.status(404).json({ error: 'NOT_FOUND', detail: 'PARENT_NOT_FOUND' });
            return;
          }
          cursor = row.parent_id;
        }
      }
    }
    await db.prepare('UPDATE org_units SET name = COALESCE(?, name), parent_id = COALESCE(?, parent_id) WHERE id = ?')
      .run(name ?? null, parentId ?? null, req.params.id);
    res.json({ ok: true });
  });

  // 删除单元：非空（有子单元或有挂接会员）先拒绝
  r.delete('/units/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const children = await db.prepare('SELECT COUNT(*) AS c FROM org_units WHERE parent_id = ? AND tenant_id = ?')
      .get(req.params.id, tenantId) as { c: number };
    if (children.c > 0) {
      res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'HAS_CHILDREN' });
      return;
    }
    const members = await db.prepare('SELECT COUNT(*) AS c FROM org_members WHERE unit_id = ? AND tenant_id = ?')
      .get(req.params.id, tenantId) as { c: number };
    if (members.c > 0) {
      res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'HAS_MEMBERS' });
      return;
    }
    const info = await db.prepare('DELETE FROM org_units WHERE id = ? AND tenant_id = ?').run(req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // 挂接会员到单元
  r.post('/units/:id/members', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { memberId, titleInUnit } = req.body ?? {};
    if (typeof memberId !== 'string' || !memberId) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const unit = await db.prepare('SELECT id FROM org_units WHERE id = ? AND tenant_id = ?').get(req.params.id, tenantId);
    if (!unit) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const member = await db.prepare("SELECT id FROM members WHERE id = ? AND tenant_id = ? AND status != 'removed'").get(memberId, tenantId);
    if (!member) {
      res.status(404).json({ error: 'NOT_FOUND', detail: 'MEMBER_NOT_FOUND' });
      return;
    }
    try {
      await db.prepare('INSERT INTO org_members (id, tenant_id, unit_id, member_id, title_in_unit) VALUES (?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), tenantId, req.params.id, memberId, titleInUnit ?? '成员');
    } catch {
      res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'ALREADY_ASSIGNED' });
      return;
    }
    res.status(201).json({ ok: true });
  });

  // 移除挂接
  r.delete('/members/:omId', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare('DELETE FROM org_members WHERE id = ? AND tenant_id = ?').run(req.params.omId, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  return r;
}
