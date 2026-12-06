// 秘书处后台 API 客户端：统一 fetch 封装（cookie session、错误码直传）
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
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

export interface Me {
  id: string;
  tenantId: string | null;
  role: 'superadmin' | 'admin' | 'staff';
  displayName: string;
  username: string;
}
