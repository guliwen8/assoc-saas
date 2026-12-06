import { useState } from 'react';
import { api, ApiError } from '../api';

const ERROR_TEXT: Record<string, string> = {
  INVALID_CREDENTIALS: '用户名或密码错误',
  VALIDATION_ERROR: '请输入用户名和密码',
  TENANT_DISABLED: '该协会已被停用，请联系平台',
  TENANT_EXPIRED: '订阅已到期，请联系平台续费',
  INTERNAL_ERROR: '服务异常，请稍后再试',
};

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof ApiError ? ERROR_TEXT[err.code] ?? err.code : '网络异常');
    }
  }

  return (
    <div style={page}>
      <form onSubmit={submit} style={card}>
        <h1 style={{ color: '#5b3a1e' }}>商协会云 · 平台超管</h1>
        <input style={input} placeholder="用户名" value={username} onChange={e => setUsername(e.target.value)} />
        <input style={input} placeholder="密码" type="password" value={password} onChange={e => setPassword(e.target.value)} />
        {error && <p style={errStyle}>{error}</p>}
        <button style={btn} type="submit">登录</button>
      </form>
    </div>
  );
}

// 陶土橙暖色编辑风（用户偏好基准）
const page: React.CSSProperties = {
  minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: '#faf6f0',
};
const card: React.CSSProperties = {
  width: 340, padding: 32, background: '#fffaf3', borderRadius: 12,
  border: '1px solid #e8d9c5', display: 'flex', flexDirection: 'column', gap: 14,
};
const input: React.CSSProperties = {
  padding: '10px 12px', border: '1px solid #d9c5a7', borderRadius: 8, fontSize: 15, background: '#fffdf9',
};
const btn: React.CSSProperties = {
  padding: '10px 0', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, fontSize: 15, cursor: 'pointer',
};
const errStyle: React.CSSProperties = { color: '#b3402a', fontSize: 13, margin: 0 };
