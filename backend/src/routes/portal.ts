import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 协会门户 API（portal 模块，模块名 portal）。
 * 矩阵：superadmin/admin 读写，staff 只读。
 * 公开浏览接口走白名单（无需登录），按 tenantId 参数隔离协会。
 */
export function portalRouter(db: DB): Router {
  const r = Router();

  // ============ 秘书处内容管理（租户上下文）============

  // 简介读取/保存
  r.get('/profile', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const row = await db.prepare('SELECT intro, contact, updated_at FROM portal_profiles WHERE tenant_id = ?')
      .get(tenantId) as { intro: string; contact: string; updated_at: string } | undefined;
    res.json(row ?? { intro: '', contact: '', updated_at: null });
  });

  r.put('/profile', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { intro, contact } = req.body ?? {};
    if (typeof intro !== 'string' || typeof contact !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    await db.prepare(
      `INSERT INTO portal_profiles (tenant_id, intro, contact) VALUES (?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET intro = excluded.intro, contact = excluded.contact, updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z'`
    ).run(tenantId, intro, contact);
    res.json({ ok: true });
  });

  // 动态/公告文章
  r.get('/posts', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    res.json(await db.prepare(
      'SELECT id, title, content, kind, pinned, published_at FROM portal_posts WHERE tenant_id = ? ORDER BY pinned DESC, published_at DESC'
    ).all(tenantId));
  });

  r.post('/posts', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { title, content, kind, pinned } = req.body ?? {};
    if (
      typeof title !== 'string' || !title.trim() ||
      typeof content !== 'string' || !content.trim() ||
      (kind !== undefined && !['post', 'notice'].includes(kind))
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const id = crypto.randomUUID();
    await db.prepare(
      'INSERT INTO portal_posts (id, tenant_id, title, content, kind, pinned) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, tenantId, title.trim(), content.trim(), kind ?? 'post', pinned ? 1 : 0);
    res.status(201).json({ id });
  });

  r.delete('/posts/:id', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare('DELETE FROM portal_posts WHERE id = ? AND tenant_id = ?').run(req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // ============ 公开浏览（白名单，无需登录；按 tenantId 参数隔离）============

  // 公开简介
  r.get('/public/profile', async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    if (!tenantId) { res.status(400).json({ error: 'VALIDATION_ERROR' }); return; }
    const tenant = await db.prepare("SELECT id FROM tenants WHERE id = ? AND status = 'active'").get(tenantId);
    if (!tenant) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    const row = await db.prepare('SELECT intro, contact FROM portal_profiles WHERE tenant_id = ?').get(tenantId) as
      | { intro: string; contact: string } | undefined;
    res.json(row ?? { intro: '', contact: '' });
  });

  // 公开文章列表（公告置顶在前）
  r.get('/public/posts', async (req: Request, res: Response) => {
    const tenantId = req.query.tenantId as string;
    if (!tenantId) { res.status(400).json({ error: 'VALIDATION_ERROR' }); return; }
    const tenant = await db.prepare("SELECT id FROM tenants WHERE id = ? AND status = 'active'").get(tenantId);
    if (!tenant) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json(await db.prepare(
      'SELECT id, title, content, kind, pinned, published_at FROM portal_posts WHERE tenant_id = ? ORDER BY pinned DESC, published_at DESC LIMIT 100'
    ).all(tenantId));
  });

  return r;
}
