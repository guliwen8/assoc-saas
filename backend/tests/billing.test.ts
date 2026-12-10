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
import { billingRouter } from '../src/routes/billing';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_billing');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: wxSessionCookie() }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/billing', billingRouter(db));
  app = a;
});

function wxSessionCookie(): object {
  return { httpOnly: true };
}

afterAll(async () => { await dropTestDb(db, 't_billing'); });

describe('费项与账单（秘书处）', () => {
  let tenant: { id: string; name: string };
  let admin: string;
  let staff: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '收费协会');
    await seedUser(db, tenant.id, 'b-admin', 'admin');
    await seedUser(db, tenant.id, 'b-staff', 'staff');
    admin = await loginAs(app, 'b-admin', 'Passw0rd-b-admin');
    staff = await loginAs(app, 'b-staff', 'Passw0rd-b-staff');
  });

  it('创建费项（分为单位）', async () => {
    const res = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 年度会费', year: 2026, amountRegular: 50000, amountDirector: 100000, amountVice: 200000 });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
  });

  it('重复费项返回 409', async () => {
    const res = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 年度会费', year: 2026, amountRegular: 50000, amountDirector: 100000, amountVice: 200000 });
    expect(res.status).toBe(409);
  });

  it('staff 读 billing 一律 403（矩阵 billing: staff=none）', async () => {
    const read = await supertest(app).get('/api/billing/bills').set('Cookie', staff);
    expect(read.status).toBe(403);
    const stats = await supertest(app).get('/api/billing/stats').set('Cookie', staff);
    expect(stats.status).toBe(403);
  });

  it('批量生成账单（按会员等级分档）并按费项查询', async () => {
    // 先造两个会员
    await supertest(app).post('/api/members').set('Cookie', admin).send({ name: '普通甲', phone: '13700000001', level: 'regular' });
    await supertest(app).post('/api/members').set('Cookie', admin).send({ name: '理事乙', phone: '13700000002', level: 'director' });
    const feeItems = await supertest(app).get('/api/billing/fee-items').set('Cookie', admin);
    const feeItemId = (feeItems.body as Array<{ id: string }>)[0].id;
    const gen = await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin)
      .send({ feeItemId });
    expect(gen.status).toBe(201);
    expect((gen.body as { created: number }).created).toBe(2);
    const bills = await supertest(app).get(`/api/billing/bills?feeItemId=${feeItemId}`).set('Cookie', admin);
    const rows = bills.body as Array<{ member_name: string; amount: number }>;
    expect(rows.length).toBe(2);
    // 理事 1000 元 = 100000 分
    const directorBill = rows.find(r => r.member_name === '理事乙');
    expect(directorBill?.amount).toBe(100000);
  });
});

describe('会员端支付（mock 模式闭环）', () => {
  let tenant: { id: string; name: string };
  let admin: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '支付协会');
    await seedUser(db, tenant.id, 'pay-admin', 'admin');
    admin = await loginAs(app, 'pay-admin', 'Passw0rd-pay-admin');
  });

  it('会员绑定→被录会员→查账单→模拟支付→已缴→统计更新', async () => {
    // 秘书处录会员
    const m = await supertest(app).post('/api/members').set('Cookie', admin)
      .send({ name: '支付测试', phone: '13600000001' });
    const memberId = (m.body as { id: string }).id;

    // 会员微信端绑定（同手机号才认得出，这里直接绑定 relation 通过审批的简化：直接落 wx_bindings）
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13600000001', name: '支付测试' });
    // 将绑定关联到会员档案（模拟审批通过时的关联动作）
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE openid = (SELECT openid FROM wx_bindings WHERE phone = ? LIMIT 1)')
      .run(memberId, '13600000001');

    // 建费项+账单
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 会费', year: 2026, amountRegular: 30000, amountDirector: 60000, amountVice: 120000 });
    const feeItemId = (fee.body as { id: string }).id;
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin).send({ feeItemId });

    // 会员查我的账单
    const my = await agent.get('/api/billing/my-bills');
    expect(my.status).toBe(200);
    const bill = (my.body as Array<{ id: string; status: string; amount: number }>)[0];
    expect(bill.status).toBe('pending');
    expect(bill.amount).toBe(30000);

    // 模拟支付
    const pay = await agent.post(`/api/billing/pay/${bill.id}`);
    expect(pay.status).toBe(200);
    expect((pay.body as { method: string }).method).toBe('mock');

    // 已缴状态
    const myAfter = await agent.get('/api/billing/my-bills');
    const paid = (myAfter.body as Array<{ id: string; status: string }>).find(b => b.id === bill.id);
    expect(paid?.status).toBe('paid');

    // 秘书处统计更新
    const stats = await supertest(app).get('/api/billing/stats').set('Cookie', admin);
    expect((stats.body as { received: number }).received).toBe(30000);
    expect((stats.body as { paid_count: number }).paid_count).toBe(1);
  });

  it('他人账单不能代付（隔离）', async () => {
    const other = supertest.agent(app);
    await other.get('/api/auth/wx/oauth');
    await other.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13600000002', name: '路人' });
    const bills = await supertest(app).get('/api/billing/bills').set('Cookie', admin);
    const someBill = (bills.body as Array<{ id: string }>)[0];
    const pay = await other.post(`/api/billing/pay/${someBill.id}`);
    expect([403, 404]).toContain(pay.status);
  });
});
