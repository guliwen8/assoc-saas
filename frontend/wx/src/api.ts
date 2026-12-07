// 会员端 API 客户端：cookie 携带微信会话（wxOpenid），错误码直传
const API_BASE = import.meta.env.VITE_API_BASE || '/api';

/** 把 /api/xxx 映射到部署环境的 API 前缀（默认不变） */
function resolveUrl(path: string): string {
  return path.startsWith('/api/') ? API_BASE + path.slice(4) : path;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(resolveUrl(path), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.error ?? 'INTERNAL_ERROR', res.status);
  }
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export const ERROR_TEXT: Record<string, string> = {
  UNAUTHORIZED: '请在微信中打开本页面',
  FORBIDDEN: '没有权限，请先完成绑定',
  NOT_FOUND: '内容不存在或未找到协会',
  VALIDATION_ERROR: '填写有误，请检查',
  ACTIVITY_FULL: '名额已满',
  WXPAY_PRODUCTION_PENDING: '支付通道配置中，请联系秘书处',
};

export function errText(err: unknown): string {
  if (err instanceof ApiError) return ERROR_TEXT[err.code] ?? err.code;
  return '网络异常，请稍后再试';
}

export interface WxStatus {
  openid: string;
  bound: boolean;
  binding: { tenant_id: string; member_id: string | null; phone: string | null; name: string | null } | null;
}

export interface MyBill {
  id: string;
  amount: number;
  status: 'pending' | 'paid';
  fee_item_name: string;
  due_year: number;
}

export interface MyActivity {
  id: string;
  title: string;
  location: string | null;
  start_at: string;
  capacity: number | null;
  registered_count: number;
  my_status: string | null;
}

export interface PortalPost {
  id: string;
  title: string;
  content: string;
  kind: 'post' | 'notice';
  pinned: number;
  published_at: string;
}
