import crypto from 'node:crypto';
import { hashPassword } from '../lib/password';
import type { DB } from './db';

/**
 * 种子：绍兴市人工智能协会（第一个真实客户）
 * 幂等：已存在则跳过。收款码指向 public/payment-codes/shaoxing-ai-qr.png。
 */
export async function seedShaoxingAssoc(db: DB): Promise<void> {
  const TENANT_NAME = '绍兴市人工智能协会';
  const existing = await db.prepare('SELECT id FROM tenants WHERE name = ?').get(TENANT_NAME) as { id: string } | undefined;
  if (existing) return;

  const tenantId = crypto.randomUUID();
  const expires = new Date();
  expires.setFullYear(expires.getFullYear() + 1);

  const adminPwd = process.env.SHAOXING_ADMIN_PASSWORD ?? 'shaoxing-ai-2026';
  const adminUsername = 'shaoxing-admin';

  await db.tx(async (t) => {
    await t.prepare('INSERT INTO tenants (id, name, status, subscription_expires_at) VALUES (?, ?, ?, ?)')
      .run(tenantId, TENANT_NAME, 'active', expires.toISOString());

    await t.prepare(
      'INSERT INTO users (id, tenant_id, username, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), tenantId, adminUsername, hashPassword(adminPwd), 'admin', '绍兴市人工智能协会 秘书处');

    // 收款码（个人微信静态码）
    await t.prepare(
      `INSERT INTO payment_codes (id, tenant_id, method, account_name, image_url, note, enabled)
       VALUES (?, ?, 'static_qr', ?, ?, ?, 1)`
    ).run(crypto.randomUUID(), tenantId, 'Lemon(**文)', '/payment-codes/shaoxing-ai-qr.png',
      '扫码付款后请在备注中填写您的姓名和手机号，秘书处核对后核销。');

    // 费项：2026 年度会费（分）
    await t.prepare(
      `INSERT INTO fee_items (id, tenant_id, name, year, amount_regular, amount_director, amount_vice, status)
       VALUES (?, ?, '2026 年度会费', 2026, 50000, 100000, 200000, 'active')`
    ).run(crypto.randomUUID(), tenantId);
  });

  console.log(`[seed] 绍兴市人工智能协会 已创建：管理员 ${adminUsername} / ${adminPwd}`);
}

/** 追加演示数据：会员 + 账单（幂等：按姓名判断是否已存在） */
export async function seedShaoxingDemoData(db: DB): Promise<void> {
  const tenant = await db.prepare("SELECT id FROM tenants WHERE name = '绍兴市人工智能协会'").get() as { id: string } | undefined;
  if (!tenant) return;
  const tenantId = tenant.id;

  const demoMembers = [
    { name: '陈建国', phone: '13857500001', company: '绍兴信达智能科技有限公司', title: '总经理', level: 'vice_president' },
    { name: '王丽华', phone: '13857500002', company: '绍兴云图数据有限公司', title: '董事长', level: 'director' },
    { name: '张明', phone: '13857500003', company: '绍兴智算网络科技有限公司', title: '技术总监', level: 'regular' },
    { name: '李慧', phone: '13857500004', company: '绍兴未来机器人有限公司', title: '运营经理', level: 'regular' },
  ];

  const hasMembers = await db.prepare('SELECT COUNT(*) AS c FROM members WHERE tenant_id = ?').get(tenantId) as { c: number };
  if (hasMembers.c > 0) return;

  const feeItem = await db.prepare("SELECT id, amount_regular, amount_director, amount_vice FROM fee_items WHERE tenant_id = ? AND year = 2026")
    .get(tenantId) as { id: string; amount_regular: number; amount_director: number; amount_vice: number } | undefined;
  if (!feeItem) return;

  await db.tx(async (t) => {
    for (const m of demoMembers) {
      const memberId = crypto.randomUUID();
      await t.prepare(
        "INSERT INTO members (id, tenant_id, name, phone, company, title, level, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')"
      ).run(memberId, tenantId, m.name, m.phone, m.company, m.title, m.level);

      const amount = m.level === 'vice_president' ? feeItem.amount_vice
        : m.level === 'director' ? feeItem.amount_director : feeItem.amount_regular;
      await t.prepare(
        "INSERT INTO bills (id, tenant_id, fee_item_id, member_id, amount, status, payment_state) VALUES (?, ?, ?, ?, ?, 'pending', 'unpaid')"
      ).run(crypto.randomUUID(), tenantId, feeItem.id, memberId, amount);
    }

    // 一条已缴账单（王丽华已付），让收缴率非零
    const paid = await t.prepare(
      "SELECT id FROM bills WHERE tenant_id = ? AND status = 'pending' ORDER BY created_at LIMIT 1"
    ).get(tenantId) as { id: string } | undefined;
    if (paid) {
      await t.prepare(
        `UPDATE bills SET status = 'paid', payment_state = 'confirmed', pay_method = 'qr_manual',
           paid_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z',
           confirmed_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z'
         WHERE id = ?`
      ).run(paid.id);
    }

    // 一条待核销账单（张明已扫码付款待确认）
    const submitted = await t.prepare(
      "SELECT id FROM bills WHERE tenant_id = ? AND status = 'pending' ORDER BY created_at LIMIT 1 OFFSET 1"
    ).get(tenantId) as { id: string } | undefined;
    if (submitted) {
      await t.prepare(
        "UPDATE bills SET payment_state = 'submitted', submitted_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'), pay_note = '已微信转账 500 元' WHERE id = ?"
      ).run(submitted.id);
    }
  });
  console.log('[seed] 绍兴市人工智能协会 演示数据已生成（4 名会员、4 张账单）');
}
