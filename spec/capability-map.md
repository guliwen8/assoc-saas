# Capability Map: 商协会云 SaaS 平台

## 项目背景

生产级多租户商协会云 SaaS，把秘书处 Excel + 微信群的手工运营搬到线上。
意图声明已确认（2026 年，interview-me 产出），9 大模块全部生产级，总排期 8~10 周。

## 模块地图

| Module id | 职责 | 依赖 |
|---|---|---|
| platform-core | 多租户基础：协会（租户）管理、账号/角色权限、租户数据隔离、平台超管后台 | — |
| identity | 会员台账：入会申请、会员档案、会员等级、续费状态、微信 OpenID 绑定 | platform-core |
| billing | 会费收缴：账单生成、微信支付（真实收款）、催缴、对账 | identity, platform-core |
| activities | 活动管理：发布、报名、签到、照片墙 | platform-core |
| portal | 协会门户：公众号内展示页/官网、内容管理 | platform-core, identity |
| notifications | 消息通知：公众号模板消息、群播报通道 | platform-core |
| org-structure | 组织架构：理事会、分会、层级关系 | identity |
| marketplace | 供需对接：会员企业名录、商机发布与浏览 | identity |
| dashboard | 数据看板：会费收缴率、会员活跃度统计 | billing, identity |
| ai-secretary | AI 秘书：群内答疑（平台数据知识库）、主动播报、指令查询；双载体（自研个人微信非官方协议机器人 + 企微官方接口） | identity, billing, notifications |

## 构建顺序

```
platform-core
  → identity
    → billing → notifications → dashboard   （核心收款链路，先做真）
    → activities / portal / org-structure    （可并行）
  → marketplace
  → ai-secretary（最后，接所有数据做知识库）
```

外部依赖尽早启动：微信支付商户签约、公众号认证、（可选）企微接口申请，随 platform-core 阶段同步推进。

## 技术假设（待评审确认）

1. 会员识别：微信 OpenID 绑定会员档案；秘书处后台用账号密码登录
2. 数据库：SQLite 起步（同 Atoms 路线），schema 按可迁移 PostgreSQL 设计
3. 租户模型：每协会一租户，数据按协会隔离；平台方超管后台管理协会入驻
4. LLM：国内可直连大模型 API（通义/DeepSeek 等），兼顾成本与合规
5. 技术栈：React + Node + SQLite，部署阿里云（同 Atoms）

## 范围外（V1 不做）

- 会员侧原生 App（后期）
- 小程序（再议）
- 平台抽成付费模式（用协会年订阅）
- 其他支付渠道（仅微信支付）
