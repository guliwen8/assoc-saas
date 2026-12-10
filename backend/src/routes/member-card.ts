import { Router, type Request, type Response } from 'express';
import { requirePermission } from '../middleware/rbac';
import { tenantIdOf } from '../middleware/tenant';
import type { DB } from '../db/db';

/**
 * 会员名片（identity 模块扩展，挂 /api/members 下）。
 *
 * - wx 端：会员查看/编辑本人名片（简介、产品服务、手机号公开开关）
 * - 公开浏览：名片公开（card_public=1 且会员 active）时无需登录可看，
 *   未公开/不存在 → 404（不泄露存在性）；手机号按 card_phone_public 决定是否返回
 * - 秘书处：admin 可设置 card_public 开关；staff 不可写
 */

/** 由台账行组装名片（公开字段白名单，防泄露内部字段） */
function cardOfMember(row: Record<string, unknown> | undefined, includePhone: boolean) {
  if (!row) return null;
  const card: Record<string, unknown> = {
    id: row.id,
    name: row.name,
    company: row.company,
    title: row.title,
    level: row.level,
    cardIntro: row.card_intro,
    cardProducts: row.card_products,
  };
  if (includePhone) card.phone = row.phone;
  return card;
}

export function memberCardRouter(db: DB): Router {
  const r = Router();

  // ============ wx 端（微信会话）============

  // 查看本人名片
  r.get('/my/card', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    const row = await db.prepare(
      `SELECT m.id, m.name, m.phone, m.company, m.title, m.level, m.card_intro, m.card_products,
              m.card_phone_public, m.card_public
       FROM members m WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active'`
    ).get(binding.member_id, binding.tenant_id) as Record<string, unknown> | undefined;
    if (!row) { res.status(404).json({ error: 'NOT_FOUND' }); return; }

    res.json({
      id: row.id,
      name: row.name,
      phone: row.phone,
      company: row.company,
      title: row.title,
      level: row.level,
      cardIntro: row.card_intro,
      cardProducts: row.card_products,
      cardPhonePublic: !!row.card_phone_public,
      cardPublic: !!row.card_public,
      cardUrl: `/wx/card/${row.id}`,     // 前端转发用路径
    });
  });

  // 编辑本人名片（仅名片字段；姓名/手机号等档案字段仍归秘书处管理）
  r.put('/my/card', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) { res.status(401).json({ error: 'UNAUTHORIZED' }); return; }
    const binding = await db.prepare('SELECT tenant_id, member_id FROM wx_bindings WHERE openid = ?').get(openid) as
      | { tenant_id: string; member_id: string | null } | undefined;
    if (!binding || !binding.member_id) { res.status(403).json({ error: 'FORBIDDEN' }); return; }

    const { cardIntro, cardProducts, cardPhonePublic } = req.body ?? {};
    if (cardIntro !== undefined && typeof cardIntro !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR' }); return;
    }
    if (cardProducts !== undefined && typeof cardProducts !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR' }); return;
    }
    if (cardPhonePublic !== undefined && typeof cardPhonePublic !== 'boolean') {
      res.status(400).json({ error: 'VALIDATION_ERROR' }); return;
    }
    const info = await db.prepare(
      `UPDATE members SET
         card_intro = COALESCE(?, card_intro),
         card_products = COALESCE(?, card_products),
         card_phone_public = COALESCE(?, card_phone_public),
         updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z'
       WHERE id = ? AND tenant_id = ? AND status = 'active'`
    ).run(
      cardIntro ?? null,
      cardProducts ?? null,
      cardPhonePublic === undefined ? null : (cardPhonePublic ? 1 : 0),
      binding.member_id, binding.tenant_id
    );
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true });
  });

  // ============ 公开浏览（无需登录；路径在 tenant 白名单 /portal/public 风格上新增）============

  // 公开名片详情：card_public=1 且会员 active 才可见，否则 404（不泄露存在性）
  r.get('/public/card/:id', async (req: Request, res: Response) => {
    const row = await db.prepare(
      `SELECT m.id, m.name, m.phone, m.company, m.title, m.level, m.card_intro, m.card_products,
              m.card_phone_public, t.name AS tenant_name
       FROM members m JOIN tenants t ON t.id = m.tenant_id
       WHERE m.id = ? AND m.card_public = 1 AND m.status = 'active' AND t.status = 'active'`
    ).get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    const card = cardOfMember(row, !!row.card_phone_public)!;
    card.associationName = row.tenant_name;
    res.json(card);
  });

  // ============ 秘书处 ============

  // 名片公开开关（admin 可写，staff 403；模块名 members）
  r.put('/:id/card-public', requirePermission(true), async (req: Request, res: Response) => {
    const tenantId = tenantIdOf(req);
    const { cardPublic } = req.body ?? {};
    if (typeof cardPublic !== 'boolean') {
      res.status(400).json({ error: 'VALIDATION_ERROR' }); return;
    }
    const info = await db.prepare(
      "UPDATE members SET card_public = ?, updated_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || to_char(now() AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' WHERE id = ? AND tenant_id = ? AND status != 'removed'"
    ).run(cardPublic ? 1 : 0, req.params.id, tenantId);
    if (info.changes === 0) { res.status(404).json({ error: 'NOT_FOUND' }); return; }
    res.json({ ok: true, cardPublic });
  });

  return r;
}
