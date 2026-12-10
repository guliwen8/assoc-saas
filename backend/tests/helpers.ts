import supertest from 'supertest';
import crypto from 'node:crypto';
import type { Express } from 'express';
import { hashPassword } from '../src/lib/password';
import { openDb, type DB } from '../src/db/db';

export interface TestTenant { id: string; name: string; }
export interface TestUser { id: string; username: string; password: string; tenantId: string | null; role: string; }

/**
 * PG 测试库工厂：每个测试文件独享一个 schema（search_path 隔离）。
 * 需要环境变量 DATABASE_URL 指向测试库。
 * 用法：beforeAll(async () => { db = await createTestDb('t_xxx'); ... });
 * afterAll(async () => { await dropTestDb(db, 't_xxx'); });
 */
export async function createTestDb(schema: string): Promise<DB> {
  const db = openDb(process.env.DATABASE_URL, schema);
  // 先清残留（上次运行可能未清理），再重建，保证测试幂等
  await db.run(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await db.run(`CREATE SCHEMA ${schema}`);
  const { runMigrations } = await import('../src/db/migrate');
  await runMigrations(db);
  return db;
}

export async function dropTestDb(db: DB, schema: string): Promise<void> {
  await db.run(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await db.end();
}

/** 种一个协会租户 */
export async function seedTenant(db: DB, name: string, expiresAt = '2099-01-01T00:00:00Z'): Promise<TestTenant> {
  const id = crypto.randomUUID();
  await db.prepare('INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES (?, ?, ?, ?)')
    .run(id, name, 'active', expiresAt);
  return { id, name };
}

/** 种一个用户 */
export async function seedUser(db: DB, tenantId: string | null, username: string, role: 'superadmin' | 'admin' | 'staff', displayName = username): Promise<TestUser> {
  const id = crypto.randomUUID();
  const password = 'Passw0rd-' + username;
  await db.prepare('INSERT INTO users (id, tenant_id, username, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, tenantId, username, hashPassword(password), role, displayName);
  return { id, username, password, tenantId, role };
}

/** 登录拿 session cookie */
export async function loginAs(app: Express, username: string, password: string): Promise<string> {
  const res = await supertest(app).post('/api/auth/login').send({ username, password });
  if (res.status !== 200) throw new Error(`login failed: ${username} -> ${res.status} ${JSON.stringify(res.body)}`);
  return res.headers['set-cookie'][0].split(';')[0];
}

/** 通过 API 建协会（超管） */
export async function apiCreateTenant(app: Express, cookie: string, name: string): Promise<Record<string, unknown>> {
  const res = await supertest(app).post('/api/tenants').set('Cookie', cookie).send({ name });
  if (res.status !== 201) throw new Error(`create tenant failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Record<string, unknown>;
}
