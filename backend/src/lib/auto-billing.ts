import crypto from 'node:crypto';
import type { DB } from '../db/db';

/**
 * 年度账单自动生成（billing 扩展）。
 *
 * 机制：费项开 auto_renew 后，跨年时把上一年的费项模板滚出本年度费项
 * （费率沿用），并给所有 active 会员补本年度账单（已有账单的会员跳过，幂等）。
 *
 * 触发点：
 *  1) 服务启动时 runAutoBilling(db)——覆盖停机跨年场景
 *  2) 秘书处手动「生成本年度账单」按钮（/api/billing/auto-generate/run）
 *
 * 设计要点：
 *  - 以"上一年 auto_renew 费项"为模板，本年度同名费项已存在则直接复用（不重复建）
 *  - 账单按 (fee_item_id, member_id) 唯一约束天然幂等，重复执行只补缺
 *  - 每租户独立处理，单租户失败不影响其他租户
 */

export interface AutoBillingResult {
  tenantsProcessed: number;
  feeItemsRolled: number;      // 新滚出的本年度费项数
  billsCreated: number;        // 新增账单数
  errors: string[];
}

/** 对单个租户执行年度滚动 + 补账单；返回本租户新增账单数（0 = 无需处理） */
async function processTenant(db: DB, tenantId: string, year: number): Promise<{ rolled: number; bills: number }> {
  let rolled = 0;
  let bills = 0;

  // 1) 找上一年的 auto_renew 费项作为模板
  const templates = await db.prepare(
    "SELECT id, name, amount_regular, amount_director, amount_vice FROM fee_items WHERE tenant_id = ? AND auto_renew = 1 AND year = ? AND status = 'active'"
  ).all(tenantId, year - 1) as Array<{ id: string; name: string; amount_regular: number; amount_director: number; amount_vice: number }>;

  for (const tpl of templates) {
    // 2) 本年度同名费项已存在则复用，否则滚出（费率沿用）
    const existing = await db.prepare(
      'SELECT id FROM fee_items WHERE tenant_id = ? AND year = ? AND name = ?'
    ).get(tenantId, year, tpl.name) as { id: string } | undefined;

    let feeItemId: string;
    if (existing) {
      feeItemId = existing.id;
    } else {
      feeItemId = crypto.randomUUID();
      await db.prepare(
        "INSERT INTO fee_items (id, tenant_id, name, year, amount_regular, amount_director, amount_vice, status, auto_renew) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 1)"
      ).run(feeItemId, tenantId, tpl.name, year, tpl.amount_regular, tpl.amount_director, tpl.amount_vice);
      rolled++;
    }

    // 3) 给所有 active 会员补本年度账单（唯一约束幂等，已有则跳过）
    const members = await db.prepare(
      "SELECT id, level FROM members WHERE tenant_id = ? AND status = 'active'"
    ).all(tenantId) as Array<{ id: string; level: string }>;

    await db.tx(async (t) => {
      for (const m of members) {
        const amount =
          m.level === 'vice_president' ? tpl.amount_vice :
          m.level === 'director' ? tpl.amount_director :
          tpl.amount_regular;
        const r = await t.prepare(
          "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status) VALUES (?, ?, ?, ?, ?, 'pending') ON CONFLICT(fee_item_id, member_id) DO NOTHING"
        ).run(crypto.randomUUID(), tenantId, feeItemId, m.id, amount);
        bills += r.changes;
      }
    });
  }

  return { rolled, bills };
}

/** 单租户手动触发入口（秘书处「生成本年度账单」按钮） */
export async function processTenantForYear(db: DB, tenantId: string, year: number): Promise<{ rolled: number; bills: number }> {
  return processTenant(db, tenantId, year);
}

/** 全租户年度滚动入口：跨年自动补账单（启动钩子/手动触发共用） */
export async function runAutoBilling(db: DB, year = new Date().getFullYear()): Promise<AutoBillingResult> {
  const result: AutoBillingResult = { tenantsProcessed: 0, feeItemsRolled: 0, billsCreated: 0, errors: [] };

  const tenants = await db.prepare("SELECT id FROM tenants WHERE status = 'active'").all() as Array<{ id: string }>;
  for (const t of tenants) {
    try {
      const r = await processTenant(db, t.id, year);
      result.tenantsProcessed++;
      result.feeItemsRolled += r.rolled;
      result.billsCreated += r.bills;
    } catch (e) {
      result.errors.push(`${t.id}: ${e instanceof Error ? e.message : 'UNKNOWN'}`);
    }
  }
  return result;
}
