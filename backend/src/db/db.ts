import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type DB = InstanceType<typeof Database>;

export function openDb(dbPath?: string): DB {
  const file = dbPath ?? process.env.DB_PATH ?? path.resolve(__dirname, '../../data/assoc.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });   // 目录不存在时自动创建
  const db = new Database(file);
  db.pragma('journal_mode = WAL');   // 单进程写性能，SQLite 推荐模式
  db.pragma('foreign_keys = ON');
  return db;
}
