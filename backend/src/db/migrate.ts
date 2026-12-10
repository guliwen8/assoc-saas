import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDb, type DB } from './db';

export function uuid(): string {
  return crypto.randomUUID();
}

/**
 * 定位迁移目录：
 *  - 开发/测试：src/db/migrations
 *  - 生产构建产物：dist/db/migrations（构建时拷贝）；若缺失则回退到 src
 */
function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, 'migrations'),                                  // dist/db/migrations 或 src/db/migrations
    path.resolve(__dirname, '../../src/db/migrations'),                      // 构建产物回退到源码目录
    path.resolve(process.cwd(), 'backend/src/db/migrations'),
    path.resolve(process.cwd(), 'src/db/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.readdirSync(dir).some(f => f.endsWith('.sql'))) return dir;
  }
  throw new Error('MIGRATIONS_DIR_NOT_FOUND');
}

/** 幂等应用 migrations/ 下全部未应用的 .sql（按文件名递增排序），异步 PG 版本 */
export async function runMigrations(db: DB, migrationsDir?: string): Promise<string[]> {
  const dir = migrationsDir ?? resolveMigrationsDir();
  await db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z')
  )`);
  const appliedRows = await db.query<{ id: string }>('SELECT id FROM schema_migrations');
  const applied = new Set(appliedRows.map(r => r.id));
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await db.tx(async (t) => {
      await t.run(sql); // pg 驱动支持多语句批量执行
      await t.run('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
    });
    newlyApplied.push(file);
  }
  return newlyApplied;
}

const isMain = process.argv[1]?.endsWith('migrate.ts');
if (isMain) {
  const db = openDb();
  runMigrations(db)
    .then((done) => {
      console.log(done.length ? `已应用迁移: ${done.join(', ')}` : '无待应用迁移');
      return db.end();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
