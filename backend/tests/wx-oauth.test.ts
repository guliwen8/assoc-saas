import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, type DB } from './helpers';
import { runMigrations } from '../src/db/migrate';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { wxRouter } from '../src/routes/auth/wx';
import { requireTenantContext } from '../src/middleware/tenant';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_wx');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_wx'); });

describe('微信 OpenID 绑定通道（mock 模式）', () => {
  let tenant: { id: string; name: string };
  let adminCookie: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '微信协会');
    await seedUser(db, tenant.id, 'wx-admin', 'admin');
    adminCookie = await loginAs(app, 'wx-admin', 'Passw0rd-wx-admin');
  });

  it('mock oauth 返回 openid 并种会话', async () => {
    const res = await supertest(app).get('/api/auth/wx/oauth');
    expect(res.status).toBe(200);
    expect(res.body.mock).toBe(true);
    expect(res.body.openid).toBeTruthy();
  });

  it('首次访问未绑定 → 绑定成功落库 → 二次访问直接识别', async () => {
    const agent = supertest.agent(app);
    const oauth = await agent.get('/api/auth/wx/oauth');
    const openid = oauth.body.openid as string;

    // 未绑定
    const st1 = await agent.get('/api/auth/wx/status');
    expect(st1.body.bound).toBe(false);

    // 绑定
    const bind = await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13800000000', name: '张会员' });
    expect(bind.status).toBe(201);

    // 二次访问识别
    const st2 = await agent.get('/api/auth/wx/status');
    expect(st2.body.bound).toBe(true);
    expect(st2.body.binding.phone).toBe('13800000000');
    expect(st2.body.binding.tenant_id).toBe(tenant.id);
    expect(openid).toBeTruthy();
  });

  it('重复绑定更新信息（upsert）而非报错', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13800000001', name: '李会员' });
    const again = await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13900000002', name: '李会员改' });
    expect(again.status).toBe(201);
    const st = await agent.get('/api/auth/wx/status');
    expect(st.body.binding.phone).toBe('13900000002');
  });

  it('绑定到不存在的租户返回 404', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    const res = await agent.post('/api/auth/wx/bind').send({ tenantId: 'no-such-tenant', phone: '138', name: 'x' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('NOT_FOUND');
  });

  it('无微信会话直接绑定返回 401', async () => {
    const res = await supertest(app).post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '138', name: 'x' });
    expect(res.status).toBe(401);
  });
});
