# Task List: platform-core（已完成 ✅）

详细计划见 tasks/plan.md。执行记录：

## Phase 1: 骨架与数据模型
- [x] Task 1: 项目骨架与开发环境（monorepo + dev/test/lint/build 可用）
- [x] Task 2: 迁移机制与核心表（tenants/users/wx_bindings，幂等可重跑）

## Phase 2: 认证与租户隔离
- [x] Task 3: 登录与 session 认证（含到期租户拦截）
- [x] Task 4: 租户隔离与 RBAC 中间件（权限矩阵常量表）
- [x] Task 5: 跨租户隔离 + 角色矩阵集成测试（安全关卡通过，tenant/rbac 行覆盖 100%）

## Phase 3: 租户管理 UI 与微信绑定
- [x] Task 6: 超管后台租户 CRUD（创建协会→生成管理员→登录）
- [x] Task 7: 秘书处后台壳（3 角色菜单 + 改密码）
- [x] Task 8: 微信 OpenID 绑定通道（mock 模式 + 真实 oauth 双模式）

## Checkpoint: Complete ✅
- [x] 37 个自动化测试全绿（含隔离/矩阵安全关卡）
- [ ] 部署 39.108.105.89（待用户配合域名/HTTPS 环节）
- [ ] 人工评审（用户醒来后确认）

# Task List: identity（会员台账）— 已完成 ✅

- [x] Task 9: identity 规格与数据模型（members 表、入会申请、会员等级、状态流转）
- [x] Task 10: 会员 CRUD API + 秘书处后台会员管理界面
- [x] Task 11: 入会申请流程（微信端提交 + 秘书处审批闭环）
- [x] Task 12: 微信绑定关联会员档案（审批通过自动关联 member_id）
- [x] Task 13: identity 集成测试（隔离+矩阵复验，44 tests 全绿）

# Task List: billing（会费收缴）— 后端+秘书处界面已完成 ✅

- [x] Task 14: billing 规格与数据模型（费项/账单/催缴记录表，金额以分存整数）
- [x] Task 15: 账单生成与列表 API（admin 读写、staff 403）
- [x] Task 16: 支付接口（mock 模式闭环已测；生产模式微信支付 JSAPI 留 TODO，待商户号）
- [x] Task 17: 催缴记录生成（通道占位，接 notifications 后真实发送）
- [x] Task 18: 秘书处会费管理界面（统计卡/费项/批量账单/催缴）；会员端缴费页待 wx 前端任务
- [x] Task 19: billing 集成测试（staff 不可见、他人不能代付，50 tests 全绿）
- [ ] 待办: 微信支付商户号申请（外部流程，需用户操作）；会员端 wx 前端缴费页

# Task List: notifications（消息通知）— 已完成 ✅

- [x] Task 20: 规格与数据模型（通知模板/发送记录表，场景 upsert）
- [x] Task 21: 统一发送底座 lib/notify.ts（渲染+落记录+多通道：mock/生产模板消息占位）
- [x] Task 22: billing 催缴真实打通（发送记录+审计表双落）
- [x] Task 23: 集成测试（模板渲染/staff 只读/催缴闭环，55 tests 全绿）
- [ ] 待办: 微信模板消息需服务号模板 ID（外部流程，需用户提供）

# Task List: dashboard（数据看板）— 已完成 ✅

- [x] Task 24: 规格与统计 API（总览/近6月趋势，staff 403，隔离复验）
- [x] Task 25: 看板界面（陶土橙统计卡+趋势柱图）接入侧边栏
- [x] Task 26: 集成测试（58 tests 全绿）

# Task List: activities（活动管理）— 后端+秘书处界面已完成 ✅

- [x] Task 27: 规格与数据模型（活动/报名表，事务内防超卖）
- [x] Task 28: 活动 CRUD API + 报名/取消/签到接口（staff=rw 复验）
- [x] Task 29: 秘书处活动管理界面（发布/名单/签到/取消）接入侧边栏
- [x] Task 30: 集成测试（报名/满员/重复/隔离，64 tests 全绿）
- [ ] 待办: 会员端 wx 前端活动页（归入 wx 端统一任务）；照片墙上传（V1.1）

# Task List: portal（协会门户）— 后端+秘书处界面已完成 ✅

- [x] Task 31: 规格与数据模型（简介/动态/公告表，置顶排序）
- [x] Task 32: 内容管理 API（admin 读写、staff 只读、公开浏览白名单隔离）
- [x] Task 33: 秘书处门户管理界面接入侧边栏（会员端 H5 浏览页归 wx 端统一任务）
- [x] Task 34: 集成测试（公开隔离/停用拦截/staff 只读，71 tests 全绿）
- [ ] 待办: 会员端 H5 门户浏览页（归 wx 端统一任务）；富文本/图片（V1.1）

# Task List: org-structure（组织架构）— 已完成 ✅

- [x] Task 35: 规格与数据模型（org_units 树形 + org_members 挂接表）
- [x] Task 36: 架构管理 API（树形读取、环检测、非空删除拦截、会员挂接）
- [x] Task 37: 秘书处组织架构界面（创建/挂接/删除）接入侧边栏
- [x] Task 38: 集成测试（环检测/隔离/staff 只读，79 tests 全绿）

# Task List: marketplace（供需对接）— 已完成 ✅

- [x] Task 39: 规格与数据模型（商机表，默认待审、过审才公开）
- [x] Task 40: 商机 API（会员发布/秘书处代发/审核/下架/企业名录/公开隔离）
- [x] Task 41: 秘书处供需对接界面（代发/审核/下架/删除）接入侧边栏
- [x] Task 42: 集成测试（待审不可见/staff 读写/跨租户隔离，84 tests 全绿）

# Task List: ai-secretary（AI 秘书）— 已完成 ✅（9 大模块全部完成）

- [x] Task 43: 规格与数据模型（ai_configs/ai_group_bindings/ai_conversations）
- [x] Task 44: LLM 封装 lib/llm.ts（OpenAI 兼容协议，DeepSeek 默认，未配 key 走 mock）
- [x] Task 45: 桥接层 /api/bridge（BRIDGE_TOKEN 鉴权，message 收 + broadcast 发）
- [x] Task 46: 三大能力（指令白名单查询真实数据 / 群内答疑 / 主动播报带限频）
- [x] Task 47: 秘书处配置界面（开关/人格/群绑定）接入侧边栏
- [x] Task 48: 集成测试（配置/绑定/鉴权/指令/播报限频，91 tests 全绿）

# 总览：9 大模块全部完成 ✅

已完成模块：platform-core、identity、billing、notifications、dashboard、activities、portal、org-structure、marketplace、ai-secretary
自动化测试：91 个全绿；前端 admin/super/wx 三个应用均可构建

## 下一步（需人工参与）
- [ ] 微信支付商户号申请（生产模式真实收款；当前为 mock 支付）
- [ ] 微信模板消息模板 ID（notifications 生产通道；当前 mock）
- [ ] 你的自研个人微信机器人按 /api/bridge 协议对接（发群消息 → 收 reply）
- [ ] LLM_API_KEY 配置（DeepSeek/通义）+ 人格设定
- [ ] 部署 39.108.105.89（Nginx 按子域名分流，与 Atoms 共机）
- [ ] 企微官方机器人接入（需企微主体，接口已留占位）

## 收款码模式与首个客户（绍兴市人工智能协会）✅

- [x] 迁移 010：payment_codes 表 + 账单 payment_state/核销字段
- [x] 后端：秘书处配置/待核销/确认/驳回；会员端拉码/提交已付款
- [x] 收款码图片静态托管 backend/public/payment-codes/（已裁剪 shaoxing-ai-qr.png）
- [x] 界面：秘书处「收款码与核销」页；会员端账单页扫码付款面板
- [x] 种子：绍兴市人工智能协会租户 + 管理员 + 费项 + 4 名会员 + 4 张账单
- [x] 测试：收款码核销闭环 4 项（95 tests 全绿）

## 已补充交付物
- [x] 会员端 wx H5：绑定 / 门户 / 我的账单与支付 / 活动报名 / 申请入会，底部导航串联
- [x] README.md（快速开始、模块清单、权限矩阵、桥接协议）+ backend/.env.example
- [x] TypeScript 严格模式全绿（tsc --noEmit 通过），三个前端构建通过
- [x] 生产部署就绪：start 脚本、迁移文件随构建拷贝、systemd unit、Nginx 分流示例、一键部署脚本，生产产物冒烟通过（health + 超管登录）




# Task List: 数据库 PostgreSQL 切换 — 已完成 ✅

- [x] Task DB-1: 连接层重写（pg Pool + prepare 适配：? 自动转 $n，tx 异步事务，schema 隔离）
- [x] Task DB-2: 20 个业务/种子文件全量异步改写，8 处事务改 db.tx
- [x] Task DB-3: 10 个迁移 SQL 转 PG 语法（strftime → to_char/date_trunc）
- [x] Task DB-4: 测试基建（createTestDb/dropTestDb schema 隔离工厂，15 个测试文件迁移）
- [x] Task DB-5: 配套（docker-compose.yml、.env DATABASE_URL、README 更新；better-sqlite3 → pg）
- [x] 验证：tsc 严格模式通过；95 个测试在 PostgreSQL 16 上全绿（提交 99c7c29）

## 进行中：第二批新功能（任务顺序）
1. 会员名片（公开卡片 + 企业主页，wx 编辑/预览 + 秘书处公开开关）
2. 消息中心（复用 notification_logs，会员端列表 + 已读 + 未读数 + 底部导航）
3. 账单 Excel 导出（秘书处，staff 403）
之后：活动照片墙、协会开通向导。

# Task List: 第二批新功能 — 已完成 ✅（提交 a8dde22）

- [x] Task F1: 会员名片（迁移 011 名片字段 + wx 编辑/公开浏览 + 秘书处公开开关）
- [x] Task F2: 消息中心（notification_reads 已读表 + wx 列表/未读数/已读接口）
- [x] Task F3: 账单 Excel 导出（/api/billing/export，staff 403，含合计行）
- [x] Task F4: wx 端「我的名片」「消息」页接入底部导航；admin 会员页名片开关列
- [x] Task F5: 集成测试 12 项（new-features.test.ts），全量 107 个测试 PG 全绿

## 后续候选（待用户确认优先级）
- [ ] 活动照片墙（activities V1.1 待办）
- [ ] 协会开通向导（超管后台：套餐→费项模板→通知模板→邀请二维码）
- [ ] 年度账单自动生成 + 自动催缴
- [ ] 会长视角年度回顾页

# Task List: 第三批功能 — 已完成 ✅（de4986b / 6f82a04 / b1e506d / bd8e49e）

- [x] 年度账单自动生成：fee_items.auto_renew + 跨年滚动幂等补账单（启动钩子+手动按钮）
- [x] 催缴 7 天频控：同账单 7 天内不重复催，返回 skippedByCooldown
- [x] 活动照片墙：迁移 013 + multer 上传（≤5MB 图片）+ /uploads 托管 + 公开浏览
- [x] wx 端照片回顾页接入活动卡片
- [x] 全量 120 个测试 PG 全绿；tsc/前端构建通过

## 下一步（2026-07-23 上午）
- [ ] 部署到 39.108.105.89（deploy 脚本需先适配 PG：装 PG 或 Docker + DATABASE_URL）
- [ ] 候选功能：协会开通向导、会长年度回顾页
