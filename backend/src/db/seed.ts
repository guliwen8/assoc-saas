import crypto from 'node:crypto';
import { hashPassword } from '../lib/password';
import type { DB } from './db';

/** 幂等种子：确保平台超管存在（用户名 super，密码取环境变量或默认 dev 密码） */
export async function seedSuperAdmin(db: DB): Promise<void> {
  const existing = await db.prepare("SELECT id FROM users WHERE role = 'superadmin' LIMIT 1").get();
  if (existing) return;
  const password = process.env.SUPER_ADMIN_PASSWORD ?? 'assoc-admin-2026';
  await db.prepare(
    'INSERT INTO users (id, tenant_id, username, password_hash, role, display_name) VALUES (?, NULL, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), 'super', hashPassword(password), 'superadmin', '平台超管');
}
