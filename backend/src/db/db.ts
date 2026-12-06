import Database from 'better-sqlite3';
import path from 'node:path';

export type DB = Database.Database;

export function openDb(dbPath?: string): DB {
  const file = dbPath ?? process.env.DB_PATH ?? path.resolve(__dirname, '../../data/assoc.db');
  const db = new Database(file);
  db.pragma('journal_mode = WAL');   // 单进程写性能，SQLite 推荐模式
  db.pragma('foreign_keys = ON');
  return db;
}
