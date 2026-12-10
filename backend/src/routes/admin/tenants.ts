import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { generateInitialPassword, hashPassword } from '../../lib/password';
import { tenantIdOf } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/rbac';
import type { DB } from '../../db/db';

/**
 * 平台超管的租户管理 API（/api/tenants，模块名 tenants）。
 * superadmin 独占读写；admin/staff 一律 403（矩阵定义）。
 */
export function tenantsRouter(db: DB): Router {
  const r = Router();

  // 列表
  r.get('/', requirePermission(true), async (req: Request, res: Response) => {
    const rows = await db.prepare(
      'SELECT id, name, status, subscription_expires_at, created_at FROM tenants ORDER BY created_at DESC'
    ).all();
    res.json(rows);
  });

  // 创建：返回生成的秘书处管理员初始密码（仅此一次明文展示）
  r.post('/', requirePermission(true), async (req: Request, res: Response) => {
    const { name } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const tenantId = crypto.randomUUID();
    const initialPwd = generateInitialPassword();
    const now = new Date();
    const expires = new Date(now.setFullYear(now.getFullYear() + 1)).toISOString();
    await db.tx(async (t) => {
      await t.prepare('INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES (?, ?, ?, ?)')
        .run(tenantId, name.trim(), 'active', expires);
      await t.prepare('INSERT INTO users (id, tenant_id, username, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), tenantId, `admin-${tenantId.slice(0, 8)}`, hashPassword(initialPwd), 'admin', `${name.trim()} 秘书处管理员`);
    });
    res.status(201).json({ id: tenantId, name: name.trim(), initialAdminUsername: `admin-${tenantId.slice(0, 8)}`, initialAdminPassword: initialPwd });
  });

  // 续期
  r.post('/:id/renew', requirePermission(true), async (req: Request, res: Response) => {
    const { years } = req.body ?? {};
    const n = Number(years);
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const tenant = await db.prepare('SELECT id, subscription_expires_at FROM tenants WHERE id = ?').get(req.params.id) as { id: string; subscription_expires_at: string } | undefined;
    if (!tenant) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const base = Math.max(Date.now(), new Date(tenant.subscription_expires_at).getTime());
    const expires = new Date(base + n * 365 * 24 * 3600 * 1000).toISOString();
    await db.prepare("UPDATE tenants SET subscription_expires_at = ?, status = 'active' WHERE id = ?").run(expires, tenant.id);
    res.json({ id: tenant.id, subscriptionExpiresAt: expires });
  });

  // 停用/启用
  r.post('/:id/status', requirePermission(true), async (req: Request, res: Response) => {
    const { status } = req.body ?? {};
    if (status !== 'active' && status !== 'disabled') {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const info = await db.prepare('UPDATE tenants SET status = ? WHERE id = ?').run(status, req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ id: req.params.id, status });
  });

  return r;
}

/** 租户内业务接口示例（members 模块占位，identity 模块将替换） */
export function demoMembersRouter(db: DB): Router {
  const r = Router();
  r.get('/', requirePermission(false), async (req: Request, res: Response) => {
    const ctx = req.tenantContext!;
    // 超管无租户上下文，允许查看全量；协会用户强制限定本租户
    const rows = ctx.tenantId
      ? await db.prepare('SELECT id, display_name, role FROM users WHERE tenant_id = ?').all(ctx.tenantId)
      : await db.prepare('SELECT id, display_name, role FROM users').all();
    res.json(rows);
  });
  // 占位写接口（矩阵测试用；identity 模块替换为真实入会申请）
  r.post('/', requirePermission(true), async (req: Request, res: Response) => {
    res.status(201).json({ ok: true });
  });
  return r;
}
