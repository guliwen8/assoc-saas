import { Router, type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 账单导出（billing 模块，挂 /api/billing 下）。
 * admin 可用（staff 403，金额对 staff 不可见——权限矩阵既定）。
 * 导出 xlsx：按费项或全部账单明细（会员、金额、状态、支付方式、核销时间）。
 */

const BILL_STATUS_LABEL: Record<string, string> = { pending: '待缴', paid: '已缴', void: '已作废' };
const PAY_STATE_LABEL: Record<string, string> = { unpaid: '未支付', submitted: '已付待核销', confirmed: '已核销' };

export function billingExportRouter(db: DB): Router {
  const r = Router();

  // 导出账单明细（可选 feeItemId 过滤；xlsx 文件流返回）
  r.get('/export', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const feeItemId = typeof req.query.feeItemId === 'string' ? req.query.feeItemId : null;

    const rows = feeItemId
      ? await db.prepare(
          `SELECT b.id, f.name AS fee_item_name, f.year, m.name AS member_name, m.phone, m.company, m.level,
                  b.amount, b.status, b.payment_state, b.pay_method, b.paid_at, b.confirmed_at, b.pay_note
           FROM bills b
           JOIN fee_items f ON f.id = b.fee_item_id
           JOIN members m ON m.id = b.member_id
           WHERE b.tenant_id = ? AND b.fee_item_id = ?
           ORDER BY f.year DESC, m.created_at DESC`
        ).all(tenantId, feeItemId)
      : await db.prepare(
          `SELECT b.id, f.name AS fee_item_name, f.year, m.name AS member_name, m.phone, m.company, m.level,
                  b.amount, b.status, b.payment_state, b.pay_method, b.paid_at, b.confirmed_at, b.pay_note
           FROM bills b
           JOIN fee_items f ON f.id = b.fee_item_id
           JOIN members m ON m.id = b.member_id
           WHERE b.tenant_id = ?
           ORDER BY f.year DESC, m.created_at DESC`
        ).all(tenantId);

    type Row = {
      fee_item_name: string; year: number; member_name: string; phone: string | null;
      company: string | null; level: string; amount: number; status: string;
      payment_state: string; pay_method: string | null; paid_at: string | null;
      confirmed_at: string | null; pay_note: string | null;
    };

    const data = (rows as unknown as Row[]).map(x => ({
      '费项': x.fee_item_name,
      '年度': x.year,
      '会员姓名': x.member_name,
      '手机号': x.phone ?? '',
      '企业': x.company ?? '',
      '会员等级': x.level === 'vice_president' ? '副会长' : x.level === 'director' ? '理事' : '普通会员',
      '应收(元)': (x.amount / 100).toFixed(2),
      '账单状态': BILL_STATUS_LABEL[x.status] ?? x.status,
      '支付状态': PAY_STATE_LABEL[x.payment_state] ?? x.payment_state ?? '',
      '支付方式': x.pay_method === 'wxpay' ? '微信支付' : x.pay_method === 'mock' ? '模拟支付' : x.pay_method === 'qr_manual' ? '收款码核销' : x.pay_method ?? '',
      '缴纳时间': x.paid_at ?? '',
      '核销时间': x.confirmed_at ?? '',
      '备注': x.pay_note ?? '',
    }));

    // 汇总行
    const receivable = (rows as unknown as Row[]).filter(x => x.status !== 'void').reduce((s, x) => s + x.amount, 0);
    const received = (rows as unknown as Row[]).filter(x => x.status === 'paid').reduce((s, x) => s + x.amount, 0);
    data.push({
      '费项': '合计', '年度': '' as unknown as number, '会员姓名': '', '手机号': '', '企业': '', '会员等级': '',
      '应收(元)': (receivable / 100).toFixed(2),
      '账单状态': `已收 ${(received / 100).toFixed(2)} 元`,
      '支付状态': '', '支付方式': '', '缴纳时间': '', '核销时间': '', '备注': '',
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '账单明细');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const filename = feeItemId ? `bills-${feeItemId.slice(0, 8)}.xlsx` : `bills-all-${Date.now()}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  });

  return r;
}
