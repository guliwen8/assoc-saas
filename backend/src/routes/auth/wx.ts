import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { DB } from '../../db/db';

/**
 * 微信网页授权绑定通道（Task 8）
 *
 * 真实模式：appid/secret 走 .env，redirect 到微信 oauth2，回调 snsapi_base 拿 openid。
 * mock 模式：WX_MOCK=1 时（开发/测试），/wx/oauth 直接发一个伪造 openid 的会话 cookie，
 *   /wx/bind 直接落库——不依赖外网与真实微信。
 *
 * 绑定关系落 wx_bindings（tenant_id + openid 唯一）。本期绑定信息仅为占位匹配，
 * identity 模块上线后由手机号+姓名匹配会员档案。
 */
export function wxRouter(db: DB): Router {
  const r = Router();

  // 第一步：进入授权。真实模式重定向微信；mock 模式直接发 wx cookie
  r.get('/oauth', async (req: Request, res: Response) => {
    const mock = process.env.WX_MOCK === '1' || !process.env.WX_APPID;
    if (mock) {
      // openid 由前端传或随机生成，模拟微信 oauth 回调
      const openid = (req.query.openid as string) || `mock-${crypto.randomUUID()}`;
      (req.session as any).wxOpenid = openid;
      res.json({ mock: true, openid, next: '/wx/bind' });
      return;
    }
    const appid = process.env.WX_APPID!;
    const redirectUri = encodeURIComponent(process.env.WX_REDIRECT_URI ?? '');
    const state = crypto.randomUUID();
    (req.session as any).wxState = state;
    const url = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appid}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_base&state=${state}#wechat_redirect`;
    res.json({ mock: false, url });
  });

  // 第二步：oauth 回调（真实模式）。微信回跳 code 换 openid
  r.get('/callback', async (req: Request, res: Response) => {
    const { code } = req.query;
    if (typeof code !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const tokenRes = await fetch(
        `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${process.env.WX_APPID}&secret=${process.env.WX_SECRET}&code=${code}&grant_type=authorization_code`
      );
      const data = (await tokenRes.json()) as { openid?: string; errcode?: number };
      if (!data.openid) {
        res.status(401).json({ error: 'UNAUTHORIZED' });
        return;
      }
      (req.session as any).wxOpenid = data.openid;
      res.json({ openid: data.openid, bound: !!(await findBinding(db, data.openid)) });
    } catch {
      res.status(502).json({ error: 'INTERNAL_ERROR' });
    }
  });

  // 第三步：绑定（会员填手机号+姓名，占位匹配；identity 模块接入后匹配会员档案）
  r.post('/bind', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const { tenantId, phone, name } = req.body ?? {};
    if (typeof tenantId !== 'string' || !tenantId) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const tenant = await db.prepare('SELECT id FROM tenants WHERE id = ? AND status = ?').get(tenantId, 'active');
    if (!tenant) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await db.prepare(
      'INSERT INTO wx_bindings (id, tenant_id, openid, member_id, phone, name) VALUES (?, ?, ?, NULL, ?, ?) ' +
      'ON CONFLICT(tenant_id, openid) DO UPDATE SET phone = excluded.phone, name = excluded.name'
    ).run(crypto.randomUUID(), tenantId, openid, phone ?? null, name ?? null);
    res.status(201).json({ ok: true, openid });
  });

  // 查询绑定状态
  r.get('/status', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const binding = await findBinding(db, openid);
    res.json({ openid, bound: !!binding, binding });
  });

  // 微信端提交入会申请（identity 模块）：需微信会话，绑定后申请自动关联 openid
  r.post('/apply', async (req: Request, res: Response) => {
    const openid = (req.session as any).wxOpenid as string | undefined;
    if (!openid) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const { tenantId, name, phone, company, title } = req.body ?? {};
    if (
      typeof tenantId !== 'string' || !tenantId ||
      typeof name !== 'string' || !name.trim() ||
      typeof phone !== 'string' || !phone.trim()
    ) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const tenant = await db.prepare('SELECT id FROM tenants WHERE id = ? AND status = ?').get(tenantId, 'active');
    if (!tenant) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    const id = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO membership_applications (id, tenant_id, name, phone, company, title, status, wx_openid) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)"
    ).run(id, tenantId, name.trim(), phone.trim(), company ?? null, title ?? null, openid);
    res.status(201).json({ ok: true, id });
  });

  return r;
}

async function findBinding(db: DB, openid: string) {
  return await db.prepare('SELECT * FROM wx_bindings WHERE openid = ?').get(openid) as Record<string, unknown> | undefined;
}
