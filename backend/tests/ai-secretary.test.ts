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
import { aiRouter } from '../src/routes/ai';
import { bridgeRouter } from '../src/routes/bridge';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;
const BRIDGE_TOKEN = 'test-bridge-token';

beforeAll(async () => {
  process.env.BRIDGE_TOKEN = BRIDGE_TOKEN;
  delete process.env.LLM_API_KEY; // 强制 mock LLM
  db = await createTestDb('t_ai');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/members', membersRouter(db));
  a.use('/api/billing', billingRouter(db));
  a.use('/api/ai', aiRouter(db));
  a.use('/api/bridge', bridgeRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_ai'); });

describe('AI 秘书配置与桥接', () => {
  let tenant: { id: string; name: string };
  let admin: string;
  let memberId: string;

  beforeAll(async () => {
    tenant = await seedTenant(db, 'AI协会');
    await seedUser(db, tenant.id, 'ai-admin', 'admin');
    admin = await loginAs(app, 'ai-admin', 'Passw0rd-ai-admin');
    const m = await supertest(app).post('/api/members').set('Cookie', admin).send({ name: '群会员甲', phone: '13910000001' });
    memberId = m.body.id;
    await supertest(app).put('/api/ai/config').set('Cookie', admin)
      .send({ enabled: true, persona: '我是协会秘书小蜜。' });
  });

  it('配置读取：开关与人格生效', async () => {
    const read = await supertest(app).get('/api/ai/config').set('Cookie', admin);
    expect(read.status).toBe(200);
    expect(read.body.enabled).toBe(true);
    expect(read.body.persona).toContain('小蜜');
  });

  it('staff 只读：可看配置不可写', async () => {
    await seedUser(db, tenant.id, 'ai-staff', 'staff');
    const staffCookie = await loginAs(app, 'ai-staff', 'Passw0rd-ai-staff');
    const read = await supertest(app).get('/api/ai/config').set('Cookie', staffCookie);
    expect(read.status).toBe(200);
    const write = await supertest(app).put('/api/ai/config').set('Cookie', staffCookie)
      .send({ enabled: false, persona: 'x' });
    expect(write.status).toBe(403);
  });

  it('桥接无 token 401；未绑定群 GROUP_NOT_BOUND', async () => {
    const noToken = await supertest(app).post('/api/bridge/message')
      .send({ groupId: 'g1', speaker: '张三', text: '你好' });
    expect(noToken.status).toBe(401);
    const unbound = await supertest(app).post('/api/bridge/message').set('x-bridge-token', BRIDGE_TOKEN)
      .send({ groupId: 'g-none', speaker: '张三', text: '你好' });
    expect(unbound.status).toBe(200);
    expect(unbound.body.detail).toBe('GROUP_NOT_BOUND');
  });

  it('绑定群后：群消息触发指令查询（欠费名单走真实数据）', async () => {
    // 造一条待缴账单供查询
    const fee = await supertest(app).post('/api/billing/fee-items').set('Cookie', admin)
      .send({ name: '2026 会费', year: 2026, amountRegular: 50000, amountDirector: 100000, amountVice: 200000 });
    const feeItemId = fee.body.id;
    await supertest(app).post('/api/billing/bills/generate').set('Cookie', admin).send({ feeItemId });

    // 绑定群
    const bind = await supertest(app).post('/api/ai/bindings').set('Cookie', admin)
      .send({ groupId: 'g-main', groupName: '协会一群', source: 'personal' });
    expect(bind.status).toBe(201);

    // 群消息：欠费名单指令
    const msg = await supertest(app).post('/api/bridge/message').set('x-bridge-token', BRIDGE_TOKEN)
      .send({ groupId: 'g-main', groupName: '协会一群', speaker: '张会员', text: '帮我查一下欠费名单' });
    expect(msg.status).toBe(200);
    expect(msg.body.reply).toContain('欠费');
    expect(msg.body.reply).toContain((50000 / 100).toFixed(2));   // 500.00 元

    // 会话记录已落库
    const convCount = await db.prepare("SELECT COUNT(*) AS c FROM ai_conversations WHERE group_id = 'g-main'").get() as { c: number };
    expect(convCount.c).toBeGreaterThanOrEqual(2);   // inbound + outbound
  });

  it('普通聊天走 mock LLM 生成回答', async () => {
    const msg = await supertest(app).post('/api/bridge/message').set('x-bridge-token', BRIDGE_TOKEN)
      .send({ groupId: 'g-main', speaker: '李会员', text: '你好呀' });
    expect(msg.status).toBe(200);
    expect(msg.body.reply).toContain('mock');
  });

  it('主动播报落记录；限频后 429', async () => {
    // 前 10 条成功
    for (let i = 0; i < 10; i++) {
      const r = await supertest(app).post('/api/bridge/broadcast').set('x-bridge-token', BRIDGE_TOKEN)
        .send({ groupId: 'g-main', content: `活动提醒 ${i}` });
      expect(r.status).toBe(200);
    }
    // 第 11 条被限频
    const over = await supertest(app).post('/api/bridge/broadcast').set('x-bridge-token', BRIDGE_TOKEN)
      .send({ groupId: 'g-main', content: '超出限频' });
    expect(over.status).toBe(429);
  });

  it('解绑群后再来消息返回 GROUP_NOT_BOUND', async () => {
    const unbind = await supertest(app).delete('/api/ai/bindings/g-main').set('Cookie', admin);
    expect(unbind.status).toBe(200);
    const msg = await supertest(app).post('/api/bridge/message').set('x-bridge-token', BRIDGE_TOKEN)
      .send({ groupId: 'g-main', speaker: '张三', text: '你好' });
    expect(msg.body.detail).toBe('GROUP_NOT_BOUND');
  });
});
