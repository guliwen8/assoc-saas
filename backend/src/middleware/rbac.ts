import type { Request, Response, NextFunction } from 'express';
import type { Role } from '@assoc/shared';
import type { TenantContext } from './tenant';

/**
 * 权限矩阵：3 角色 × 读/写，按模块划分。
 * 集中定义、集中测试；改权限只改这张表。
 * module 名即 route 挂载点（如 /api/tenants → 'tenants'）。
 */
export const PERMISSIONS: Record<string, Record<Role, 'r' | 'rw' | 'none'>> = {
  // 模块名        superadmin    admin       staff
  tenants:      { superadmin: 'rw', admin: 'none', staff: 'none' },   // 平台租户管理仅超管
  members:      { superadmin: 'rw', admin: 'rw',   staff: 'r'    },   // 会员台账（identity 模块复用）
  billing:      { superadmin: 'rw', admin: 'rw',   staff: 'none' },   // 会费金额对工作人员保密
  activities:   { superadmin: 'rw', admin: 'rw',   staff: 'rw'    },
  portal:       { superadmin: 'rw', admin: 'rw',   staff: 'r'    },
  notifications:{ superadmin: 'rw', admin: 'rw',   staff: 'r'    },
  org:          { superadmin: 'rw', admin: 'rw',   staff: 'r'    },
  marketplace:  { superadmin: 'rw', admin: 'rw',   staff: 'rw'    },
  dashboard:    { superadmin: 'rw', admin: 'rw',   staff: 'none' },
  ai:           { superadmin: 'rw', admin: 'rw',   staff: 'r'    },
};

export type ModuleName = keyof typeof PERMISSIONS;

/** 提取 route 模块名：/api/xxx/... → xxx */
function moduleOf(path: string): string {
  const m = path.match(/^\/api\/([a-z-]+)/);
  return m ? m[1] : '';
}

/** RBAC 中间件：按矩阵检查当前角色对该模块的读/写权限 */
export function requirePermission(write: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ctx = req.tenantContext as TenantContext | undefined;
    if (!ctx) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const moduleName = moduleOf(req.originalUrl.split('?')[0]) || moduleOf(req.baseUrl);
    const rule = PERMISSIONS[moduleName]?.[ctx.role];
    const allowed = rule === 'rw' || (write ? false : rule === 'r');
    if (!allowed) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    next();
  };
}
