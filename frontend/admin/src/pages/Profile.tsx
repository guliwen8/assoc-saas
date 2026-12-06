import { useState } from 'react';
import { api, ApiError, type Me } from '../api';

const ERROR_TEXT: Record<string, string> = {
  VALIDATION_ERROR: '请填写完整且新密码至少 8 位',
  INVALID_CREDENTIALS: '当前密码不正确',
  UNAUTHORIZED: '请先重新登录',
  INTERNAL_ERROR: '服务异常，请稍后再试',
};

export default function Profile({ onDone }: { onDone: () => void }) {
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd }) });
      setMsg('修改成功，请用新密码重新登录');
      setTimeout(onDone, 1200);
    } catch (err) {
      setError(err instanceof ApiError ? ERROR_TEXT[err.code] ?? err.code : '网络异常');
    }
  }

  return (
    <div>
      <h2 style={h2}>修改密码</h2>
      <form onSubmit={submit} style={form}>
        <input style={input} type="password" placeholder="当前密码" value={oldPwd} onChange={e => setOldPwd(e.target.value)} />
        <input style={input} type="password" placeholder="新密码（至少 8 位）" value={newPwd} onChange={e => setNewPwd(e.target.value)} />
        {error && <p style={err}>{error}</p>}
        {msg && <p style={ok}>{msg}</p>}
        <button style={btn} type="submit">保存</button>
      </form>
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const form: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 320 };
const input: React.CSSProperties = { padding: '9px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '9px 0', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13, margin: 0 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13, margin: 0 };
