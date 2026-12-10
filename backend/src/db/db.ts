import pg from 'pg';

// PG 的 bigint(COUNT)与 numeric(SUM)默认返回字符串，统一解析为 number，
// 保持与原 SQLite 行为一致（业务代码直接做数值比较/运算）
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));   // int8
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));   // numeric

/**
 * PostgreSQL 连接层（替代原 better-sqlite3）。
 *
 * 统一约定：
 *  - 业务 SQL 沿用 ? 占位符，prepare() 内部自动转为 $1..$n（避免 152 处手工改写出错）
 *  - 新代码也可直接用 query/run（$n 风格，原样透传）
 *  - 时间戳列保持 TEXT，存 ISO8601 UTC（to_char(now() AT TIME ZONE 'UTC', ...)）
 *  - 事务用 tx(async fn)，fn 内读写走同一连接，抛错自动回滚
 *  - 测试通过 schema 隔离（search_path），每个测试文件独享一个 schema
 */
export interface Statement {
  get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]>;
  /** 写操作，返回 { changes } 以兼容原 info.changes 判断 */
  run(...params: unknown[]): Promise<{ changes: number }>;
}

export interface DB {
  /** sqlite 风格入口：? 占位符自动编号，get/all/run 均为异步 */
  prepare(sql: string): Statement;
  /** pg 原生风格：$n 占位符，返回行数组 */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** pg 原生风格：$n 占位符，返回影响行数 */
  run(sql: string, params?: unknown[]): Promise<number>;
  /** 异步事务：fn 内所有读写走同一连接，抛错自动回滚 */
  tx<T>(fn: (tx: DB) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

/** 把 ? 占位符按出现顺序转为 $1..$n（SQL 字符串字面量中的 ? 不受影响：本项目 SQL 无此类用法） */
function numberPlaceholders(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

/** 单连接 DB 实现；managed=true 表示处于事务内（禁止再开事务/end） */
function makeDb(client: pg.PoolClient | pg.Pool, managed: boolean): DB {
  const raw = (sql: string, params?: unknown[]) =>
    client.query(sql, params && params.length ? params : undefined);

  const db: DB = {
    prepare(sql: string): Statement {
      const text = numberPlaceholders(sql);
      return {
        async get<T>(...params: unknown[]): Promise<T | undefined> {
          const r = await raw(text, params);
          return (r.rows[0] ?? undefined) as T | undefined;
        },
        async all<T>(...params: unknown[]): Promise<T[]> {
          const r = await raw(text, params);
          return r.rows as T[];
        },
        async run(...params: unknown[]): Promise<{ changes: number }> {
          const r = await raw(text, params);
          return { changes: r.rowCount ?? 0 };
        },
      };
    },
    async query<T>(sql: string, params?: unknown[]): Promise<T[]> {
      const r = await raw(sql, params);
      return r.rows as T[];
    },
    async run(sql: string, params?: unknown[]): Promise<number> {
      const r = await raw(sql, params);
      return r.rowCount ?? 0;
    },
    async tx<T>(fn: (tx: DB) => Promise<T>): Promise<T> {
      if (managed) throw new Error('NESTED_TX_NOT_SUPPORTED');
      const c = await (client as pg.Pool).connect();
      try {
        await c.query('BEGIN');
        const tdb = makeDb(c, true);
        const out = await fn(tdb);
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    },
    async end(): Promise<void> {
      if (managed) throw new Error('CANNOT_END_TX_CLIENT');
      await (client as pg.Pool).end();
    },
  };
  return db;
}

/** 生产/开发入口：从 DATABASE_URL 建 Pool；schema 可选（测试注入 search_path） */
export function openDb(databaseUrl?: string, schema?: string): DB {
  const url = databaseUrl ?? process.env.DATABASE_URL ?? 'postgres://localhost:5432/assoc_saas';
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  if (schema) {
    // 每个连接设置 search_path，测试隔离用（schema 名仅由测试代码注入，固定可信）
    pool.on('connect', (c: pg.PoolClient) => {
      c.query(`SET search_path TO ${schema}`);
    });
  }
  return makeDb(pool, false);
}
