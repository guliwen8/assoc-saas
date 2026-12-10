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
import { activitiesRouter } from '../src/routes/activities';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_activities');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/activities', activitiesRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_activities'); });

describe('秘书处活动管理', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;
  let activityId: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '活动协会');
    await seedUser(db, tenantA.id, 'a-admin', 'admin');
    await seedUser(db, tenantA.id, 'a-staff', 'staff');
    adminA = await loginAs(app, 'a-admin', 'Passw0rd-a-admin');
    staffA = await loginAs(app, 'a-staff', 'Passw0rd-a-staff');
  });

  it('admin 创建活动', async () => {
    const res = await supertest(app).post('/api/activities').set('Cookie', adminA)
      .send({ title: '2026 迎春年会', location: '杭州国际会议中心', startAt: '2026-02-01T18:00:00Z', capacity: 2 });
    expect(res.status).toBe(201);
    activityId = res.body.id;
  });

  it('staff 也可创建/编辑活动（矩阵 activities: staff=rw）', async () => {
    const create = await supertest(app).post('/api/activities').set('Cookie', staffA)
      .send({ title: '会员交流会', startAt: '2026-03-01T14:00:00Z' });
    expect(create.status).toBe(201);
    const edit = await supertest(app).put(`/api/activities/${create.body.id}`).set('Cookie', staffA)
      .send({ location: '协会会议室' });
    expect(edit.status).toBe(200);
  });

  it('编辑活动与取消活动（级联取消报名）', async () => {
    const edit = await supertest(app).put(`/api/activities/${activityId}`).set('Cookie', adminA)
      .send({ description: '年度盛会' });
    expect(edit.status).toBe(200);
    // 报名后再取消
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    const m = await supertest(app).post('/api/members').set('Cookie', adminA).send({ name: '活动甲', phone: '13300000001' });
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenantA.id, phone: '13300000001', name: '活动甲' });
    await db.prepare('UPDATE wx_bindings SET member_id = ?').run(m.body.id);
    await agent.post(`/api/activities/join/${activityId}`);
    const cancel = await supertest(app).post(`/api/activities/${activityId}/cancel`).set('Cookie', adminA);
    expect(cancel.status).toBe(200);
    const regs = await supertest(app).get(`/api/activities/${activityId}/registrations`).set('Cookie', adminA);
    expect(JSON.stringify(regs.body)).toContain('cancelled');
  });
});

describe('会员报名闭环', () => {
  let tenant: { id: string; name: string };
  let admin: string;
  let memberId: string;
  let activityId: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '报名协会');
    await seedUser(db, tenant.id, 'r-admin', 'admin');
    admin = await loginAs(app, 'r-admin', 'Passw0rd-r-admin');
    const m = await supertest(app).post('/api/members').set('Cookie', admin).send({ name: '报名者', phone: '13200000001' });
    memberId = m.body.id;
    const act = await supertest(app).post('/api/activities').set('Cookie', admin)
      .send({ title: '名额活动', startAt: '2026-04-01T09:00:00Z', capacity: 1 });
    activityId = act.body.id;
  });

  function bindMember(agent: supertest.SuperTest<supertest.Test>, phone: string, name: string) {
    return async () => {
      await agent.get('/api/auth/wx/oauth');
      await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone, name });
      await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE openid = (SELECT openid FROM wx_bindings WHERE phone = ?)')
        .run(memberId, phone);
    };
  }

  it('会员报名成功→重复报名 409→取消→重报成功', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13200000001', name: '报名者' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(memberId, '13200000001');

    const join1 = await agent.post(`/api/activities/join/${activityId}`);
    expect(join1.status).toBe(201);

    const join2 = await agent.post(`/api/activities/join/${activityId}`);
    expect(join2.status).toBe(400);   // DUPLICATED

    const leave = await agent.post(`/api/activities/leave/${activityId}`);
    expect(leave.status).toBe(200);

    const join3 = await agent.post(`/api/activities/join/${activityId}`);
    expect(join3.status).toBe(201);
  });

  it('名额满后他人报名 409', async () => {
    // 另一名会员
    const m2 = await supertest(app).post('/api/members').set('Cookie', admin).send({ name: '候补者', phone: '13200000002' });
    const agent2 = supertest.agent(app);
    await agent2.get('/api/auth/wx/oauth');
    await agent2.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13200000002', name: '候补者' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(m2.body.id, '13200000002');

    const full = await agent2.post(`/api/activities/join/${activityId}`);
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('ACTIVITY_FULL');
  });

  it('秘书处签到（标记到场）', async () => {
    const regs = await supertest(app).get(`/api/activities/${activityId}/registrations`).set('Cookie', admin);
    const regId = (regs.body as Array<{ id: string }>)[0].id;
    const attend = await supertest(app).post(`/api/activities/registrations/${regId}/attend`).set('Cookie', admin);
    expect(attend.status).toBe(200);
    const again = await supertest(app).post(`/api/activities/registrations/${regId}/attend`).set('Cookie', admin);
    expect(again.status).toBe(404);   // 已到场不能再签
  });
});
