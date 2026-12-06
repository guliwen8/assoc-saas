import 'dotenv/config';
import express from 'express';
import session from 'express-session';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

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

app.listen(PORT, () => {
  console.log(`backend listening on :${PORT}`);
});

export default app;
