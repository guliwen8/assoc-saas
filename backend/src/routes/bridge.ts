import { Router, type Request, type Response } from 'express';
import { handleGroupMessage, broadcast } from '../lib/assistant';
import type { DB } from '../db/db';

/**
 * 机器人桥接 API（白名单 /api/bridge，供自研个人微信机器人调用）。
 * 鉴权：BRIDGE_TOKEN（.env），请求带 x-bridge-token 头。
 * 协议：POST /message 群消息进（返回 reply）；POST /broadcast 平台下发到群。
 */
export function bridgeRouter(db: DB): Router {
  const r = Router();

  function checkToken(req: Request, res: Response): boolean {
    const token = process.env.BRIDGE_TOKEN;
    if (!token || req.headers['x-bridge-token'] !== token) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return false;
    }
    return true;
  }

  // 机器人收到群消息后推送进来；群 ID 映射租户后由 AI 秘书处理
  r.post('/message', async (req: Request, res: Response) => {
    if (!checkToken(req, res)) return;
    const { groupId, groupName, speaker, text } = req.body ?? {};
    if (typeof groupId !== 'string' || !groupId || typeof speaker !== 'string' || typeof text !== 'string') {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const binding = await db.prepare('SELECT tenant_id FROM ai_group_bindings WHERE group_id = ?').get(groupId) as
      | { tenant_id: string } | undefined;
    if (!binding) {
      res.json({ reply: null, detail: 'GROUP_NOT_BOUND' });
      return;
    }
    if (typeof groupName === 'string' && groupName) {
      await db.prepare('UPDATE ai_group_bindings SET group_name = ? WHERE group_id = ?').run(groupName, groupId);
    }
    const result = await handleGroupMessage(db, {
      tenantId: binding.tenant_id, groupId, speaker, text,
    });
    res.json({ reply: result.reply });
  });

  // 平台主动下发播报（催缴/活动提醒等调用）
  r.post('/broadcast', async (req: Request, res: Response) => {
    if (!checkToken(req, res)) return;
    const { groupId, content } = req.body ?? {};
    if (typeof groupId !== 'string' || !groupId || typeof content !== 'string' || !content) {
      res.status(400).json({ error: 'VALIDATION_ERROR' });
      return;
    }
    const binding = await db.prepare('SELECT tenant_id FROM ai_group_bindings WHERE group_id = ?').get(groupId) as
      | { tenant_id: string } | undefined;
    if (!binding) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    broadcast(db, binding.tenant_id, groupId, content).then(ok => {
      if (ok) res.json({ ok: true });
      else res.status(429).json({ error: 'RATE_LIMITED' });
    });
  });

  return r;
}
