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
import { paymentCodeRouter } from '../src/routes/payment-code';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_paycode');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/billing', billingRouter(db));
  a.use('/api/billing', paymentCodeRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_paycode'); });

describe('收款码模式', () => {
  let tenant: { id: string; name: string };
  let admin: string;
  let memberId: string;
  let billId: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '收款协会');
    await seedUser(db, tenant.id, 'pc-admin', 'admin');
    admin = await loginAs(app, 'pc-admin', 'Passw0rd-pc-admin');
    const m = await supertest(app).post('/api/members').set('Cookie', admin)
      .send({ name: '付款会员', phone: '13777000001' });
    memberId = m.body.id;
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 会费', year: 2026, amountRegular: 50000, amountDirector: 100000, amountVice: 200000 });
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin).send({ feeItemId: fee.body.id });
    const bills = await supertest(app).get('/api/billing/bills').set('Cookie', admin);
    billId = bills.body[0].id;
  });

  it('秘书处保存收款码配置（upsert）', async () => {
    const save = await supertest(app).put('/api/billing/payment-code').set('Cookie', admin)
      .send({ accountName: 'Lemon(**文)', imageUrl: '/payment-codes/qr.png', note: '请备注姓名手机号' });
    expect(save.status).toBe(200);
    const read = await supertest(app).get('/api/billing/payment-code').set('Cookie', admin);
    expect(read.body.image_url).toBe('/payment-codes/qr.png');
    expect(read.body.account_name).toBe('Lemon(**文)');
  });

  it('会员端可拉到收款码', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13777000001', name: '付款会员' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(memberId, '13777000001');
    const res = await agent.get('/api/billing/my/payment-code');
    expect(res.status).toBe(200);
    expect(res.body.image_url).toBe('/payment-codes/qr.png');
    expect(res.body.note).toContain('备注');
  });

  it('会员提交已付款 → 秘书处看到待核销 → 确认到账', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13777000001', name: '付款会员' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(memberId, '13777000001');

    const submit = await agent.post(`/api/billing/submit-payment/${billId}`).send({ note: '已微信转账 500 元' });
    expect(submit.status).toBe(200);

    const pending = await supertest(app).get('/api/billing/pending-confirm').set('Cookie', admin);
    expect(pending.status).toBe(200);
    expect(JSON.stringify(pending.body)).toContain('付款会员');

    const confirm = await supertest(app).post(`/api/billing/confirm/${billId}`).set('Cookie', admin);
    expect(confirm.status).toBe(200);

    const bills = await supertest(app).get('/api/billing/bills').set('Cookie', admin);
    const bill = (bills.body as Array<{ id: string; status: string }>).find(b => b.id === billId);
    expect(bill?.status).toBe('paid');

    const stats = await supertest(app).get('/api/billing/stats').set('Cookie', admin);
    expect((stats.body as { received: number }).received).toBe(50000);
  });

  it('驳回后回到未提交状态', async () => {
    const agent = supertest.agent(app);
    await agent.get('/api/auth/wx/oauth');
    await agent.post('/api/auth/wx/bind').send({ tenantId: tenant.id, phone: '13777000001', name: '付款会员' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(memberId, '13777000001');
    // 再造一张账单用于驳回用例
    const m2 = await supertest(app).post('/api/members').set('Cookie', admin)
      .send({ name: '驳回会员', phone: '13777000002' });
    await db.prepare('UPDATE wx_bindings SET member_id = ? WHERE phone = ?').run(m2.body.id, '13777000001');
    const fee2 = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2027 会费', year: 2027, amountRegular: 60000, amountDirector: 120000, amountVice: 240000 });
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin).send({ feeItemId: fee2.body.id });
    const bills2 = await supertest(app).get('/api/billing/bills').set('Cookie', admin);
    // 取金额为 60000（驳回会员那笔）的账单
    const another = (bills2.body as Array<{ id: string; status: string; member_name: string }>)
      .find(b => b.status === 'pending' && b.member_name === '驳回会员');
    const submitRes = await agent.post(`/api/billing/submit-payment/${another!.id}`).send({ note: 'x' });
    expect(submitRes.status).toBe(200);
    const reject = await supertest(app).post(`/api/billing/reject/${another!.id}`).set('Cookie', admin);
    expect(reject.status).toBe(200);
    const pending = await supertest(app).get('/api/billing/pending-confirm').set('Cookie', admin);
    expect(JSON.stringify(pending.body)).not.toContain(another!.id);
  });
});
