import { useEffect, useState } from 'react';
import { api, errText } from '../api';
import { card, h1 } from '../theme';

interface Photo {
  id: string;
  url: string;
  caption: string | null;
  created_at: string;
}

/**
 * 活动照片回顾：按活动浏览照片墙（无需会员身份，公开接口）。
 */
export default function Photos({ activityId, onBack }: { activityId: string; onBack: () => void }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api<Photo[]>(`/api/activities/public/${activityId}/photos`)
      .then(setPhotos)
      .catch(e => setMsg(errText(e)));
  }, [activityId]);

  return (
    <div style={{ padding: 16, paddingBottom: 80 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <button
          style={{ background: 'none', border: 'none', color: '#c96f2f', fontSize: 15, cursor: 'pointer', padding: 0 }}
          onClick={onBack}
        >
          ← 返回活动
        </button>
      </div>
      <h1 style={h1}>活动照片回顾</h1>
      {msg && <div style={{ color: '#b3402a', fontSize: 13 }}>{msg}</div>}
      {!photos && !msg && <div>加载中…</div>}

      {photos && photos.length === 0 && <div style={card}>该活动暂无照片</div>}

      {photos && photos.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {photos.map(p => (
            <div key={p.id} style={{ ...card, padding: 8, marginBottom: 0 }}>
              <img
                src={p.url}
                alt={p.caption ?? '活动照片'}
                style={{ width: '100%', borderRadius: 8, display: 'block', objectFit: 'cover' }}
              />
              {p.caption && <div style={{ fontSize: 12, color: '#7a5230', marginTop: 6 }}>{p.caption}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
