import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import express from 'express';
import session from 'express-session';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, type DB } from '../src/db/db';
import { runMigrations } from '../src/db/migrate';
import { seedSuperAdmin } from '../src/db/seed';
import { authRouter } from '../src/routes/auth/auth';
import { seedTenant, seedUser, loginAs } from './helpers';
import type { Express } from 'express';

let app: Express;
let db: DB;
let dbPath: string;

beforeAll(() => {
  dbPath = path.join(os.tmpdir(), `auth-${Date.now()}.db`);
  db = openDb(dbPath);
  runMigrations(db);
  seedSuperAdmin(db);
  const a = express();
  a.use(express.json());
  a.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false, cookie: { httpOnly: true } }));
  a.use('/api/auth', authRouter(db));
  app = a;
});

afterAll(() => {
  db.close();
  try { fs.unlinkSync(dbPath); } catch { /* ignore */ }
});

describe('POST /api/auth/login', () => {
  it('超管正确密码登录成功并种 session', async () => {
    const res = await supertest(app).post('/api/auth/login').send({ username: 'super', password: 'assoc-admin-2026' });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('superadmin');
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('错误密码返回 401 INVALID_CREDENTIALS', async () => {
    const res = await supertest(app).post('/api/auth/login').send({ username: 'super', password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('INVALID_CREDENTIALS');
  });

  it('缺失字段返回 400 VALIDATION_ERROR', async () => {
    const res = await supertest(app).post('/api/auth/login').send({ username: 'super' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_ERROR');
  });

  it('到期租户成员登录被拦截 TENANT_EXPIRED', async () => {
    const t = seedTenant(db, '过期协会', '2020-01-01T00:00:00Z');
    seedUser(db, t.id, 'expired-user', 'admin');
    const res = await supertest(app).post('/api/auth/login').send({ username: 'expired-user', password: 'Passw0rd-expired-user' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('TENANT_EXPIRED');
  });

  it('停用租户成员登录被拦截 TENANT_DISABLED', async () => {
    const t = seedTenant(db, '停用协会');
    seedUser(db, t.id, 'disabled-user', 'admin');
    db.prepare("UPDATE tenants SET status = 'disabled' WHERE id = ?").run(t.id);
    const res = await supertest(app).post('/api/auth/login').send({ username: 'disabled-user', password: 'Passw0rd-disabled-user' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('TENANT_DISABLED');
  });
});

describe('GET /api/auth/me + POST /api/auth/logout', () => {
  it('登录后 me 返回当前用户，登出后 401', async () => {
    const t = seedTenant(db, '正常协会');
    seedUser(db, t.id, 'me-user', 'staff');
    const cookie = await loginAs(app, 'me-user', 'Passw0rd-me-user');
    const me = await supertest(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.username).toBe('me-user');
    expect(me.body.tenantId).toBeTruthy();
    await supertest(app).post('/api/auth/logout').set('Cookie', cookie);
    const meAfter = await supertest(app).get('/api/auth/me').set('Cookie', cookie);
    expect(meAfter.status).toBe(401);
  });
});
