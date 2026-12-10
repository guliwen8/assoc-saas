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
import { membersRouter } from '../src/routes/members';
import { marketplaceRouter } from '../src/routes/marketplace';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_marketplace');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/marketplace', marketplaceRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_marketplace'); });

describe('供需对接', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;
  let memberId: string;
  let pendingId: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '对接协会');
    await seedUser(db, tenantA.id, 'mk-admin', 'admin');
    await seedUser(db, tenantA.id, 'mk-staff', 'staff');
    adminA = await loginAs(app, 'mk-admin', 'Passw0rd-mk-admin');
    staffA = await loginAs(app, 'mk-staff', 'Passw0rd-mk-staff');
    const m = await supertest(app).post('/api/members').set('Cookie', adminA).send({ name: '商机会员', phone: '13000000001' });
    memberId = m.body.id;
  });

  it('会员发布商机 → 默认待审，公开接口不可见', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenantA.id, phone: '13000000001', name: '商机会员' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(memberId, '13000000001');

    const pub = await agent.post('/api/marketplace/publish')
      .send({ contact: '138xxxx', type: 'supply', title: '供应一批包装材料', detail: '月供 10 万件，价格优惠' });
    expect(pub.status).toBe(201);
    pendingId = pub.body.id;

    const pubList = await supertest(app).get(`/api/marketplace/public/opportunities?tenantId=${tenantA.id}`);
    expect(JSON.stringify(pubList.body)).not.toContain('包装材料');
  });

  it('秘书处审核通过后公开可见；下架后不可见', async () => {
    const approve = await supertest(app).post(`/api/marketplace/opportunities/${pendingId}/approve`).set('Cookie', adminA);
    expect(approve.status).toBe(200);

    const pubList = await supertest(app).get(`/api/marketplace/public/opportunities?tenantId=${tenantA.id}`);
    expect(JSON.stringify(pubList.body)).toContain('包装材料');

    const offline = await supertest(app).post(`/api/marketplace/opportunities/${pendingId}/offline`).set('Cookie', adminA);
    expect(offline.status).toBe(200);
    const afterOffline = await supertest(app).get(`/api/marketplace/public/opportunities?tenantId=${tenantA.id}`);
    expect(JSON.stringify(afterOffline.body)).not.toContain('包装材料');
  });

  it('秘书处代发商机直接过审', async () => {
    const res = await supertest(app).post('/api/marketplace/opportunities').set('Cookie', adminA)
      .send({ publisherName: '协会秘书处', contact: '0571-xxxx', type: 'cooperation', title: '协会展会招商', detail: '诚邀会员参与' });
    expect(res.status).toBe(201);
    const pubList = await supertest(app).get(`/api/marketplace/public/opportunities?tenantId=${tenantA.id}`);
    expect(JSON.stringify(pubList.body)).toContain('展会招商');
  });

  it('staff 可读写（矩阵 marketplace: staff=rw）', async () => {
    const read = await supertest(app).get('/api/marketplace/opportunities').set('Cookie', staffA);
    expect(read.status).toBe(200);
    const create = await supertest(app).post('/api/marketplace/opportunities').set('Cookie', staffA)
      .send({ publisherName: 'x', contact: 'y', type: 'demand', title: 't', detail: 'd' });
    expect(create.status).toBe(201);
  });

  it('企业名录：本协会会员生成，跨租户隔离', async () => {
    const dir = await supertest(app).get('/api/marketplace/directory').set('Cookie', adminA);
    expect(dir.status).toBe(200);
    expect(JSON.stringify(dir.body)).toContain('商机会员');

    const tenantB = await seedTenant(db, '对接协会B');
    await seedUser(db, tenantB.id, 'mkb-admin', 'admin');
    const adminB = await loginAs(app, 'mkb-admin', 'Passw0rd-mkb-admin');
    const dirB = await supertest(app).get('/api/marketplace/directory').set('Cookie', adminB);
    expect(JSON.stringify(dirB.body)).not.toContain('商机会员');
  });
});
