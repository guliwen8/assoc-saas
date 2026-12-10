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
import { billingRouter } from '../src/routes/billing';
import { notificationsRouter } from '../src/routes/notifications';
import { dashboardRouter } from '../src/routes/dashboard';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_dashboard');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/billing', billingRouter(db));
  a.use('/api/notifications', notificationsRouter(db));
  a.use('/api/dashboard', dashboardRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_dashboard'); });

describe('数据看板', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '看板协会');
    await seedUser(db, tenantA.id, 'd-admin', 'admin');
    await seedUser(db, tenantA.id, 'd-staff', 'staff');
    adminA = await loginAs(app, 'd-admin', 'Passw0rd-d-admin');
    staffA = await loginAs(app, 'd-staff', 'Passw0rd-d-staff');
  });

  it('staff 访问看板一律 403（矩阵 dashboard: staff=none）', async () => {
    const overview = await supertest(app).get('/api/dashboard/overview').set('Cookie', staffA);
    expect(overview.status).toBe(403);
    const trend = await supertest(app).get('/api/dashboard/trend').set('Cookie', staffA);
    expect(trend.status).toBe(403);
  });

  it('空数据总览：收缴率为 null，各计数为 0', async () => {
    const res = await supertest(app).get('/api/dashboard/overview').set('Cookie', adminA);
    expect(res.status).toBe(200);
    expect(res.body.members.total).toBe(0);
    expect(res.body.billing.rate_percent).toBeNull();
  });

  it('造数据后总览与趋势正确（隔离复验）', async () => {
    // 会员 2 人（本月新增），费项+账单，缴一笔
    await supertest(app).post('/api/members').set('Cookie', adminA).send({ name: '看板甲', phone: '13400000001' });
    await supertest(app).post('/api/members').set('Cookie', adminA).send({ name: '看板乙', phone: '13400000002', level: 'director' });
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', adminA)
      .send({ name: '2026 会费', year: 2026, amountRegular: 20000, amountDirector: 40000, amountVice: 80000 });
    const feeItemId = (fee.body as { id: string }).id;
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', adminA).send({ feeItemId });
    // 缴第一张（普通会员 200 分？不，20000 分=200 元）
    const bills = await supertest(app).get('/api/billing/bills').set('Cookie', adminA);
    const first = (bills.body as Array<{ id: string; amount: number }>)[0];
    await db.prepare("UPDATE bills SET status = 'paid', paid_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z', pay_method = 'mock' WHERE id = ?").run(first.id);

    // B 协会再种一个会员，确保 A 看板不含 B
    const tenantB = await seedTenant(db, '看板协会B');
    await seedUser(db, tenantB.id, 'db-admin', 'admin');
    const adminB = await loginAs(app, 'db-admin', 'Passw0rd-db-admin');
    await supertest(app).post('/api/members').set('Cookie', adminB).send({ name: '别会会员', phone: '13400000009' });

    const overview = await supertest(app).get('/api/dashboard/overview').set('Cookie', adminA);
    expect(overview.status).toBe(200);
    expect(overview.body.members.total).toBe(2);
    expect(overview.body.members.new_this_month).toBe(2);
    // 应收 200+400=600 元=60000 分；实收 20000 分；收缴率 33%
    expect(overview.body.billing.receivable).toBe(60000);
    expect(overview.body.billing.received).toBe(20000);
    expect(overview.body.billing.rate_percent).toBe(33);

    // 趋势：本月新增 2、缴费 20000 分
    const trend = await supertest(app).get('/api/dashboard/trend').set('Cookie', adminA);
    expect(trend.status).toBe(200);
    const series = trend.body as Array<{ month: string; new_members: number; paid_amount: number }>;
    expect(series.length).toBe(6);
    const thisMonth = series[5];
    expect(thisMonth.new_members).toBe(2);
    expect(thisMonth.paid_amount).toBe(20000);

    // B 协会会员数不受 A 影响
    const overviewB = await supertest(app).get('/api/dashboard/overview').set('Cookie', adminB);
    expect(overviewB.body.members.total).toBe(1);
  });
});
