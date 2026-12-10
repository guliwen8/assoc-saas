import crypto from 'node:crypto';
import type { DB } from '../db/db';

/**
 * 统一通知发送底座：模板渲染 → 落记录 → 通道发送。
 * 通道：
 *  - mock：开发/测试模式，直接标记 sent
 *  - wxa_template：生产模式，调微信公众号模板消息接口（TODO 联调，需 access_token 服务）
 * 其他模块（billing 催缴等）import sendNotification 使用。
 */

export interface NotifyInput {
  tenantId: string;
  scene: string;
  receiverOpenid?: string;
  receiverMemberId?: string;
  variables: Record<string, string>;
}

export interface NotifyResult {
  ok: boolean;
  channel: string;
  error?: string;
}

/** 渲染模板：{{var}} 占位替换，未知变量按空串处理 */
export function renderTemplate(content: string, variables: Record<string, string>): string {
  return content.replace(/\{\{(\w+)\}\}/g, (_, key: string) => variables[key] ?? '');
}

/** 按场景取模板；租户未配置时返回 null（调用方决定是否用系统默认文案） */
export async function getTemplate(db: DB, tenantId: string, scene: string):
  Promise<{ name: string; content: string; wx_template_id: string | null } | null> {
  const row = await db.prepare(
    'SELECT name, content, wx_template_id FROM notification_templates WHERE tenant_id = ? AND scene = ?'
  ).get(tenantId, scene) as { name: string; content: string; wx_template_id: string | null } | undefined;
  return row ?? null;
}

/** 核心发送函数：供各业务模块调用 */
export async function sendNotification(db: DB, input: NotifyInput): Promise<NotifyResult> {
  const tpl = await getTemplate(db, input.tenantId, input.scene);
  const title = tpl?.name ?? input.scene;
  const content = tpl
    ? renderTemplate(tpl.content, input.variables)
    : JSON.stringify(input.variables);   // 无模板时以变量 JSON 兜底

  // 通道选择：生产模式（有 WX_APPID 且模板有 wx_template_id）走模板消息，否则 mock
  const channel = process.env.WX_APPID && tpl?.wx_template_id ? 'wxa_template' : 'mock';

  let status: 'sent' | 'failed' = 'sent';
  let error: string | undefined;

  if (channel === 'wxa_template') {
    // TODO(生产联调): GET /cgi-bin/token → POST /cgi-bin/message/template/send
    status = 'failed';
    error = 'WXA_TEMPLATE_PENDING';
  }

  await db.prepare(
    'INSERT INTO notification_logs (id, tenant_id, scene, channel, receiver_openid, receiver_member_id, title, content, status, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(), input.tenantId, input.scene, channel,
    input.receiverOpenid ?? null, input.receiverMemberId ?? null,
    title, content, status, error ?? null
  );

  return { ok: status === 'sent', channel, error };
}
