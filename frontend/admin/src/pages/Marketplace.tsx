import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface OppRow {
  id: string;
  publisher_name: string;
  contact: string;
  type: 'supply' | 'demand' | 'cooperation';
  title: string;
  detail: string;
  status: 'pending' | 'approved' | 'rejected' | 'offline';
  created_at: string;
}

const TYPE_TEXT: Record<string, string> = {
  supply: '供应',
  demand: '求购',
  cooperation: '合作',
};

const STATUS_TEXT: Record<string, string> = {
  pending: '待审核',
  approved: '已展示',
  rejected: '已驳回',
  offline: '已下架',
};

export default function Marketplace() {
  const [rows, setRows] = useState<OppRow[]>([]);
  const [publisherName, setPublisherName] = useState('');
  const [contact, setContact] = useState('');
  const [type, setType] = useState('cooperation');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      setRows(await api<OppRow[]>('/api/marketplace/opportunities'));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/marketplace/opportunities', {
        method: 'POST',
        body: JSON.stringify({ publisherName, contact, type, title, detail }),
      });
      setMsg('商机已发布（直接展示）');
      setTitle(''); setDetail('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '请完整填写各项' : err.code) : '网络异常');
    }
  }

  async function act(id: string, action: 'approve' | 'offline') {
    await api(`/api/marketplace/opportunities/${id}/${action}`, { method: 'POST' });
    load();
  }

  async function del(id: string) {
    if (!window.confirm('确定删除该商机？')) return;
    await api(`/api/marketplace/opportunities/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div>
      <h2 style={h2}>供需对接</h2>

      <h3 style={h3}>协会代发商机</h3>
      <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={input} placeholder="发布人（如 秘书处）" value={publisherName} onChange={e => setPublisherName(e.target.value)} />
          <input style={input} placeholder="联系方式" value={contact} onChange={e => setContact(e.target.value)} />
          <select style={input} value={type} onChange={e => setType(e.target.value)}>
            <option value="supply">供应</option>
            <option value="demand">求购</option>
            <option value="cooperation">合作</option>
          </select>
        </div>
        <input style={input} placeholder="标题" value={title} onChange={e => setTitle(e.target.value)} />
        <textarea style={{ ...input, minHeight: 60 }} placeholder="详情" value={detail} onChange={e => setDetail(e.target.value)} />
        <button style={btn} type="submit">发布</button>
      </form>
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}

      <h3 style={h3}>商机管理（{rows.length}）</h3>
      {rows.map(o => (
        <div key={o.id} style={row}>
          <div style={{ flex: 1 }}>
            <b style={{ color: '#5b3a1e' }}>[{TYPE_TEXT[o.type]}] {o.title}</b>
            <div style={detail}>{o.publisher_name}　{o.contact}　{STATUS_TEXT[o.status]}　{new Date(o.created_at).toLocaleDateString('zh-CN')}</div>
            <div style={detail}>{o.detail.slice(0, 60)}</div>
          </div>
          {o.status === 'pending' && <button style={miniBtn} onClick={() => act(o.id, 'approve')}>通过</button>}
          {o.status === 'approved' && <button style={miniBtn} onClick={() => act(o.id, 'offline')}>下架</button>}
          <button style={miniBtn} onClick={() => del(o.id)}>删除</button>
        </div>
      ))}
      {rows.length === 0 && <p style={detail}>暂无商机。会员微信端发布后会出现在这里待审。</p>}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9', flex: 1 };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', alignSelf: 'flex-start' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer', marginLeft: 6 };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const detail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
