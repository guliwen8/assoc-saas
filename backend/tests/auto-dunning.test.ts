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
import type { Express } from 'express';

/**
 * 自动催缴集成测试（7 天频控）：
 * - 首次催缴：待缴账单收到通知，skippedByCooldown=0
 * - 7 天内重复催缴：被频控跳过（sent=0，skippedByCooldown>0）
 * - 已缴账单不催；租户隔离由 SQL 的 tenant_id 过滤保证
 */

let app: Express;
let db: DB;
let tenantA: { id: string; name: string };
let adminA: string;

beforeAll(async () => {
  db = await createTestDb('t_dunning');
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

  tenantA = await seedTenant(db, '催缴协会');
  await seedUser(db, tenantA.id, 'dn-admin', 'admin');
  adminA = await loginAs(app, 'dn-admin', 'Passw0rd-dn-admin');
}, 30000);

afterAll(async () => {
  await dropTestDb(db, 't_dunning');
});

describe('自动催缴（7 天频控）', () => {
  let feeId: string;
  let memberId: string;
  let billPendingId: string;

  beforeAll(async () => {
    // 种：费项 + 两名会员（各一张账单：待缴 / 已缴；bills 对费项+会员唯一）
    feeId = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO fee_items (id, tenant_id, name, year, amount_regular, amount_director, amount_vice, status) VALUES (?, ?, '2026 会费', 2026, 50000, 100000, 200000, 'active')"
    ).run(feeId, tenantA.id);

    const m1 = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '催缴会员', phone: '13844445555' });
    memberId = m1.body.id;
    const m2 = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '已缴会员', phone: '13844446666' });

    billPendingId = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status) VALUES (?, ?, ?, ?, ?, 'pending')"
    ).run(billPendingId, tenantA.id, feeId, memberId, 50000);
    await db.prepare(
      "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status) VALUES (?, ?, ?, ?, ?, 'paid')"
    ).run(crypto.randomUUID(), tenantA.id, feeId, m2.body.id, 50000);
  });

  it('首次催缴：只催待缴账单，已缴不催', async () => {
    const r = await supertest(app).post('/api/billing/dunning/run').set('Cookie', adminA);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(1);        // 只有 1 张待缴
    expect(r.body.sent).toBe(1);
    expect(r.body.skippedByCooldown).toBe(0);
  });

  it('7 天内重复催缴被频控跳过', async () => {
    const r = await supertest(app).post('/api/billing/dunning/run').set('Cookie', adminA);
    expect(r.status).toBe(200);
    expect(r.body.sent).toBe(0);
    expect(r.body.skippedByCooldown).toBe(1);
  });

  it('催缴记录已落 dunning_notices（审计与频控依据）', async () => {
    const row = await db.prepare(
      'SELECT COUNT(*) AS c FROM dunning_notices WHERE tenant_id = ? AND bill_id = ?'
    ).get(tenantA.id, billPendingId) as { c: number };
    expect(row.c).toBe(1);
  });
});
