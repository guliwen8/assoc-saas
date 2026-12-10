import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 活动管理 API（activities 模块，模块名 activities）。
 * 矩阵：superadmin/admin/staff 读写（staff=rw）。
 * 秘书处走租户上下文；会员端报名走微信会话（独立路径，白名单）。
 */
export function activitiesRouter(db: DB): Router {
  const r = Router();

  // ============ 秘书处（租户上下文）============

  // 活动列表（秘书处视角，含已取消）
  r.get('/', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      `SELECT a.*,
         (SELECT COUNT(*) FROM activity_registrations ar WHERE ar.activity_id = a.id AND ar.status = 'registered') AS registered_count
       FROM activities a WHERE a.tenant_id = ? ORDER BY a.start_at DESC`
    ).all(tenantId);
    res.json(rows);
  });

  // 创建活动
  r.post('/', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { title, description, location, startAt, endAt, capacity } = req.body ?? {};
    if (
      typeof title !== 'string' || !title.trim() ||
      typeof startAt !== 'string' || !startAt
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO activities (id, tenant_id, title, description, location, start_at, end_at, capacity, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)"
    ).run(id, tenantId, title.trim(), description ?? null, location ?? null, startAt, endAt ?? null, capacity ?? null, req.tenantContext!.userId);
    res.status(201).json({ id });
  });

  // 编辑活动
  r.put('/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { title, description, location, startAt, endAt, capacity } = req.body ?? {};
    const info = await db.prepare(
      `UPDATE activities SET
         title = COALESCE(?, title), description = COALESCE(?, description), location = COALESCE(?, location),
         start_at = COALESCE(?, start_at), end_at = COALESCE(?, end_at), capacity = COALESCE(?, capacity)
       WHERE id = ? AND tenant_id = ? AND status = 'published'`
    ).run(title ?? null, description ?? null, location ?? null, startAt ?? null, endAt ?? null, capacity ?? null, req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // 取消活动（级联取消报名）
  r.post('/:id/cancel', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    await db.tx(async (t) => {
      const info = await t.prepare("UPDATE activities SET status = 'cancelled' WHERE id = ? AND tenant_id = ? AND status = 'published'")
        .run(req.params.id, tenantId);
      if (info.changes > 0) {
        await t.prepare("UPDATE activity_registrations SET status = 'cancelled' WHERE activity_id = ? AND status = 'registered'")
          .run(req.params.id);
      }
    });
    res.json({ ok: true });
  });

  // 报名名单
  r.get('/:id/registrations', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      `SELECT ar.id, ar.status, ar.registered_at, m.name AS member_name, m.phone, m.company
       FROM activity_registrations ar JOIN members m ON m.id = ar.member_id
       WHERE ar.activity_id = ? AND ar.tenant_id = ? ORDER BY ar.registered_at ASC`
    ).all(req.params.id, tenantId);
    res.json(rows);
  });

  // 签到（标记到场）
  r.post('/registrations/:regId/attend', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare(
      "UPDATE activity_registrations SET status = 'attended' WHERE id = ? AND tenant_id = ? AND status = 'registered'"
    ).run(req.params.regId, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // ============ 会员端（微信会话，白名单路径 /join/、/my/）============

  // 会员端活动列表（本协会已发布活动+我的报名状态）
  r.get('/my/list', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(404).json({ error: 'NOT_FOUND' }); return; }

    const rows = await db.prepare(
      `SELECT a.id, a.title, a.location, a.start_at, a.capacity,
         (SELECT COUNT(*) FROM activity_registrations ar WHERE ar.activity_id = a.id AND ar.status = 'registered') AS registered_count,
         (SELECT ar.status FROM activity_registrations ar WHERE ar.activity_id = a.id AND ar.member_id = ?) AS my_status
       FROM activities a
       WHERE a.tenant_id = ? AND a.status = 'published'
       ORDER BY a.start_at DESC`
    ).all(binding.member_id, binding.tenant_id);
    res.json(rows);
  });

  // 会员报名（事务内查名额，防超卖）
  r.post('/join/:activityId', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    const activity = await db.prepare("SELECT id, capacity FROM activities WHERE id = ? AND tenant_id = ? AND status = 'published'")
      .get(req.params.activityId, binding.tenant_id) as { id: string; capacity: number | null } | undefined;
    if (!activity) { res.status(404).json({ error: 'NOT_FOUND' }); return; }

    try {
      let result: { ok: true } | { ok: false; error: string } = { ok: false, error: 'UNKNOWN' };
      await db.tx(async (t) => {
        const dup = await t.prepare("SELECT id FROM activity_registrations WHERE activity_id = ? AND member_id = ? AND status != 'cancelled'")
          .get(activity.id, binding.member_id);
        if (dup) { result = { ok: false, error: 'DUPLICATED' }; return; }
        if (activity.capacity !== null) {
          const count = await t.prepare("SELECT COUNT(*) AS c FROM activity_registrations WHERE activity_id = ? AND status = 'registered'")
            .get(activity.id) as { c: number };
          if (count.c >= activity.capacity) { result = { ok: false, error: 'FULL' }; return; }
        }
        await t.prepare(
          "INSERT INTO activity_registrations (id, tenant_id, activity_id, member_id, status) VALUES (?, ?, ?, ?, 'registered')"
        ).run(crypto.randomUUID(), binding.tenant_id, activity.id, binding.member_id!);
        result = { ok: true };
      });
      if (!(result as { ok: boolean }).ok) {
        const err = (result as { error: string }).error;
        res.status(err === 'FULL' ? 409 : 400).json({ error: err === 'FULL' ? 'ACTIVITY_FULL' : 'VALIDATION_ERROR', detail: err });
        return;
      }
      res.status(201).json({ ok: true });
    } catch {
      // 已有 cancelled 记录时的 upsert 重报场景
      const info = await db.prepare(
        "UPDATE activity_registrations SET status = 'registered' WHERE activity_id = ? AND member_id = ? AND status = 'cancelled'"
      ).run(activity.id, binding.member_id);
      if (info.changes > 0) { res.status(201).json({ ok: true }); return; }
      res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  // 会员取消报名（释放名额）
  r.post('/leave/:activityId', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }
    const info = await db.prepare(
      "UPDATE activity_registrations SET status = 'cancelled' WHERE activity_id = ? AND member_id = ? AND tenant_id = ? AND status = 'registered'"
    ).run(req.params.activityId, binding.member_id, binding.tenant_id);
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true });
  });

  return r;
}
