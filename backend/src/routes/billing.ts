import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import { sendNotification } from '../lib/notify';
import type { DB } from '../db/db';

/**
 * 会费收缴 API（billing 模块，模块名 billing）。
 * 矩阵：superadmin/admin 读写，staff 完全不可见（403）。
 * 金额一律以"分"为单位的整数。
 */
export function billingRouter(db: DB): Router {
  const r = Router();

  // ============ 费项 ============

  // 费项列表
  r.get('/fee-items', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      'SELECT id, name, year, amount_regular, amount_director, amount_vice, status, auto_renew, created_at FROM fee_items WHERE tenant_id = ? ORDER BY year DESC, created_at DESC'
    ).all(tenantId);
    res.json(rows);
  });

  // 创建费项
  r.post('/fee-items', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { name, year, amountRegular, amountDirector, amountVice, autoRenew } = req.body ?? {};
    if (
      typeof name !== 'string' || !name.trim() ||
      !Number.isInteger(year) ||
      !Number.isInteger(amountRegular) || amountRegular <= 0 ||
      !Number.isInteger(amountDirector) || amountDirector <= 0 ||
      !Number.isInteger(amountVice) || amountVice <= 0
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const id = crypto.randomUUID();
    try {
      await db.prepare(
        "INSERT INTO fee_items (id, tenant_id, name, year, amount_regular, amount_director, amount_vice, status, auto_renew) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)"
      ).run(id, tenantId, name.trim(), year, amountRegular, amountDirector, amountVice, autoRenew ? 1 : 0);
    } catch {
      res.status(409).json({ error: 'VALIDATION_ERROR', detail: 'FEE_ITEM_DUPLICATED' });
      return;
    }
    res.status(201).json({ id });
  });

  // 生成本年度账单：按 auto_renew 费项滚动 + 幂等补账单（秘书处手动触发）
  r.post('/auto-generate/run', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const year = new Date().getFullYear();
    const { processTenantForYear } = await import('../lib/auto-billing');
    const r = await processTenantForYear(db, tenantId, year);
    res.json({ year, ...r });
  });

  // ============ 账单 ============

  // 账单列表（可按费项/状态过滤）
  r.get('/bills', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { feeItemId, status } = req.query as { feeItemId?: string; status?: string };
    let sql = `SELECT b.id, b.amount, b.status, b.paid_at, b.pay_method, m.name AS member_name, m.level, f.name AS fee_item_name
               FROM bills b
               JOIN members m ON m.id = b.member_id
               JOIN fee_items f ON f.id = b.fee_item_id
               WHERE b.tenant_id = ?`;
    const params: unknown[] = [tenantId];
    if (feeItemId) { sql += ' AND b.fee_item_id = ?'; params.push(feeItemId); }
    if (status) { sql += ' AND b.status = ?'; params.push(status); }
    sql += ' ORDER BY b.created_at DESC';
    res.json(await db.prepare(sql).all(...params));
  });

  // 批量生成账单：按费项给所有 active 会员按等级生成
  r.post('/bills/generate', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { feeItemId } = req.body ?? {};
    if (typeof feeItemId !== 'string' || !feeItemId) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const feeItem = await db.prepare('SELECT * FROM fee_items WHERE id = ? AND tenant_id = ? AND status = ?')
      .get(feeItemId, tenantId, 'active') as
      | { id: string; amount_regular: number; amount_director: number; amount_vice: number }
      | undefined;
    if (!feeItem) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const members = await db.prepare("SELECT id, level FROM members WHERE tenant_id = ? AND status = 'active'").all(tenantId) as
      Array<{ id: string; level: string }>;
    let created = 0;
    await db.tx(async (t) => {
      for (const m of members) {
        const amount =
          m.level === 'vice_president' ? feeItem.amount_vice :
          m.level === 'director' ? feeItem.amount_director :
          feeItem.amount_regular;
        const info = await t.prepare(
          "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status) VALUES (?, ?, ?, ?, ?, 'pending')"
        ).run(crypto.randomUUID(), tenantId, feeItemId, m.id, amount);
        if (info.changes > 0) created++;
      }
    });
    res.status(201).json({ created });
  });

  // 作废账单
  r.post('/bills/:id/void', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare("UPDATE bills SET status = 'void' WHERE id = ? AND tenant_id = ? AND status = 'pending'")
      .run(req.params.id, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // ============ 支付 ============

  // 会员端：我的账单（微信会话自证身份，不走租户上下文与 RBAC）
  r.get('/my-bills', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null }
      | undefined;
    if (!binding || !binding.member_id) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const rows = await db.prepare(
      `SELECT b.id, b.amount, b.status, f.name AS fee_item_name, f.year AS due_year
       FROM bills b JOIN fee_items f ON f.id = b.fee_item_id
       WHERE b.tenant_id = ? AND b.member_id = ? AND b.status IN ('pending','paid')
       ORDER BY b.created_at DESC`
    ).all(binding.tenant_id, binding.member_id);
    res.json(rows);
  });

  // 发起支付：mock 模式直接落账；生产模式返回微信 JSAPI 下单参数（联调时实现）
  // 独立路径 /pay/:billId：会员端走微信会话自证身份（白名单内，不走 RBAC）
  r.post('/pay/:billId', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null }
      | undefined;
    if (!binding || !binding.member_id) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    const bill = await db.prepare("SELECT * FROM bills WHERE id = ? AND tenant_id = ? AND member_id = ? AND status = 'pending'")
      .get(req.params.billId, binding.tenant_id, binding.member_id) as { id: string; amount: number } | undefined;
    if (!bill) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    if (process.env.WX_MOCK === '1' || !process.env.WXPAY_MCHID) {
      // 开发/测试：模拟支付成功
      await db.prepare("UPDATE bills SET status = 'paid', paid_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z', pay_method = 'mock' WHERE id = ?")
        .run(bill.id);
      res.json({ ok: true, method: 'mock' });
      return;
    }
    // 生产模式：微信支付 JSAPI 下单（v3 接口，商户证书/密钥走 .env；联调阶段实现并验签）
    // TODO(生产联调): POST /v3/pay/transactions/jsapi → prepay_id → 前端 wx.chooseWXPay
    res.status(501).json({ error: 'NOT_IMPLEMENTED', detail: 'WXPAY_PRODUCTION_PENDING' });
  });

  // ============ 催缴与统计 ============

  // 催缴：对待缴账单调用 notifications 发送催缴通知。
  // 频控：同一账单 7 天内已催过则跳过（按 dunning_notices 最近一次 sent_at 判断），
  // 防止秘书处反复点击造成对会员的重复打扰。
  r.post('/dunning/run', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const DUNNING_COOLDOWN_DAYS = 7;
    const pending = await db.prepare(
      `SELECT b.id, b.amount, m.name AS member_name, m.phone, wb.openid,
              (SELECT MAX(d.sent_at) FROM dunning_notices d WHERE d.bill_id = b.id) AS last_dunned_at
       FROM bills b
       JOIN members m ON m.id = b.member_id
       LEFT JOIN wx_bindings wb ON wb.member_id = m.id AND wb.tenant_id = b.tenant_id
       WHERE b.tenant_id = ? AND b.status = 'pending'`
    ).all(tenantId) as Array<{ id: string; amount: number; member_name: string; openid?: string; last_dunned_at: string | null }>;

    const cooldownMs = DUNNING_COOLDOWN_DAYS * 24 * 3600 * 1000;
    const now = Date.now();
    const eligible = pending.filter(b =>
      !b.last_dunned_at || now - new Date(b.last_dunned_at).getTime() >= cooldownMs
    );

    let sent = 0;
    for (const b of eligible) {
      const result = await sendNotification(db, {
        tenantId,
        scene: 'dunning',
        receiverOpenid: b.openid,
        variables: { name: b.member_name, amount: (b.amount / 100).toFixed(2) },
      });
      if (result.ok) {
        sent++;
        // 同步留催缴记录表（对账审计 + 频控依据）
        await db.prepare("INSERT INTO dunning_notices (id, tenant_id, bill_id, channel) VALUES (?, ?, ?, ?)")
          .run(crypto.randomUUID(), tenantId, b.id, result.channel);
      }
    }
    res.json({ sent, total: pending.length, skippedByCooldown: pending.length - eligible.length });
  });

  // 收缴统计：应收/实收/欠收
  r.get('/stats', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const row = await db.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status != 'void' THEN amount END), 0) AS receivable,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN amount END), 0) AS received,
         COALESCE(SUM(CASE WHEN status = 'pending' THEN amount END), 0) AS outstanding,
         COUNT(CASE WHEN status = 'paid' THEN 1 END) AS paid_count,
         COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending_count
       FROM bills WHERE tenant_id = ?`
    ).get(tenantId) as Record<string, number>;
    res.json(row);
  });

  return r;
}
