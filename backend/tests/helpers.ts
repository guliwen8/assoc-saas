import supertest from 'supertest';
import crypto from 'node:crypto';
import type { Express } from 'express';
import { hashPassword } from '../src/lib/password';
import type { DB } from '../src/db/db';

export interface TestTenant { id: string; name: string; }
export interface TestUser { id: string; username: string; password: string; tenantId: string | null; role: string; }

/** 种一个协会租户 */
export function seedTenant(db: DB, name: string, expiresAt = '2099-01-01T00:00:00Z'): TestTenant {
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES (?, ?, ?, ?)')
    .run(id, name, 'active', expiresAt);
  return { id, name };
}

/** 种一个用户 */
export function seedUser(db: DB, tenantId: string | null, username: string, role: 'superadmin' | 'admin' | 'staff', displayName = username): TestUser {
  const id = crypto.randomUUID();
  const password = 'Passw0rd-' + username;
  db.prepare('INSERT INTO users (id, tenant_id, username, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?, ?)')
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
  const res = await supertest(app).post('/api/admin/tenants').set('Cookie', cookie).send({ name });
  if (res.status !== 201) throw new Error(`create tenant failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Record<string, unknown>;
}
