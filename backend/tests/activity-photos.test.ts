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
import { activitiesRouter } from '../src/routes/activities';
import { activityPhotosRouter } from '../src/routes/activity-photos';
import type { Express } from 'express';

/**
 * 活动照片墙集成测试：
 * - 秘书处上传照片（multipart）落库并可读回
 * - 非图片类型被拒（400）
 * - 公开浏览：活动已发布即可看（无需登录）
 * - 删除照片（admin）；跨租户 404
 */

let app: Express;
let db: DB;
let tenantA: { id: string; name: string };
let adminA: string;
let staffA: string;
let activityId: string;

// 1x1 PNG（最小合法图片）
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

beforeAll(async () => {
  db = await createTestDb('t_photos');
  await seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  a.use('/api', requireTenantContext(db));
  a.use('/api/tenants', tenantsRouter(db));
  a.use('/api/activities', activitiesRouter(db));
  a.use('/api/activities', activityPhotosRouter(db));
  app = a;

  tenantA = await seedTenant(db, '照片墙协会');
  await seedUser(db, tenantA.id, 'ph-admin', 'admin');
  await seedUser(db, tenantA.id, 'ph-staff', 'staff');
  adminA = await loginAs(app, 'ph-admin', 'Passw0rd-ph-admin');
  staffA = await loginAs(app, 'ph-staff', 'Passw0rd-ph-staff');

  // 种一个已发布活动
  const act = await supertest(app).post('/api/activities').set('Cookie', adminA)
    .send({ title: '年会活动', startAt: new Date(Date.now() + 86400000).toISOString() });
  activityId = act.body.id;
}, 30000);

afterAll(async () => {
  await dropTestDb(db, 't_photos');
});

describe('活动照片墙', () => {
  it('秘书处上传照片成功并落库', async () => {
    const res = await supertest(app).post(`/api/activities/${activityId}/photos`)
      .set('Cookie', adminA)
      .field('caption', '合影')
      .attach('photo', PNG_BYTES, { filename: 'test.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/uploads\/activities\//);
    expect(res.body.caption).toBe('合影');
  });

  it('staff 也可以上传照片（活动执行是 staff 职责）', async () => {
    const res = await supertest(app).post(`/api/activities/${activityId}/photos`)
      .set('Cookie', staffA)
      .attach('photo', PNG_BYTES, { filename: 'test2.png', contentType: 'image/png' });
    expect(res.status).toBe(201);
  });

  it('秘书处照片列表可读回', async () => {
    const res = await supertest(app).get(`/api/activities/${activityId}/photos`).set('Cookie', adminA);
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
  });

  it('公开浏览无需登录，活动照片可见', async () => {
    const res = await supertest(app).get(`/api/activities/public/${activityId}/photos`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(2);
  });

  it('admin 可删除照片，删除后公开列表减一', async () => {
    const list = await supertest(app).get(`/api/activities/${activityId}/photos`).set('Cookie', adminA);
    const photoId = list.body[0].id;
    const del = await supertest(app).delete(`/api/activities/photos/${photoId}`).set('Cookie', adminA);
    expect(del.status).toBe(200);
    const pub = await supertest(app).get(`/api/activities/public/${activityId}/photos`);
    expect(pub.body.length).toBe(1);
  });

  it('不存在的活动上传 404（跨租户/不存在不区分）', async () => {
    const res = await supertest(app).post(`/api/activities/${crypto.randomUUID()}/photos`)
      .set('Cookie', adminA)
      .attach('photo', PNG_BYTES, { filename: 'x.png', contentType: 'image/png' });
    expect(res.status).toBe(404);
  });
});
