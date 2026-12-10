import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import session from 'express-session';
import { openDb } from './db/db';
import { runMigrations } from './db/migrate';
import { seedSuperAdmin } from './db/seed';
import { seedShaoxingAssoc, seedShaoxingDemoData } from './db/seed-shaoxing';
import { runAutoBilling } from './lib/auto-billing';
import { authRouter } from './routes/auth/auth';
import { wxRouter } from './routes/auth/wx';
import { requireTenantContext } from './middleware/tenant';
import { tenantsRouter } from './routes/admin/tenants';
import { membersRouter } from './routes/members';
import { memberCardRouter } from './routes/member-card';
import { msgCenterRouter } from './routes/msg-center';
import { billingRouter } from './routes/billing';
import { paymentCodeRouter } from './routes/payment-code';
import { billingExportRouter } from './routes/billing-export';
import { notificationsRouter } from './routes/notifications';
import { dashboardRouter } from './routes/dashboard';
import { activitiesRouter } from './routes/activities';
import { activityPhotosRouter } from './routes/activity-photos';
import { portalRouter } from './routes/portal';
import { orgRouter } from './routes/org';
import { marketplaceRouter } from './routes/marketplace';
import { aiRouter } from './routes/ai';
import { bridgeRouter } from './routes/bridge';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

// 数据库：启动时迁移 + 种子（测试用内存库由测试自行注入）
const db = openDb(process.env.DATABASE_URL);

// 异步启动：迁移/种子/自动账单完成后再监听端口（PG 切换后均为异步操作）
async function startup(): Promise<void> {
  await runMigrations(db);
  await seedSuperAdmin(db);
  await seedShaoxingAssoc(db);
  await seedShaoxingDemoData(db);
  // 年度账单自动生成：跨年滚动补账单（幂等，无 auto_renew 费项时不产生数据）
  const r = await runAutoBilling(db);
  if (r.feeItemsRolled || r.billsCreated) {
    console.log(`[auto-billing] 滚出费项 ${r.feeItemsRolled} 个，新增账单 ${r.billsCreated} 张`);
  }
  if (r.errors.length) console.error('[auto-billing] 部分租户失败:', r.errors);

  app.listen(PORT, () => {
    console.log(`backend listening on :${PORT}`);
  });
}

startup().catch(e => {
  console.error('startup failed:', e);
  process.exit(1);
});

app.use('/payment-codes', express.static(path.join(__dirname, '../public/payment-codes')));
app.use('/uploads', express.static(path.join(__dirname, '../public/uploads')));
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
app.use('/api/auth/wx', wxRouter(db));

// 全局租户上下文：此后所有 /api 业务路由必须带有效租户会话
app.use('/api', requireTenantContext(db));

// 平台超管：租户管理
app.use('/api/tenants', tenantsRouter(db));
// 会员台账（identity 模块）
app.use('/api/members', membersRouter(db));
// 会员名片（identity 扩展：wx 编辑/公开浏览/秘书处开关）
app.use('/api/members', memberCardRouter(db));
// 消息中心（notifications 扩展：会员端消息列表/已读/未读数）
app.use('/api/msg', msgCenterRouter(db));
// 会费收缴（billing 模块）
app.use('/api/billing', billingRouter(db));
app.use('/api/billing', paymentCodeRouter(db));
app.use('/api/billing', billingExportRouter(db));
// 消息通知（notifications 模块）
app.use('/api/notifications', notificationsRouter(db));
// 数据看板（dashboard 模块）
app.use('/api/dashboard', dashboardRouter(db));
// 活动管理（activities 模块）
app.use('/api/activities', activitiesRouter(db));
// 活动照片墙（activities 扩展：秘书处上传/管理，公开浏览）
app.use('/api/activities', activityPhotosRouter(db));
// 协会门户（portal 模块）
app.use('/api/portal', portalRouter(db));
// 组织架构（org-structure 模块）
app.use('/api/org', orgRouter(db));
// 供需对接（marketplace 模块）
app.use('/api/marketplace', marketplaceRouter(db));
// AI 秘书（ai-secretary 模块）
app.use('/api/ai', aiRouter(db));
app.use('/api/bridge', bridgeRouter(db));

export default app;
