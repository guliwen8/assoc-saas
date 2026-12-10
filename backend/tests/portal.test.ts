import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import session from 'express-session';
import { createTestDb, dropTestDb, type DB } from './helpers';
import { runMigrations } from '../src/db/migrate';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { requireTenantContext } from '../src/middleware/tenant';
import { portalRouter } from '../src/routes/portal';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;

beforeAll(async () => {
  db = await createTestDb('t_portal');
  runMigrations(db);
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/portal', portalRouter(db));
  app = a;
});

afterAll(async () => { await dropTestDb(db, 't_portal'); });

describe('门户内容管理', () => {
  let tenantA: { id: string; name: string };
  let adminA: string;
  let staffA: string;
  let postId: string;

  beforeAll(async () => {
    tenantA = await seedTenant(db, '门户协会');
    await seedUser(db, tenantA.id, 'p-admin', 'admin');
    await seedUser(db, tenantA.id, 'p-staff', 'staff');
    adminA = await loginAs(app, 'p-admin', 'Passw0rd-p-admin');
    staffA = await loginAs(app, 'p-staff', 'Passw0rd-p-staff');
  });

  it('保存并读取协会简介', async () => {
    const save = await supertest(app).put('/api/portal/profile').set('Cookie', adminA)
      .send({ intro: '杭州市电商协会简介…', contact: '0571-88888888' });
    expect(save.status).toBe(200);
    const read = await supertest(app).get('/api/portal/profile').set('Cookie', adminA);
    expect(read.body.intro).toContain('电商协会');
  });

  it('发布动态与置顶公告，公告排前', async () => {
    const post = await supertest(app).post('/api/portal/posts').set('Cookie', adminA)
      .send({ title: '协会动态一', content: '内容A', kind: 'post' });
    expect(post.status).toBe(201);
    postId = post.body.id;

    const notice = await supertest(app).post('/api/portal/posts').set('Cookie', adminA)
      .send({ title: '重要公告', content: '内容B', kind: 'notice', pinned: true });
    expect(notice.status).toBe(201);

    const list = await supertest(app).get('/api/portal/posts').set('Cookie', adminA);
    const rows = list.body as Array<{ title: string; kind: string }>;
    expect(rows[0].kind).toBe('notice');   // 置顶公告在前
  });

  it('staff 只读：可看不可写', async () => {
    const read = await supertest(app).get('/api/portal/posts').set('Cookie', staffA);
    expect(read.status).toBe(200);
    const write = await supertest(app).post('/api/portal/posts').set('Cookie', staffA)
      .send({ title: 'x', content: 'y' });
    expect(write.status).toBe(403);
  });

  it('删除文章', async () => {
    const del = await supertest(app).delete(`/api/portal/posts/${postId}`).set('Cookie', adminA);
    expect(del.status).toBe(200);
  });
});

describe('公开浏览（白名单，无需登录）', () => {
  let tenantB: { id: string; name: string };
  let adminB: string;

  beforeAll(async () => {
    tenantB = await seedTenant(db, '公开协会');
    await seedUser(db, tenantB.id, 'pb-admin', 'admin');
    adminB = await loginAs(app, 'pb-admin', 'Passw0rd-pb-admin');
    await supertest(app).put('/api/portal/profile').set('Cookie', adminB).send({ intro: '公开协会介绍', contact: '123' });
    await supertest(app).post('/api/portal/posts').set('Cookie', adminB).send({ title: '公开动态', content: '公开内容' });
  });

  it('未登录可浏览协会门户（按 tenantId 隔离）', async () => {
    const profile = await supertest(app).get(`/api/portal/public/profile?tenantId=${tenantB.id}`);
    expect(profile.status).toBe(200);
    expect(profile.body.intro).toContain('公开协会');

    const posts = await supertest(app).get(`/api/portal/public/posts?tenantId=${tenantB.id}`);
    expect(posts.status).toBe(200);
    expect(JSON.stringify(posts.body)).toContain('公开动态');
  });

  it('跨租户无法读到其他协会内容', async () => {
    const posts = await supertest(app).get(`/api/portal/public/posts?tenantId=${tenantB.id}`);
    expect(JSON.stringify(posts.body)).not.toContain('电商协会');
  });

  it('停用协会门户不可访问', async () => {
    await db.prepare("UPDATE tenants SET status = 'disabled' WHERE id = ?").run(tenantB.id);
    const profile = await supertest(app).get(`/api/portal/public/profile?tenantId=${tenantB.id}`);
    expect(profile.status).toBe(404);
    await db.prepare("UPDATE tenants SET status = 'active' WHERE id = ?").run(tenantB.id);
  });
});
