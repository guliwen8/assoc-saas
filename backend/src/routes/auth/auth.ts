import { Router, type Request, type Response } from 'express';
import type { User } from '@assoc/shared';
import { verifyPassword, hashPassword } from '../../lib/password';
import type { DB } from '../../db/db';

/** 用户在 session 中的最小表示 */
export interface SessionUser {
  id: string;
  tenantId: string | null;
  role: User['role'];
  displayName: string;
  username: string;
}

declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
  }
}

export function authRouter(db: DB): Router {
  const r = Router();

  r.post('/login', async (req: Request, res: Response) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const row = await db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
      | (Record<string, string> & { tenant_id: string | null })
      | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }

    // 租户状态检查：停用/过期协会的成员禁止登录
    if (row.tenant_id) {
      const tenant = await db.prepare('SELECT status, subscription_expires_at FROM tenants WHERE id = ?').get(row.tenant_id) as
        | { status: string; subscription_expires_at: string }
        | undefined;
      if (!tenant || tenant.status === 'disabled') {
        res.status(403).json({ error: 'TENANT_DISABLED' });
        return;
      }
      if (new Date(tenant.subscription_expires_at).getTime() < Date.now()) {
        res.status(403).json({ error: 'TENANT_EXPIRED' });
        return;
      }
    }

    req.session.user = {
      id: row.id,
      tenantId: row.tenant_id,
      role: row.role as User['role'],
      displayName: row.display_name,
      username: row.username,
    };
    res.json({ id: row.id, username: row.username, role: row.role, displayName: row.display_name, tenantId: row.tenant_id });
  });

  r.post('/logout', async (req: Request, res: Response) => {
    req.session.destroy(() => res.json({ ok: true }));
  });

  r.get('/me', async (req: Request, res: Response) => {
    if (!req.session.user) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    res.json(req.session.user);
  });

  // 修改密码：验证旧密码，新密码至少 8 位；成功后销毁 session 强制重登
  r.post('/change-password', async (req: Request, res: Response) => {
    const user = req.session.user;
    if (!user) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const { oldPassword, newPassword } = req.body ?? {};
    if (
      typeof oldPassword !== 'string' || typeof newPassword !== 'string' ||
      !oldPassword || newPassword.length < 8
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const row = await db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(oldPassword, row.password_hash)) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
    req.session.destroy(() => res.json({ ok: true }));
  });

  return r;
}
