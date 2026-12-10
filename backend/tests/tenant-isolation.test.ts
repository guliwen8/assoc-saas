import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, type DB } from './helpers';
import { runMigrations } from '../src/db/migrate';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { requireTenantContext } from '../src/middleware/tenant';
import { tenantsRouter, demoMembersRouter } from '../src/routes/admin/tenants';
import { PERMISSIONS } from '../src/middleware/rbac';
import { seedTenant, seedUser, loginAs, apiCreateTenant } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_isolation');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/tenants', tenantsRouter(db));
  a.use('/api/members', demoMembersRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_isolation'); });

describe('租户隔离（安全关卡）', () => {
  let tenantA: { id: string; name: string };
  let tenantB: { id: string; name: string };
  let adminA: string;
  let adminB: string;
  let superCookie: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '协会A');
    tenantB = await seedTenant(db, '协会B');
    await seedUser(db, tenantA.id, 'admin-a', 'admin');
    await seedUser(db, tenantB.id, 'admin-b', 'admin');
    adminA = await loginAs(app, 'admin-a', 'Passw0rd-admin-a');
    adminB = await loginAs(app, 'admin-b', 'Passw0rd-admin-b');
    superCookie = await loginAs(app, 'super', 'assoc-admin-2026');
  });

  it('A 协会管理员只能看到本协会成员，看不到 B 协会', async () => {
    const res = await supertest(app).get('/api/members').set('Cookie', adminA);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('admin-b');
  });

  it('B 协会管理员也看不到 A 协会数据（对称验证）', async () => {
    const res = await supertest(app).get('/api/members').set('Cookie', adminB);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('admin-a');
  });

  it('未登录访问业务接口一律 401', async () => {
    const res = await supertest(app).get('/api/members');
    expect(res.status).toBe(401);
  });

  it('停用租户后已有 session 也被实时拦截 TENANT_DISABLED', async () => {
    await db.prepare("UPDATE tenants SET status = 'disabled' WHERE id = ?").run(tenantB.id);
    const res = await supertest(app).get('/api/members').set('Cookie', adminB);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('TENANT_DISABLED');
    await db.prepare("UPDATE tenants SET status = 'active' WHERE id = ?").run(tenantB.id);
    const resAgain = await supertest(app).get('/api/members').set('Cookie', adminB);
    expect(resAgain.status).toBe(200);
  });

  it('过期租户已有 session 被实时拦截 TENANT_EXPIRED', async () => {
    await db.prepare("UPDATE tenants SET subscription_expires_at = '2020-01-01T00:00:00Z' WHERE id = ?").run(tenantB.id);
    const res = await supertest(app).get('/api/members').set('Cookie', adminB);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('TENANT_EXPIRED');
  });

  it('超管可创建租户并拿到初始管理员密码（完整流程）', async () => {
    const created = await apiCreateTenant(app, superCookie, '新建协会C');
    expect((created as any).initialAdminPassword).toBeTruthy();
    const login = await supertest(app).post('/api/auth/login').send({
      username: (created as any).initialAdminUsername,
      password: (created as any).initialAdminPassword,
    });
    expect(login.status).toBe(200);
    expect(login.body.role).toBe('admin');
  });
});

describe('角色权限矩阵（全组合）', () => {
  let staffCookie: string;
  let adminCookie: string;
  let superCookie: string;

  beforeAll(async () => {
    const t = await seedTenant(db, '矩阵协会');
    await seedUser(db, t.id, 'staff-m', 'staff');
    await seedUser(db, t.id, 'admin-m', 'admin');
    staffCookie = await loginAs(app, 'staff-m', 'Passw0rd-staff-m');
    adminCookie = await loginAs(app, 'admin-m', 'Passw0rd-admin-m');
    superCookie = await loginAs(app, 'super', 'assoc-admin-2026');
  });

  const cases: Array<{ module: string; path: string; write: boolean }> = [
    { module: 'tenants', path: '/api/tenants', write: true },
    { module: 'members', path: '/api/members', write: false },
  ];

  for (const c of cases) {
    for (const write of [false, true]) {
      const action = write ? '写' : '读';
      const matrixRow = PERMISSIONS[c.module];
      const okStatus = write ? 201 : 200;   // 写操作成功返回 201（创建）

      it(`staff ${action} ${c.module} 按矩阵判定`, async () => {
        const expected = matrixRow.staff === 'rw' || (!write && matrixRow.staff === 'r');
        const req = supertest(app)[write ? 'post' : 'get'](c.path).set('Cookie', staffCookie);
        const res = await (write ? req.send({ name: 'x', years: 1 }) : req);
        expect(res.status).toBe(expected ? okStatus : 403);
      });

      it(`admin ${action} ${c.module} 按矩阵判定`, async () => {
        const expected = matrixRow.admin === 'rw' || (!write && matrixRow.admin === 'r');
        const req = supertest(app)[write ? 'post' : 'get'](c.path).set('Cookie', adminCookie);
        const res = await (write ? req.send({ name: 'x', years: 1 }) : req);
        expect(res.status).toBe(expected ? okStatus : 403);
      });

      it(`superadmin ${action} ${c.module} 按矩阵判定`, async () => {
        const expected = matrixRow.superadmin === 'rw' || (!write && matrixRow.superadmin === 'r');
        const req = supertest(app)[write ? 'post' : 'get'](c.path).set('Cookie', superCookie);
        const res = await (write ? req.send({ name: 'x', years: 1 }) : req);
        expect(res.status).toBe(expected ? okStatus : 403);
      });
    }
  }
});
