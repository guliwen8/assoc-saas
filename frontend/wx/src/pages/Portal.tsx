import { useEffect, useState } from 'react';
import { api, errText, type PortalPost } from '../api';
import { card, errText as errStyle, h1, h2, page } from '../theme';

/** 协会门户：公开浏览简介与动态公告（无需登录） */
export default function Portal({ tenantId }: { tenantId: string }) {
  const [intro, setIntro] = useState('');
  const [contact, setContact] = useState('');
  const [posts, setPosts] = useState<PortalPost[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!tenantId) return;
    Promise.all([
      api<{ intro: string; contact: string }>(`/api/portal/public/profile?tenantId=${encodeURIComponent(tenantId)}`),
      api<PortalPost[]>(`/api/portal/public/posts?tenantId=${encodeURIComponent(tenantId)}`),
    ])
      .then(([p, list]) => {
        setIntro(p.intro); setContact(p.contact); setPosts(list);
      })
      .catch(e => setError(errText(e)));
  }, [tenantId]);

  const notices = posts.filter(p => p.kind === 'notice');
  const news = posts.filter(p => p.kind === 'post');

  return (
    <div style={{ ...page, padding: 16, paddingBottom: 70 }}>
      <h1 style={h1}>协会主页</h1>
      {error && <p style={errStyle}>{error}</p>}

      {intro && (
        <div style={card}>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.7 }}>{intro}</div>
          {contact && <div style={{ fontSize: 13, color: '#a08a6c', marginTop: 10 }}>联系我们：{contact}</div>}
        </div>
      )}

      {notices.length > 0 && (
        <>
          <h2 style={h2}>公告</h2>
          {notices.map(p => (
            <div key={p.id} style={{ ...card, borderLeft: '3px solid #c96f2f' }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{p.title}</div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.7 }}>{p.content}</div>
              <div style={{ fontSize: 12, color: '#c9b394', marginTop: 8 }}>
                {new Date(p.published_at).toLocaleDateString('zh-CN')}
              </div>
            </div>
          ))}
        </>
      )}

      <h2 style={h2}>协会动态</h2>
      {news.length === 0 && !error && <div style={card}>暂无动态</div>}
      {news.map(p => (
        <div key={p.id} style={card}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{p.title}</div>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.7 }}>{p.content}</div>
          <div style={{ fontSize: 12, color: '#c9b394', marginTop: 8 }}>
            {new Date(p.published_at).toLocaleDateString('zh-CN')}
          </div>
        </div>
      ))}
    </div>
  );
}
