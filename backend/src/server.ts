import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import path from 'node:path';
import { openDb } from './db/db';
import { runMigrations } from './db/migrate';
import { seedSuperAdmin } from './db/seed';
import { authRouter } from './routes/auth/auth';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

// 数据库：启动时迁移 + 种子（测试环境用内存库由测试注入，此处生产/开发路径）
const db = openDb(process.env.DB_PATH);
runMigrations(db);
seedSuperAdmin(db);

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET ?? 'dev-secret-change-in-env',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
  })
);

// 健康检查：无认证白名单
app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRouter(db));

app.listen(PORT, () => {
  console.log(`backend listening on :${PORT}`);
});

export default app;
