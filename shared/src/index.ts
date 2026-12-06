// 前后端共享类型：API 契约的唯一来源，改动必须两侧同步评审

/** 三种秘书处角色（V1 固定，自定义角色放 V2） */
export type Role = 'superadmin' | 'admin' | 'staff';

export interface Tenant {
  id: string;            // UUID
  name: string;          // 协会名称
  status: 'active' | 'disabled';
  subscriptionExpiresAt: string; // ISO 日期，年费到期日
  createdAt: string;
}

export interface User {
  id: string;
  tenantId: string | null;   // null 表示平台超管（不属于任何协会）
  username: string;
  role: Role;
  displayName: string;
  createdAt: string;
}

export interface WxBinding {
  id: string;
  tenantId: string;
  openid: string;
  memberId: string | null;   // identity 模块的会员档案，core 阶段为 null
  phone: string | null;      // 绑定时填的匹配信息
  name: string | null;
  createdAt: string;
}

/** 统一错误响应：{ error: CODE }，CODE 全大写蛇形 */
export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'TENANT_EXPIRED'
  | 'TENANT_DISABLED'
  | 'INVALID_CREDENTIALS'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';
