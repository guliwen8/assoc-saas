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
import { tenantsRouter } from '../src/routes/admin/tenants';
import { membersRouter } from '../src/routes/members';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_identity');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/tenants', tenantsRouter(db));
  a.use('/api/members', membersRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_identity'); });

describe('会员 CRUD', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '会员协会A');
    await seedUser(db, tenantA.id, 'm-admin', 'admin');
    await seedUser(db, tenantA.id, 'm-staff', 'staff');
    adminA = await loginAs(app, 'm-admin', 'Passw0rd-m-admin');
    staffA = await loginAs(app, 'm-staff', 'Passw0rd-m-staff');
  });

  it('admin 可新增会员，staff 只读（写 403）', async () => {
    const created = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '张三', phone: '13800001111', company: '甲公司', title: '总经理' });
    expect(created.status).toBe(201);

    const staffWrite = await supertest(app).post('/api/members').set('Cookie', staffA)
      .send({ name: '李四', phone: '13800002222' });
    expect(staffWrite.status).toBe(403);

    const staffRead = await supertest(app).get('/api/members').set('Cookie', staffA);
    expect(staffRead.status).toBe(200);
    expect(JSON.stringify(staffRead.body)).toContain('张三');
  });

  it('租户内手机号重复返回 409', async () => {
    const res = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '王五', phone: '13800001111' });
    expect(res.status).toBe(409);
  });

  it('修改等级与软删除', async () => {
    const created = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '赵六', phone: '13800003333' });
    const id = (created.body as { id: string }).id;
    const up = await supertest(app).put(`/api/members/${id}`).set('Cookie', adminA)
      .send({ level: 'director' });
    expect(up.status).toBe(200);
    const del = await supertest(app).delete(`/api/members/${id}`).set('Cookie', adminA);
    expect(del.status).toBe(200);
    const list = await supertest(app).get('/api/members').set('Cookie', adminA);
    expect(JSON.stringify(list.body)).not.toContain('赵六');
  });

  it('B 协会管理员看不到 A 协会会员（隔离复验）', async () => {
    const tenantB = await seedTenant(db, '会员协会B');
    await seedUser(db, tenantB.id, 'mb-admin', 'admin');
    const adminB = await loginAs(app, 'mb-admin', 'Passw0rd-mb-admin');
    const res = await supertest(app).get('/api/members').set('Cookie', adminB);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('张三');
  });
});

describe('入会申请闭环（微信端提交 → 秘书处审批）', () => {
  let tenant: { id: string; name: string };
  let adminCookie: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '入会协会');
    await seedUser(db, tenant.id, 'apply-admin', 'admin');
    adminCookie = await loginAs(app, 'apply-admin', 'Passw0rd-apply-admin');
  });

  it('微信端提交申请 → 审批通过 → 会员档案生成且 wx_bindings 关联', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');   // 种微信会话 openid
    // 先绑定到协会（真实流程：会员先绑定再申请）
    const bind = await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13900004444', name: '钱会员' });
    expect(bind.status).toBe(201);
    const apply = await agent.post('/api/auth/wx/apply')
      .send({ tenantId: tenant.id, name: '钱会员', phone: '13900004444', company: '乙公司', title: '董事长' });
    expect(apply.status).toBe(201);
    const appId = (apply.body as { id: string }).id;

    // 秘书处看到 pending 申请
    const list = await supertest(app).get('/api/members/applications').set('Cookie', adminCookie);
    expect(JSON.stringify(list.body)).toContain('钱会员');

    // 审批通过
    const approve = await supertest(app).post(`/api/members/applications/${appId}/approve`).set('Cookie', adminCookie);
    expect(approve.status).toBe(200);
    const memberId = (approve.body as { memberId: string }).memberId;
    expect(memberId).toBeTruthy();

    // 会员档案存在，且微信绑定已关联 member_id
    const members = await supertest(app).get('/api/members').set('Cookie', adminCookie);
    expect(JSON.stringify(members.body)).toContain('钱会员');
    const bindingRow = await db.prepare('SELECT member_id FROM wx_bindings WHERE member_id = ?').get(memberId);
    expect(bindingRow).toBeTruthy();
  });

  it('驳回流程', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    const apply = await agent.post('/api/auth/wx/apply')
      .send({ tenantId: tenant.id, name: '孙申请', phone: '13900005555' });
    const appId = (apply.body as { id: string }).id;
    const reject = await supertest(app).post(`/api/members/applications/${appId}/reject`).set('Cookie', adminCookie);
    expect(reject.status).toBe(200);
  });

  it('重复审批返回 404', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    const apply = await agent.post('/api/auth/wx/apply')
      .send({ tenantId: tenant.id, name: '周重复', phone: '13900006666' });
    const appId = (apply.body as { id: string }).id;
    await supertest(app).post(`/api/members/applications/${appId}/approve`).set('Cookie', adminCookie);
    const again = await supertest(app).post(`/api/members/applications/${appId}/approve`).set('Cookie', adminCookie);
    expect(again.status).toBe(404);
  });
});
