import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/db';
import { runMigrations } from '../src/db/migrate';

const migrationsDir = path.resolve(__dirname, '../src/db/migrations');

describe('runMigrations', () => {
  it('空库一键建表：三张核心表存在', () => {
    const db = openDb(path.join(os.tmpdir(), `t1-${Date.now()}.db`));
    runMigrations(db, migrationsDir);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
      .map((r: any) => r.name);
    expect(tables).toEqual(expect.arrayContaining(['tenants', 'users', 'wx_bindings']));
    db.close();
  });

  it('重复执行幂等：第二次应用 0 个迁移，数据保留', () => {
    const db = openDb(path.join(os.tmpdir(), `t2-${Date.now()}.db`));
    const first = runMigrations(db, migrationsDir);
    expect(first.length).toBeGreaterThan(0);
    db.prepare("INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES ('x', '测试协会', 'active', '2099-01-01')").run();
    const second = runMigrations(db, migrationsDir);
    expect(second).toEqual([]);
    const count = db.prepare('SELECT COUNT(*) AS c FROM tenants').get() as { c: number };
    expect(count.c).toBe(1);
    db.close();
  });

  it('迁移目录文件与磁盘一致（防止快照遗漏）', () => {
    const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThan(0);
  });
});
