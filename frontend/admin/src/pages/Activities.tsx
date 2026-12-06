import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface ActivityRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string;
  capacity: number | null;
  status: 'published' | 'cancelled';
  registered_count: number;
}

interface RegRow {
  id: string;
  status: 'registered' | 'cancelled' | 'attended';
  member_name: string;
  phone: string | null;
  company: string | null;
  registered_at: string;
}

const STATUS_TEXT: Record<string, string> = {
  registered: '已报名',
  cancelled: '已取消',
  attended: '已到场',
};

export default function Activities() {
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [regs, setRegs] = useState<RegRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [startAt, setStartAt] = useState('');
  const [capacity, setCapacity] = useState('');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      setRows(await api<ActivityRow[]>('/api/activities'));
      if (selected) setRegs(await api<RegRow[]>(`/api/activities/${selected}/registrations`));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/activities', {
        method: 'POST',
        body: JSON.stringify({
          title, location, description,
          startAt: startAt ? new Date(startAt).toISOString() : '',
          capacity: capacity ? Number(capacity) : null,
        }),
      });
      setMsg('活动已发布');
      setTitle(''); setLocation(''); setStartAt(''); setCapacity(''); setDescription('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '标题和开始时间必填' : err.code) : '网络异常');
    }
  }

  async function cancel(id: string) {
    if (!window.confirm('确定取消该活动？已报名将一并取消。')) return;
    await api(`/api/activities/${id}/cancel`, { method: 'POST' });
    load();
  }

  async function viewRegs(id: string) {
    setSelected(id);
    setRegs(await api<RegRow[]>(`/api/activities/${id}/registrations`));
  }

  async function attend(regId: string) {
    await api(`/api/activities/registrations/${regId}/attend`, { method: 'POST' });
    viewRegs(selected!);
  }

  return (
    <div>
      <h2 style={h2}>活动管理</h2>

      <h3 style={h3}>发布活动</h3>
      <form onSubmit={create} style={formRow}>
        <input style={input} placeholder="活动标题" value={title} onChange={e => setTitle(e.target.value)} />
        <input style={input} placeholder="地点" value={location} onChange={e => setLocation(e.target.value)} />
        <input style={input} type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} />
        <input style={input} placeholder="名额（留空不限）" type="number" value={capacity} onChange={e => setCapacity(e.target.value)} />
        <button style={btn} type="submit">发布</button>
      </form>
      <textarea style={{ ...input, width: '100%', minHeight: 60 }} placeholder="活动说明（可选）" value={description} onChange={e => setDescription(e.target.value)} />
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}

      <h3 style={h3}>活动列表</h3>
      {rows.map(a => (
        <div key={a.id} style={actRow}>
          <div style={{ flex: 1 }}>
            <b style={{ color: '#5b3a1e' }}>{a.title}</b>
            <span style={detail}>　{a.location ?? '—'}　{new Date(a.start_at).toLocaleString('zh-CN')}</span>
            <span style={detail}>　{a.status === 'cancelled' ? '已取消' : `报名 ${a.registered_count}${a.capacity ? `/${a.capacity}` : ''} 人`}</span>
          </div>
          {a.status === 'published' && (
            <>
              <button style={miniBtn} onClick={() => viewRegs(a.id)}>报名名单</button>
              <button style={miniBtn} onClick={() => cancel(a.id)}>取消活动</button>
            </>
          )}
        </div>
      ))}

      {selected && (
        <>
          <h3 style={h3}>报名名单</h3>
          {regs.map(r => (
            <div key={r.id} style={actRow}>
              <span style={detail}>{r.member_name}　{r.phone ?? ''}　{STATUS_TEXT[r.status]}</span>
              {r.status === 'registered' && (
                <button style={miniBtn} onClick={() => attend(r.id)}>签到</button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const formRow: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9', width: 170 };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer', marginLeft: 8 };
const actRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const detail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
