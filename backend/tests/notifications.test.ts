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
import { renderTemplate } from '../src/lib/notify';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_notify');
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
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_notify'); });

describe('模板渲染', () => {
  it('{{var}} 占位替换，未知变量按空串', () => {
    expect(renderTemplate('尊敬的{{name}}，您的会费 {{amount}} 元待缴', { name: '张三', amount: '500.00' }))
      .toBe('尊敬的张三，您的会费 500.00 元待缴');
    expect(renderTemplate('hi {{nope}}', {})).toBe('hi ');
  });
});

describe('模板管理与发送记录', () => {
  let tenant: { id: string; name: string };
  let admin: string;
  let staff: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, '通知协会');
    await seedUser(db, tenant.id, 'n-admin', 'admin');
    await seedUser(db, tenant.id, 'n-staff', 'staff');
    admin = await loginAs(app, 'n-admin', 'Passw0rd-n-admin');
    staff = await loginAs(app, 'n-staff', 'Passw0rd-n-staff');
  });

  it('创建催缴模板并测试发送（mock 通道）', async () => {
    const up = await supertest(app).post('/api/notifications/templates').set('Cookie', admin)
      .send({ scene: 'dunning', name: '会费催缴通知', content: '尊敬的{{name}}，您的会费 {{amount}} 元尚未缴纳，请及时处理。' });
    expect(up.status).toBe(201);

    const send = await supertest(app).post('/api/notifications/send').set('Cookie', admin)
      .send({ scene: 'dunning', variables: { name: '测试会员', amount: '500.00' } });
    expect(send.status).toBe(200);
    expect((send.body as { ok: boolean }).ok).toBe(true);
    expect((send.body as { channel: string }).channel).toBe('mock');

    const logs = await supertest(app).get('/api/notifications/logs').set('Cookie', admin);
    expect(logs.status).toBe(200);
    const rows = logs.body as Array<{ title: string; content: string; status: string }>;
    expect(rows[0].content).toContain('测试会员');
    expect(rows[0].status).toBe('sent');
  });

  it('模板重复提交按场景更新（upsert）', async () => {
    const again = await supertest(app).post('/api/notifications/templates').set('Cookie', admin)
      .send({ scene: 'dunning', name: '催缴通知V2', content: '新文案 {{name}}' });
    expect(again.status).toBe(201);
    const tpls = await supertest(app).get('/api/notifications/templates').set('Cookie', admin);
    const dunning = (tpls.body as Array<{ scene: string; name: string }>).filter(t => t.scene === 'dunning');
    expect(dunning.length).toBe(1);
    expect(dunning[0].name).toBe('催缴通知V2');
  });

  it('staff 只读：可看模板与记录，不可写', async () => {
    const read = await supertest(app).get('/api/notifications/templates').set('Cookie', staff);
    expect(read.status).toBe(200);
    const write = await supertest(app).post('/api/notifications/templates').set('Cookie', staff)
      .send({ scene: 'dunning', name: 'x', content: 'y' });
    expect(write.status).toBe(403);
    const send = await supertest(app).post('/api/notifications/send').set('Cookie', staff)
      .send({ scene: 'dunning', variables: {} });
    expect(send.status).toBe(403);
  });

  it('催缴真实走通知通道：待缴账单生成发送记录', async () => {
    // 建会员+费项+账单
    const m = await supertest(app).post('/api/members').set('Cookie', admin)
      .send({ name: '催缴对象', phone: '13500000001' });
    const memberId = (m.body as { id: string }).id;
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 会费', year: 2026, amountRegular: 40000, amountDirector: 80000, amountVice: 160000 });
    const feeItemId = (fee.body as { id: string }).id;
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin).send({ feeItemId });

    // 跑催缴
    const run = await supertest(app).post('/api/billing/dunning/run').set('Cookie', admin);
    expect(run.status).toBe(200);
    expect((run.body as { sent: number }).sent).toBe(1);

    // 发送记录里有催缴对象
    const logs = await supertest(app).get('/api/notifications/logs').set('Cookie', admin);
    const contents = JSON.stringify(logs.body);
    expect(contents).toContain('催缴对象');

    // dunning_notices 审计表也留痕
    const audit = await db.prepare('SELECT COUNT(*) AS c FROM dunning_notices').get() as { c: number };
    expect(audit.c).toBe(1);
  });
});
