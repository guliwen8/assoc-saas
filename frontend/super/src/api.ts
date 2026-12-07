// 超管后台 API 客户端：统一 fetch 封装（cookie session、错误码直传）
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

export interface TenantRow {
  id: string;
  name: string;
  status: 'active' | 'disabled';
  subscriptionExpiresAt: string;
  createdAt: string;
}

export interface CreateTenantResult {
  id: string;
  name: string;
  initialAdminUsername: string;
  initialAdminPassword: string;
}
