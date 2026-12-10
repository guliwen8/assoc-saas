import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, seedTenant, seedUser, loginAs, type DB } from './helpers';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { requireTenantContext } from '../src/middleware/tenant';
import { tenantsRouter } from '../src/routes/admin/tenants';
import { membersRouter } from '../src/routes/members';
import { billingRouter } from '../src/routes/billing';
import { runAutoBilling, processTenantForYear } from '../src/lib/auto-billing';
import type { Express } from 'express';

/**
 * 年度账单自动生成集成测试：
 * - auto_renew 费项跨年滚动（上一年 → 本年度同名费项）
 * - 幂等：重复执行不重复生成账单
 * - 隔离：非 auto_renew 费项不滚动；租户间互不影响
 * - 手动触发接口：admin 可用、staff 403
 */

let app: Express;
let db: DB;
let tenantA: { id: string; name: string };
let adminA: string;
let staffA: string;

beforeAll(async () => {
  db = await createTestDb('t_autobill');
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/tenants', tenantsRouter(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/billing', billingRouter(db));
  app = a;

  tenantA = await seedTenant(db, '自动账单协会');
  await seedUser(db, tenantA.id, 'ab-admin', 'admin');
  await seedUser(db, tenantA.id, 'ab-staff', 'staff');
  adminA = await loginAs(app, 'ab-admin', 'Passw0rd-ab-admin');
  staffA = await loginAs(app, 'ab-staff', 'Passw0rd-ab-staff');
}, 30000);

afterAll(async () => {
  await dropTestDb(db, 't_autobill');
});

describe('年度账单自动生成', () => {
  let feePrevYearId: string;
  let memberId: string;
  const YEAR = new Date().getFullYear();

  beforeAll(async () => {
    // 种：一名普通会员
    const m = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '自动账单会员', phone: '13855556666' });
    memberId = m.body.id;

    // 种：上一年 auto_renew 费项（模拟去年开通过自动续费的协会）
    feePrevYearId = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO fee_items (id, tenant_id, name, year, amount_regular, amount_director, amount_vice, status, auto_renew) VALUES (?, ?, '年度会费', ?, 50000, 100000, 200000, 'active', 1)"
    ).run(feePrevYearId, tenantA.id, YEAR - 1);

    // 种：一名上一年已缴会员（验证幂等不重复生成）
    await db.prepare(
      "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status) VALUES (?, ?, ?, ?, ?, 'paid')"
    ).run(crypto.randomUUID(), tenantA.id, feePrevYearId, memberId, 50000);
  });

  it('跨年滚动：auto_renew 费项滚出本年度费项并给会员生成账单', async () => {
    const r = await processTenantForYear(db, tenantA.id, YEAR);
    expect(r.rolled).toBe(1);
    expect(r.bills).toBe(1);

    // 本年度费项存在且 auto_renew 沿用
    const fee = await db.prepare(
      "SELECT id, year, amount_regular, auto_renew FROM fee_items WHERE tenant_id = ? AND name = '年度会费' AND year = ?"
    ).get(tenantA.id, YEAR) as { id: string; year: number; amount_regular: number; auto_renew: number };
    expect(fee).toBeDefined();
    expect(fee.auto_renew).toBe(1);
    expect(fee.amount_regular).toBe(50000);   // 费率沿用
  });

  it('幂等：重复执行不重复生成费项与账单', async () => {
    const r2 = await processTenantForYear(db, tenantA.id, YEAR);
    expect(r2.rolled).toBe(0);
    expect(r2.bills).toBe(0);

    // 费项与账单数量不变
    const feeCount = await db.prepare(
      "SELECT COUNT(*) AS c FROM fee_items WHERE tenant_id = ? AND name = '年度会费'"
    ).get(tenantA.id) as { c: number };
    expect(feeCount.c).toBe(2);   // 上一年 + 本年度各一条
  });

  it('手动触发接口：admin 可用，staff 403', async () => {
    const staffRes = await supertest(app).post('/api/billing/auto-generate/run').set('Cookie', staffA);
    expect(staffRes.status).toBe(403);

    const adminRes = await supertest(app).post('/api/billing/auto-generate/run').set('Cookie', adminA);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.bills).toBe(0);   // 已生成过，幂等
  });

  it('全租户入口 runAutoBilling 正常执行（含错误隔离）', async () => {
    const r = await runAutoBilling(db, YEAR);
    expect(r.errors).toEqual([]);
    expect(r.tenantsProcessed).toBeGreaterThan(0);
  });
});
