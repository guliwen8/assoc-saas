import crypto from 'node:crypto';
import type { DB } from '../db/db';

/**
 * LLM 客户端封装（OpenAI 兼容协议）。
 * 供应商走 .env：LLM_BASE_URL（默认 DeepSeek）、LLM_API_KEY、LLM_MODEL。
 * 测试/未配置时用 mock：固定规则回答，不外呼。
 */

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string; }

export async function llmChat(messages: ChatMessage[]): Promise<string> {
  const baseUrl = process.env.LLM_BASE_URL ?? 'https://api.deepseek.com';
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL ?? 'deepseek-chat';

  if (!apiKey) {
    // mock 模式：根据最后一条用户消息返回演示回答
    const last = messages[messages.length - 1]?.content ?? '';
    if (last.includes('欠费')) return '【mock】近期欠费会员共 2 人，详见秘书处后台账单页。';
    if (last.includes('会员') && last.includes('多少')) return '【mock】本协会现有 active 会员若干人（mock 演示数据）。';
    return '【mock】您好，我是协会 AI 秘书（演示模式）。配置 LLM_API_KEY 后我将接入真实大模型为您服务。';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages }),
  });
  if (!res.ok) {
    throw new Error(`LLM_HTTP_${res.status}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}
