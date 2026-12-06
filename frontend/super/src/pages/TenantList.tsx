import { useEffect, useState } from 'react';
import { api, ApiError, type TenantRow, type CreateTenantResult } from '../api';

const ERROR_TEXT: Record<string, string> = {
  FORBIDDEN: '没有权限（请用超管账号登录）',
  VALIDATION_ERROR: '请输入协会名称',
  UNAUTHORIZED: '请先登录',
};

export default function TenantList() {
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CreateTenantResult | null>(null);

  async function load() {
    try {
      setRows(await api<TenantRow[]>('/api/tenants'));
    } catch (err) {
      setError(err instanceof ApiError ? ERROR_TEXT[err.code] ?? err.code : '网络异常');
    }
  }

  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setCreated(null);
    try {
      const r = await api<CreateTenantResult>('/api/tenants', { method: 'POST', body: JSON.stringify({ name }) });
      setCreated(r);
      setName('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? ERROR_TEXT[err.code] ?? err.code : '网络异常');
    }
  }

  async function toggle(row: TenantRow) {
    await api(`/api/tenants/${row.id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: row.status === 'active' ? 'disabled' : 'active' }),
    });
    load();
  }

  async function renew(row: TenantRow) {
    await api(`/api/tenants/${row.id}/renew`, { method: 'POST', body: JSON.stringify({ years: 1 }) });
    load();
  }

  return (
    <div style={page}>
      <h1 style={h1}>协会租户管理</h1>
      <form onSubmit={create} style={formRow}>
        <input style={input} placeholder="协会名称，如：杭州市电子商务协会" value={name} onChange={e => setName(e.target.value)} />
        <button style={btn} type="submit">创建协会</button>
      </form>
      {error && <p style={err}>{error}</p>}
      {created && (
        <div style={createdBox}>
          <b>创建成功！</b> 秘书处管理员账号：<code>{created.initialAdminUsername}</code> 初始密码：
          <code style={pwd}>{created.initialAdminPassword}</code>
          <span style={{ color: '#a0642f' }}>（仅显示这一次，请立即转交协会）</span>
        </div>
      )}
      <table style={table}>
        <thead>
          <tr><th style={th}>协会</th><th style={th}>状态</th><th style={th}>年费到期</th><th style={th}>操作</th></tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <td style={td}>{r.name}</td>
              <td style={td}>{r.status === 'active' ? '正常' : '已停用'}</td>
              <td style={td}>{new Date(r.subscriptionExpiresAt).toLocaleDateString('zh-CN')}</td>
              <td style={td}>
                <button style={miniBtn} onClick={() => toggle(r)}>{r.status === 'active' ? '停用' : '启用'}</button>
                <button style={miniBtn} onClick={() => renew(r)}>续期一年</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 陶土橙暖色编辑风
const page: React.CSSProperties = { minHeight: '100vh', background: '#faf6f0', padding: 32 };
const h1: React.CSSProperties = { color: '#5b3a1e', fontSize: 22 };
const formRow: React.CSSProperties = { display: 'flex', gap: 10, margin: '16px 0' };
const input: React.CSSProperties = { flex: 1, maxWidth: 360, padding: '9px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '9px 20px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const miniBtn: React.CSSProperties = { padding: '4px 10px', marginRight: 6, background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, cursor: 'pointer', color: '#5b3a1e' };
const table: React.CSSProperties = { borderCollapse: 'collapse', width: '100%', background: '#fffaf3', borderRadius: 10 };
const th: React.CSSProperties = { textAlign: 'left', padding: 10, borderBottom: '2px solid #e8d9c5', color: '#7a5230' };
const td: React.CSSProperties = { padding: 10, borderBottom: '1px solid #f0e5d3', color: '#5b3a1e' };
const err: React.CSSProperties = { color: '#b3402a' };
const createdBox: React.CSSProperties = { background: '#fdf1e2', border: '1px solid #ecd3ae', padding: 12, borderRadius: 8, margin: '12px 0', color: '#5b3a1e' };
const pwd: React.CSSProperties = { fontSize: 16, fontWeight: 700, color: '#c96f2f' };
