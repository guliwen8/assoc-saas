import type { Request, Response, NextFunction } from 'express';
import type { SessionUser } from '../routes/auth/auth';
import type { DB } from '../db/db';

/** 请求级租户上下文：所有业务 route 必经本中间件后才能访问 */
export interface TenantContext {
  userId: string;
  tenantId: string | null;   // superadmin 为 null
  role: 'superadmin' | 'admin' | 'staff';
  displayName: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    tenantContext?: TenantContext;
  }
}

/**
 * 无需租户上下文的白名单前缀。
 * 注意：本中间件挂载于 app.use('/api', ...)，req.path 不含 '/api' 前缀，
 * 故业务路径写作 '/billing/...'；'/api/auth/...' 等完整前缀条目仅供健康检查等绝对匹配使用。
 */
const WHITELIST = ['/api/auth/login', '/api/auth/logout', '/api/auth/me', '/health', '/api/auth/wx', '/billing/my-bills', '/billing/pay', '/billing/my/payment-code', '/billing/submit-payment', '/activities/my', '/activities/join', '/activities/leave', '/portal/public', '/marketplace/publish', '/marketplace/public', '/members/my', '/members/public', '/msg/my', '/activities/public', '/bridge'];

export function requireTenantContext(db: DB) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const p = req.path;
    if (WHITELIST.some(w => p === w || p.startsWith(w + '/'))) return next();
    const user = req.session?.user as SessionUser | undefined;
    if (!user) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    // 每次请求实时校验租户状态，防止停用/过期协会继续使用
    if (user.tenantId) {
      const tenant = await db.prepare('SELECT status, subscription_expires_at FROM tenants WHERE id = ?').get(user.tenantId) as
        | { status: string; subscription_expires_at: string }
        | undefined;
      if (!tenant || tenant.status === 'disabled') {
        // 不销毁 session：临时停用/续期后原会话可恢复使用，仅拒绝本次请求
        res.status(403).json({ error: 'TENANT_DISABLED' });
        return;
      }
      if (new Date(tenant.subscription_expires_at).getTime() < Date.now()) {
        res.status(403).json({ error: 'TENANT_EXPIRED' });
        return;
      }
    }
    req.tenantContext = {
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      displayName: user.displayName,
    };
    next();
  };
}

/** 从上下文取本租户 ID 的辅助；superadmin 调用会抛错（超管应走平台接口而非租户数据接口） */
export function tenantIdOf(req: Request): string {
  const ctx = req.tenantContext;
  if (!ctx || !ctx.tenantId) throw new Error('NO_TENANT_CONTEXT');
  return ctx.tenantId;
}
