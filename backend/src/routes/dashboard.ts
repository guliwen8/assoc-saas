import { Router, type Request, type Response } from 'express';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 数据看板 API（dashboard 模块，模块名 dashboard）。
 * 矩阵：superadmin/admin 读写，staff 不可见（403）。
 * 聚合数据全部来自 identity/billing/notifications 已落库数据，只读。
 */
export function dashboardRouter(db: DB): Router {
  const r = Router();

  // 总览：会员/收缴/通知核心指标
  r.get('/overview', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);

    const members = await db.prepare(
      "SELECT COUNT(*) AS total, COUNT(CASE WHEN created_at >= to_char(date_trunc('month', now() AT TIME ZONE 'UTC'), 'YYYY-MM-DD') THEN 1 END) AS new_this_month FROM members WHERE tenant_id = ? AND status = 'active'"
    ).get(tenantId) as { total: number; new_this_month: number };

    const bills = await db.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status != 'void' THEN amount END), 0) AS receivable,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN amount END), 0) AS received,
         COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count
       FROM bills WHERE tenant_id = ?`
    ).get(tenantId) as { receivable: number; received: number; pending_count: number };

    const notifications = await db.prepare(
      "SELECT COUNT(*) AS sent_this_month FROM notification_logs WHERE tenant_id = ? AND created_at >= to_char(date_trunc('month', now() AT TIME ZONE 'UTC'), 'YYYY-MM-DD')"
    ).get(tenantId) as { sent_this_month: number };

    const rate = bills.receivable > 0 ? Math.round((bills.received / bills.receivable) * 100) : null;

    res.json({
      members,
      billing: { ...bills, rate_percent: rate },
      notifications,
    });
  });

  // 趋势：近 6 个月会员增长与缴费金额按月聚合
  r.get('/trend', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);

    // 6 个月首日列表（YYYY-MM-01）
    const months: string[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(d.toISOString().slice(0, 10));
    }

    const memberRows = await db.prepare(
      `SELECT to_char(created_at::timestamp, 'YYYY-MM') AS ym, COUNT(*) AS c FROM members
       WHERE tenant_id = ? AND status != 'removed' GROUP BY ym`
    ).all(tenantId) as Array<{ ym: string; c: number }>;

    const paidRows = await db.prepare(
      `SELECT to_char(paid_at::timestamp, 'YYYY-MM') AS ym, COALESCE(SUM(amount), 0) AS s FROM bills
       WHERE tenant_id = ? AND status = 'paid' AND paid_at IS NOT NULL GROUP BY ym`
    ).all(tenantId) as Array<{ ym: string; s: number }>;

    const series = months.map(m => {
      const ym = m.slice(0, 7);
      return {
        month: ym,
        new_members: memberRows.find(r => r.ym === ym)?.c ?? 0,
        paid_amount: paidRows.find(r => r.ym === ym)?.s ?? 0,
      };
    });

    res.json(series);
  });

  return r;
}
