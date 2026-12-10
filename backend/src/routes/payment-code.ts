import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 收款码模式（个人微信静态收款码 + 异步核销）
 * 挂在 /api/billing 下——权限模块名仍为 billing（staff 不可见）。
 * 流程：秘书处配置收款码 → 会员扫码付款后提交"已付款" → 秘书处核销确认 → 账单置为已缴。
 */
export function paymentCodeRouter(db: DB): Router {
  const r = Router();

  // 读取本租户收款码配置
  r.get('/payment-code', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const row = await db.prepare(
      'SELECT id, method, account_name, image_url, note, enabled, created_at FROM payment_codes WHERE tenant_id = ? AND method = ?'
    ).get(tenantId, 'static_qr') as Record<string, unknown> | undefined;
    res.json(row ?? null);
  });

  // 保存收款码配置（upsert）
  r.put('/payment-code', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { accountName, imageUrl, note } = req.body ?? {};
    if (typeof imageUrl !== 'string' || !imageUrl.trim()) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    await db.prepare(
      `INSERT INTO payment_codes (id, tenant_id, method, account_name, image_url, note, enabled)
       VALUES (?, ?, 'static_qr', ?, ?, ?, 1)
       ON CONFLICT(tenant_id, method) DO UPDATE SET
         account_name = excluded.account_name, image_url = excluded.image_url, note = excluded.note, enabled = 1`
    ).run(crypto.randomUUID(), tenantId, accountName ?? '', imageUrl.trim(), note ?? '');
    res.json({ ok: true });
  });

  // 待核销账单列表（秘书处）
  r.get('/pending-confirm', requirePermission(false), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const rows = await db.prepare(
      `SELECT b.id, b.amount, b.submitted_at, b.pay_note, m.name AS member_name, m.phone, m.company
       FROM bills b JOIN members m ON m.id = b.member_id
       WHERE b.tenant_id = ? AND b.status = 'pending' AND b.payment_state = 'submitted'
       ORDER BY b.submitted_at ASC`
    ).all(tenantId);
    res.json(rows);
  });

  // 核销确认到账
  r.post('/confirm/:billId', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare(
      `UPDATE bills SET status = 'paid', payment_state = 'confirmed', pay_method = 'qr_manual',
         paid_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z',
         confirmed_by = ?, confirmed_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z'
       WHERE id = ? AND tenant_id = ? AND status = 'pending' AND payment_state = 'submitted'`
    ).run(req.tenantContext!.userId, req.params.billId, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // 驳回（会员需重新提交或线下处理）
  r.post('/reject/:billId', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const info = await db.prepare(
      `UPDATE bills SET payment_state = 'unpaid', submitted_at = NULL, pay_note = NULL
       WHERE id = ? AND tenant_id = ? AND status = 'pending' AND payment_state = 'submitted'`
    ).run(req.params.billId, tenantId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    res.json({ ok: true });
  });

  // ===== 会员端（微信会话自证身份，走白名单）=====

  // 会员拉取本协会收款码（图片地址、收款人、提示语）
  r.get('/my/payment-code', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string } | undefined;
    if (!binding) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    const row = await db.prepare(
      'SELECT image_url, account_name, note FROM payment_codes WHERE tenant_id = ? AND method = ? AND enabled = 1'
    ).get(binding.tenant_id, 'static_qr') as { image_url: string; account_name: string; note: string } | undefined;
    if (!row) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json(row);
  });

  // 会员提交"我已付款"，等待秘书处核销
  r.post('/submit-payment/:billId', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }
    const { note } = req.body ?? {};
    const bill = await db.prepare(
      "SELECT id FROM bills WHERE id = ? AND tenant_id = ? AND member_id = ? AND status = 'pending' AND payment_state = 'unpaid'"
    ).get(req.params.billId, binding.tenant_id, binding.member_id);
    if (!bill) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    await db.prepare(
      "UPDATE bills SET payment_state = 'submitted', submitted_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z', pay_note = ? WHERE id = ?"
    ).run(note ?? null, req.params.billId);
    res.json({ ok: true });
  });

  return r;
}
