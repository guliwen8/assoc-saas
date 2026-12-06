# Spec: ai-secretary（AI 秘书）— V1

状态：proposed（夜间连续开发，醒后补评审）

## Objective

为协会群提供 AI 秘书：接入微信群（用户自研个人微信协议机器人桥接）与企微群（官方接口占位），实现三大能力——① 群内答疑（基于平台数据：会员/会费/活动）；② 主动播报（催缴提醒、活动预告）；③ 指令查询（秘书处 @秘书 查欠费名单、会员数等）。LLM 调用国内 API（DeepSeek/通义，走 .env），成本与密钥不落代码。

**验收标准**：
1. 机器人配置：租户级开关、群绑定（群 ID→租户）、人格设定（秘书称呼/口吻）。
2. 群内答疑：收到群消息 → 判断是否 @机器人 → 组装平台数据上下文 → LLM 生成回答 → 返回。
3. 指令查询：秘书处指令白名单（欠费名单/会员数/近期活动），返回真实平台数据。
4. 主动播报：billing 催缴、activities 提醒可调用播报函数发到绑定群。
5. 全链路对话记录落库（审计）。
6. 集成测试用 mock LLM（固定回答），不依赖真实 API。

## Tech Stack / Structure

沿用 platform-core。新增：
- backend/src/db/migrations/009_ai.sql
- backend/src/lib/llm.ts（LLM 客户端封装，OpenAI 兼容协议）
- backend/src/lib/assistant.ts（秘书核心：上下文组装/意图分发/播报）
- backend/src/routes/ai.ts（/api/ai 配置+测试）
- backend/src/routes/bridge.ts（/api/bridge 机器人桥接收发接口，供自研微信机器人调用）
- frontend/admin/src/pages/AiSecretary.tsx

## Boundaries

- Always: LLM key 走 .env；群消息上下文组装前先做租户识别（群 ID→租户映射）；对话记录含群 ID/发送人/回复全落库
- Ask first: 更换 LLM 供应商；给群外私聊能力；让 LLM 直接执行写操作（本期指令查询只读）
- Never: 把会员手机号等敏感字段直接塞给 LLM（脱敏：姓名+尾号）；LLM 输出直接当 SQL 执行

## Boundaries（安全红线）

- LLM 只做文本生成与意图分类，查询一律走白名单指令函数（防注入）
- 群播报频率限制：同一场景同一群每小时最多 10 条

## Out of Scope (Deferred)

- 企微官方机器人（等用户提供企微主体后联调，接口已留占位）
- 私聊会员、智能外呼（V2）；会议纪要/语音转写（V2）
- LLM 直接写操作（如"帮我生成账单"，V2 加确认机制）

## Open Questions

- 你自研的个人微信机器人桥接协议是什么形式（HTTP 推送？轮询？）？（默认按 HTTP POST 拉取/推送两接口设计，联调时对齐）
- LLM 供应商选 DeepSeek 还是通义？（默认 DeepSeek，OpenAI 兼容协议，便宜；.env 可切换 base_url）
