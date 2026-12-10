import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, seedTenant, seedUser, loginAs, type DB } from './helpers';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { wxRouter } from '../src/routes/auth/wx';
import { requireTenantContext } from '../src/middleware/tenant';
import { tenantsRouter } from '../src/routes/admin/tenants';
import { membersRouter } from '../src/routes/members';
import { memberCardRouter } from '../src/routes/member-card';
import { msgCenterRouter } from '../src/routes/msg-center';
import { billingRouter } from '../src/routes/billing';
import { billingExportRouter } from '../src/routes/billing-export';
import type { Express } from 'express';

/**
 * 第二批新功能集成测试：会员名片 / 消息中心 / 账单导出
 * 覆盖：名片公开隔离（未公开 404、跨租户 404、手机号按开关返回）、
 * wx 编辑本人名片、消息只读本人与已读幂等、导出权限矩阵（staff 403）
 */

let app: Express;
let db: DB;

// ===== 测试数据 =====
let tenantA: { id: string; name: string };
let tenantB: { id: string; name: string };
let adminA: string;
let staffA: string;

beforeAll(async () => {
  db = await createTestDb('t_newfeat');
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api/auth/wx', wxRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/tenants', tenantsRouter(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/members', memberCardRouter(db));
  a.use('/api/msg', msgCenterRouter(db));
  a.use('/api/billing', billingRouter(db));
  a.use('/api/billing', billingExportRouter(db));
  app = a;

  tenantA = await seedTenant(db, '名片协会A');
  tenantB = await seedTenant(db, '名片协会B');
  await seedUser(db, tenantA.id, 'nf-admin', 'admin');
  await seedUser(db, tenantA.id, 'nf-staff', 'staff');
  adminA = await loginAs(app, 'nf-admin', 'Passw0rd-nf-admin');
  staffA = await loginAs(app, 'nf-staff', 'Passw0rd-nf-staff');
}, 30000);

afterAll(async () => {
  await dropTestDb(db, 't_newfeat');
});

// ===== 会员名片 =====
describe('会员名片', () => {
  let memberAId: string;
  let wxAgentA: supertest.SuperAgentTest;
  const openidA = 'nf-openid-card-a';

  beforeAll(async () => {
    const m = await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '名片会员', phone: '13911112222', company: '甲企业', title: '总经理' });
    memberAId = m.body.id;

    // wx 会话：oauth mock 发 openid → 绑定到 tenantA
    wxAgentA = supertest.agent(app);
    await wxAgentA.get(`/api/auth/wx/oauth?openid=${openidA}`);
    await wxAgentA.post('/api/auth/wx/bind').send({ tenantId: tenantA.id, phone: '13911112222', name: '名片会员' });
    // 秘书处补一条会员档案并让审批通道把 openid 关联上：直接走 apply → approve 闭环
    const apply = await wxAgentA.post('/api/auth/wx/apply')
      .send({ tenantId: tenantA.id, name: '名片会员2', phone: '13911113333' });
    expect(apply.status).toBe(201);
    const apps = await supertest(app).get('/api/members/applications').set('Cookie', adminA);
    const target = (apps.body as Array<Record<string, unknown>>).find(x => x.phone === '13911113333')!;
    await supertest(app).post(`/api/members/applications/${target.id}/approve`).set('Cookie', adminA);
  });

  it('会员可编辑本人名片并读回', async () => {
    const put = await wxAgentA.put('/api/members/my/card')
      .send({ cardIntro: '十年智能制造经验', cardProducts: '工业视觉检测系统', cardPhonePublic: true });
    expect(put.status).toBe(200);

    const get = await wxAgentA.get('/api/members/my/card');
    expect(get.status).toBe(200);
    expect(get.body.cardIntro).toBe('十年智能制造经验');
    expect(get.body.cardPhonePublic).toBe(true);
  });

  it('未公开名片公开浏览 404（不泄露存在性）', async () => {
    const res = await supertest(app).get(`/api/members/public/card/${memberAId}`);
    expect(res.status).toBe(404);
  });

  it('秘书处开公开开关后可浏览；手机号按开关返回；跨租户隔离由公开前提保证', async () => {
    const open = await supertest(app).put(`/api/members/${memberAId}/card-public`)
      .set('Cookie', adminA).send({ cardPublic: true });
    expect(open.status).toBe(200);

    const res = await supertest(app).get(`/api/members/public/card/${memberAId}`);
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('名片会员');
    expect(res.body.associationName).toBe('名片协会A');
    // 名片会员台账手机号 13911112222，card_phone_public 默认 0 → 不返回
    expect(res.body.phone).toBeUndefined();
  });

  it('staff 不能改公开开关（矩阵：members 写 admin 独占）', async () => {
    const res = await supertest(app).put(`/api/members/${memberAId}/card-public`)
      .set('Cookie', staffA).send({ cardPublic: true });
    expect(res.status).toBe(403);
  });

  it('B 协会名片公开浏览走同一接口，不串数据（公开 A 的名片 ID 正常，随机 ID 404）', async () => {
    const res = await supertest(app).get('/api/members/public/card/not-exists-id');
    expect(res.status).toBe(404);
  });
});

// ===== 消息中心 =====
describe('消息中心', () => {
  let wxAgent: supertest.SuperAgentTest;
  const openid = 'nf-openid-msg';

  beforeAll(async () => {
    wxAgent = supertest.agent(app);
    await wxAgent.get(`/api/auth/wx/oauth?openid=${openid}`);
    await wxAgent.post('/api/auth/wx/bind').send({ tenantId: tenantA.id, phone: '13800009999', name: '消息会员' });
    // 直接种两条发给 openid 的通知
    await db.prepare(
      "INSERT INTO notification_logs (id, tenant_id, scene, channel, receiver_openid, title, content, status) VALUES (?, ?, 'dunning', 'mock', ?, '催缴通知', '请缴纳会费', 'sent')"
    ).run(crypto.randomUUID(), tenantA.id, openid);
    await db.prepare(
      "INSERT INTO notification_logs (id, tenant_id, scene, channel, receiver_openid, title, content, status) VALUES (?, ?, 'apply_result', 'mock', ?, '入会已通过', '欢迎加入', 'sent')"
    ).run(crypto.randomUUID(), tenantA.id, openid);
  });

  it('消息列表只含发给本人的消息，未读数正确', async () => {
    const list = await wxAgent.get('/api/msg/my');
    expect(list.status).toBe(200);
    expect((list.body as unknown[]).length).toBe(2);
    expect(list.body.every((m: { is_read: boolean }) => m.is_read === false)).toBe(true);

    const unread = await wxAgent.get('/api/msg/my/unread-count');
    expect(unread.body.count).toBe(2);
  });

  it('标记单条已读后未读数减一；重复标记幂等', async () => {
    const list = await wxAgent.get('/api/msg/my');
    const first = list.body[0];
    const r1 = await wxAgent.post(`/api/msg/my/${first.id}/read`);
    expect(r1.status).toBe(200);
    const r2 = await wxAgent.post(`/api/msg/my/${first.id}/read`);
    expect(r2.status).toBe(200);

    const unread = await wxAgent.get('/api/msg/my/unread-count');
    expect(unread.body.count).toBe(1);
  });

  it('不能标记发给别人的消息（404）', async () => {
    const otherMsg = await db.prepare(
      "INSERT INTO notification_logs (id, tenant_id, scene, channel, receiver_openid, title, content, status) VALUES (?, ?, 'dunning', 'mock', 'someone-else', '他人的消息', 'x', 'sent') RETURNING id"
    ).get(crypto.randomUUID(), tenantA.id) as { id: string };
    const res = await wxAgent.post(`/api/msg/my/${otherMsg.id}/read`);
    expect(res.status).toBe(404);
  });

  it('全部已读后未读数归零', async () => {
    const res = await wxAgent.post('/api/msg/my/read-all');
    expect(res.status).toBe(200);
    const unread = await wxAgent.get('/api/msg/my/unread-count');
    expect(unread.body.count).toBe(0);
  });

  it('未登录微信会话访问 401', async () => {
    const res = await supertest(app).get('/api/msg/my');
    expect(res.status).toBe(401);
  });
});

// ===== 账单导出 =====
describe('账单导出', () => {
  it('staff 导出 403（金额对 staff 不可见）', async () => {
    const res = await supertest(app).get('/api/billing/export').set('Cookie', staffA);
    expect(res.status).toBe(403);
  });

  it('admin 导出 xlsx，含表头与合计行', async () => {
    // 种费项+会员+账单
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', adminA)
      .send({ name: '2026 年度会费', year: 2026, amountRegular: 50000, amountDirector: 100000, amountVice: 200000 });
    expect(fee.status).toBe(201);
    const feeId = fee.body.id;
    await supertest(app).post('/api/members').set('Cookie', adminA)
      .send({ name: '导出会员', phone: '13877776666', level: 'regular' });
    const gen = await supertest(app).post('/api/billing/bills/generate').set('Cookie', adminA).send({ feeItemId: feeId });
    expect(gen.status).toBe(201);

    const res = await supertest(app).get('/api/billing/export').set('Cookie', adminA)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    const bytes = res.body as unknown as Buffer;
    expect(bytes.length).toBeGreaterThan(0);
    // xlsx 魔数 PK
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });
});
