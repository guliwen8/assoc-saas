import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, type DB } from './helpers';
import { runMigrations } from '../src/db/migrate';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { requireTenantContext } from '../src/middleware/tenant';
import { membersRouter } from '../src/routes/members';
import { orgRouter } from '../src/routes/org';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_org');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/org', orgRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_org'); });

describe('组织架构', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;
  let councilId: string;
  let branchId: string;
  let memberId: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '架构协会');
    await seedUser(db, tenantA.id, 'o-admin', 'admin');
    await seedUser(db, tenantA.id, 'o-staff', 'staff');
    adminA = await loginAs(app, 'o-admin', 'Passw0rd-o-admin');
    staffA = await loginAs(app, 'o-staff', 'Passw0rd-o-staff');
    const m = await supertest(app).post('/api/members').set('Cookie', adminA).send({ name: '会长张', phone: '13100000001' });
    memberId = m.body.id;
  });

  it('创建理事会单元与分会子单元', async () => {
    const council = await supertest(app).post('/api/org/units').set('Cookie', adminA)
      .send({ name: '第三届理事会', unitType: 'council' });
    expect(council.status).toBe(201);
    councilId = council.body.id;

    const branch = await supertest(app).post('/api/org/units').set('Cookie', adminA)
      .send({ name: '电商分会', parentId: councilId, unitType: 'branch' });
    expect(branch.status).toBe(201);
    branchId = branch.body.id;
  });

  it('父级不存在返回 404', async () => {
    const bad = await supertest(app).post('/api/org/units').set('Cookie', adminA)
      .send({ name: '孤儿单元', parentId: 'no-such-parent' });
    expect(bad.status).toBe(404);
  });

  it('挂接会员到理事会（任职务）', async () => {
    const attach = await supertest(app).post(`/api/org/units/${councilId}/members`).set('Cookie', adminA)
      .send({ memberId, titleInUnit: '会长' });
    expect(attach.status).toBe(201);
    const dup = await supertest(app).post(`/api/org/units/${councilId}/members`).set('Cookie', adminA)
      .send({ memberId });
    expect(dup.status).toBe(409);
  });

  it('树形读取：单元+挂接会员一次返回', async () => {
    const tree = await supertest(app).get('/api/org/tree').set('Cookie', adminA);
    expect(tree.status).toBe(200);
    expect(JSON.stringify(tree.body)).toContain('第三届理事会');
    expect(JSON.stringify(tree.body)).toContain('会长');
    expect(JSON.stringify(tree.body)).toContain('电商分会');
  });

  it('不能自为父级、不能成环', async () => {
    const self = await supertest(app).put(`/api/org/units/${councilId}`).set('Cookie', adminA)
      .send({ parentId: councilId });
    expect(self.status).toBe(400);

    // council -> branch 已是父子；把 branch 的父改成 council 下的 branch 再试环
    const cycle = await supertest(app).put(`/api/org/units/${councilId}`).set('Cookie', adminA)
      .send({ parentId: branchId });
    expect(cycle.status).toBe(400);
    expect(cycle.body.detail).toBe('CYCLE');
  });

  it('非空单元删除被拒（409），移除挂接后可删', async () => {
    const delWithMember = await supertest(app).delete(`/api/org/units/${councilId}`).set('Cookie', adminA);
    expect(delWithMember.status).toBe(409);

    // 移除挂接会员
    const tree = await supertest(app).get('/api/org/tree').set('Cookie', adminA);
    const om = (tree.body.members as Array<{ om_id: string; unit_id: string }>).find(x => x.unit_id === councilId);
    await supertest(app).delete(`/api/org/members/${om!.om_id}`).set('Cookie', adminA);

    // 还有子单元，仍拒绝
    const delWithChild = await supertest(app).delete(`/api/org/units/${councilId}`).set('Cookie', adminA);
    expect(delWithChild.status).toBe(409);

    // 删子单元后可删
    await supertest(app).delete(`/api/org/units/${branchId}`).set('Cookie', adminA);
    const delOk = await supertest(app).delete(`/api/org/units/${councilId}`).set('Cookie', adminA);
    expect(delOk.status).toBe(200);
  });

  it('staff 只读：可看树不可写', async () => {
    const read = await supertest(app).get('/api/org/tree').set('Cookie', staffA);
    expect(read.status).toBe(200);
    const write = await supertest(app).post('/api/org/units').set('Cookie', staffA).send({ name: 'x' });
    expect(write.status).toBe(403);
  });

  it('跨租户隔离：B 协会看不到 A 协会单元', async () => {
    const tenantB = await seedTenant(db, '架构协会B');
    await seedUser(db, tenantB.id, 'ob-admin', 'admin');
    const adminB = await loginAs(app, 'ob-admin', 'Passw0rd-ob-admin');
    const tree = await supertest(app).get('/api/org/tree').set('Cookie', adminB);
    expect(tree.status).toBe(200);
    expect(JSON.stringify(tree.body)).not.toContain('理事会');
  });
});
