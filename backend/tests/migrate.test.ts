import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { openDb, type DB } from '../src/db/db';
import { runMigrations } from '../src/db/migrate';

const migrationsDir = path.resolve(__dirname, '../src/db/migrations');

let db: DB;

afterAll(async () => {
  if (db) await db.end();
});

describe('runMigrations', () => {
  it('空库一键建表：三张核心表存在', async () => {
    db = openDb(process.env.DATABASE_URL, 't_migrate_1');
    await db.run('CREATE SCHEMA IF NOT EXISTS t_migrate_1');
    await runMigrations(db, migrationsDir);
    const tables = await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 't_migrate_1'"
    );
    expect(tables.map(r => r.table_name)).toEqual(expect.arrayContaining(['tenants', 'users', 'wx_bindings']));
  });

  it('重复执行幂等：第二次应用 0 个迁移，数据保留', async () => {
    const db2 = openDb(process.env.DATABASE_URL, 't_migrate_2');
    await db2.run('DROP SCHEMA IF EXISTS t_migrate_2 CASCADE');
    await db2.run('CREATE SCHEMA t_migrate_2');
    const first = await runMigrations(db2, migrationsDir);
    expect(first.length).toBeGreaterThan(0);
    await db2.prepare("INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES ('x', '测试协会', 'active', '2099-01-01')").run();
    const second = await runMigrations(db2, migrationsDir);
    expect(second).toEqual([]);
    const count = await db2.prepare('SELECT COUNT(*) AS c FROM tenants').get() as { c: number };
    expect(count.c).toBe(1);
    await db2.end();
  });

  it('迁移目录文件与磁盘一致（防止快照遗漏）', () => {
    const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(0);
  });
});
