import { useEffect, useState } from 'react';
import { api, errText, type MyActivity } from '../api';
import { btn, btnGhost, card, errText as errStyle, h1, okText, page } from '../theme';
import Photos from './Photos';

/** 活动列表：报名 / 取消报名 / 照片回顾 */
export default function Activities() {
  const [rows, setRows] = useState<MyActivity[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [viewingPhotos, setViewingPhotos] = useState<string | null>(null);

  if (viewingPhotos) {
    return <Photos activityId={viewingPhotos} onBack={() => setViewingPhotos(null)} />;
  }

  async function load() {
    try {
      setRows(await api<MyActivity[]>('/api/activities/my/list'));
    } catch (e) {
      setError(errText(e));
    }
  }
  useEffect(() => { load(); }, []);

  async function join(id: string) {
    setError(''); setMsg('');
    try {
      await api(`/api/activities/join/${id}`, { method: 'POST' });
      setMsg('报名成功，请准时参加！');
      load();
    } catch (e) {
      setError(errText(e));
    }
  }

  async function leave(id: string) {
    setError(''); setMsg('');
    try {
      await api(`/api/activities/leave/${id}`, { method: 'POST' });
      setMsg('已取消报名');
      load();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div style={{ ...page, padding: 16, paddingBottom: 70 }}>
      <h1 style={h1}>协会活动</h1>
      {error && <p style={errStyle}>{error}</p>}
      {msg && <p style={okText}>{msg}</p>}
      {rows.length === 0 && <div style={card}>暂无可报名活动</div>}

      {rows.map(a => {
        const full = a.capacity !== null && a.registered_count >= a.capacity;
        const joined = a.my_status === 'registered' || a.my_status === 'attended';
        return (
          <div key={a.id} style={card}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{a.title}</div>
            <div style={{ fontSize: 13, color: '#a08a6c', marginBottom: 4 }}>
              🕘 {new Date(a.start_at).toLocaleString('zh-CN')}
            </div>
            <div style={{ fontSize: 13, color: '#a08a6c', marginBottom: 10 }}>
              📍 {a.location ?? '待定'}　已报名 {a.registered_count}{a.capacity ? `/${a.capacity}` : ''} 人
            </div>
            {joined ? (
              <>
                <div style={{ fontSize: 13, color: '#3d7a3d', marginBottom: 8 }}>
                  {a.my_status === 'attended' ? '✓ 已签到' : '✓ 已报名'}
                </div>
                {a.my_status === 'registered' && (
                  <button style={btnGhost} onClick={() => leave(a.id)}>取消报名</button>
                )}
              </>
            ) : (
              <button style={btn} disabled={full} onClick={() => join(a.id)}>
                {full ? '名额已满' : '立即报名'}
              </button>
            )}
            <button style={{ ...btnGhost, marginTop: 8 }} onClick={() => setViewingPhotos(a.id)}>
              照片回顾
            </button>
          </div>
        );
      })}
      <h2 style={h2}></h2>
    </div>
  );
}
