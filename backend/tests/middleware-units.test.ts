import { describe, it, expect } from 'vitest';
import type { Request } from 'express';
import { tenantIdOf } from '../src/middleware/tenant';
import { requirePermission } from '../src/middleware/rbac';

describe('tenantIdOf', () => {
  it('有租户上下文时返回租户 ID', () => {
    const req = { tenantContext: { userId: 'u1', tenantId: 't1', role: 'admin', displayName: 'x' } } as unknown as Request;
    expect(tenantIdOf(req)).toBe('t1');
  });

  it('无上下文抛 NO_TENANT_CONTEXT', () => {
    expect(() => tenantIdOf({} as Request)).toThrow('NO_TENANT_CONTEXT');
  });

  it('superadmin（tenantId 为 null）抛 NO_TENANT_CONTEXT', () => {
    const req = { tenantContext: { userId: 'u2', tenantId: null, role: 'superadmin', displayName: 's' } } as unknown as Request;
    expect(() => tenantIdOf(req)).toThrow('NO_TENANT_CONTEXT');
  });
});

describe('requirePermission 无上下文路径', () => {
  const mw = requirePermission(false);

  function run(): { status: number; body: { error?: string } } {
    let status = 0; let body: { error?: string } = {};
    const res = {
      status(code: number) { status = code; return this; },
      json(b: { error?: string }) { body = b; return this; },
    };
    mw({ tenantContext: undefined } as unknown as Request, res as any, () => { /* next 不应被调用 */ });
    return { status, body };
  }

  it('无租户上下文返回 401 UNAUTHORIZED', () => {
    const { status, body } = run();
    expect(status).toBe(401);
    expect(body.error).toBe('UNAUTHORIZED');
  });
});
