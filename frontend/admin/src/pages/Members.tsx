import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface MemberRow {
  id: string;
  name: string;
  phone: string | null;
  company: string | null;
  title: string | null;
  level: 'regular' | 'director' | 'vice_president';
  status: string;
  card_public?: number;
  created_at: string;
}

interface ApplicationRow {
  id: string;
  name: string;
  phone: string;
  company: string | null;
  title: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

const LEVEL_TEXT: Record<string, string> = {
  regular: '普通会员',
  director: '理事',
  vice_president: '副会长',
};

export default function Members() {
  const [rows, setRows] = useState<MemberRow[]>([]);
  const [apps, setApps] = useState<ApplicationRow[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      setRows(await api<MemberRow[]>('/api/members'));
      setApps(await api<ApplicationRow[]>('/api/members/applications'));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api('/api/members', { method: 'POST', body: JSON.stringify({ name, phone, company }) });
      setName(''); setPhone(''); setCompany('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '姓名必填，手机号不能重复' : err.code) : '网络异常');
    }
  }

  async function approve(id: string) { await api(`/api/members/applications/${id}/approve`, { method: 'POST' }); load(); }
  async function reject(id: string) { await api(`/api/members/applications/${id}/reject`, { method: 'POST' }); load(); }

  async function toggleCardPublic(id: string, current: boolean) {
    await api(`/api/members/${id}/card-public`, { method: 'PUT', body: JSON.stringify({ cardPublic: !current }) });
    load();
  }

  return (
    <div>
      <h2 style={h2}>会员管理</h2>

      <h3 style={h3}>入会申请（{apps.filter(a => a.status === 'pending').length} 条待审）</h3>
      {apps.map(a => (
        <div key={a.id} style={appRow}>
          <span style={cell}>{a.name}</span>
          <span style={cell}>{a.phone}</span>
          <span style={cell}>{a.company ?? '—'}</span>
          <span style={cell}>{a.status === 'pending' ? '待审批' : a.status === 'approved' ? '已通过' : '已驳回'}</span>
          {a.status === 'pending' && (
            <span style={cell}>
              <button style={miniBtn} onClick={() => approve(a.id)}>通过</button>
              <button style={miniBtn} onClick={() => reject(a.id)}>驳回</button>
            </span>
          )}
        </div>
      ))}

      <h3 style={h3}>会员台账（{rows.length} 人）</h3>
      <form onSubmit={create} style={formRow}>
        <input style={input} placeholder="姓名" value={name} onChange={e => setName(e.target.value)} />
        <input style={input} placeholder="手机号" value={phone} onChange={e => setPhone(e.target.value)} />
        <input style={input} placeholder="企业" value={company} onChange={e => setCompany(e.target.value)} />
        <button style={btn} type="submit">新增会员</button>
      </form>
      {error && <p style={err}>{error}</p>}
      <table style={table}>
        <thead>
          <tr><th style={th}>姓名</th><th style={th}>手机号</th><th style={th}>企业</th><th style={th}>职务</th><th style={th}>等级</th><th style={th}>名片</th></tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <td style={td}>{r.name}</td>
              <td style={td}>{r.phone ?? '—'}</td>
              <td style={td}>{r.company ?? '—'}</td>
              <td style={td}>{r.title ?? '—'}</td>
              <td style={td}>{LEVEL_TEXT[r.level]}</td>
              <td style={td}>
                <button style={miniBtn} onClick={() => toggleCardPublic(r.id, !!r.card_public)}>
                  {r.card_public ? '已公开' : '未公开'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const formRow: React.CSSProperties = { display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const miniBtn: React.CSSProperties = { padding: '3px 10px', marginRight: 6, background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer' };
const table: React.CSSProperties = { borderCollapse: 'collapse', width: '100%', background: '#fffaf3' };
const th: React.CSSProperties = { textAlign: 'left', padding: 10, borderBottom: '2px solid #e8d9c5', color: '#7a5230' };
const td: React.CSSProperties = { padding: 10, borderBottom: '1px solid #f0e5d3', color: '#5b3a1e', fontSize: 14 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const appRow: React.CSSProperties = { display: 'flex', gap: 12, padding: '8px 10px', background: '#fffaf3', borderRadius: 8, marginBottom: 6, alignItems: 'center' };
const cell: React.CSSProperties = { color: '#5b3a1e', fontSize: 14, minWidth: 80 };
