import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface PostRow {
  id: string;
  title: string;
  content: string;
  kind: 'post' | 'notice';
  pinned: number;
  published_at: string;
}

export default function Portal() {
  const [intro, setIntro] = useState('');
  const [contact, setContact] = useState('');
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [kind, setKind] = useState<'post' | 'notice'>('post');
  const [pinned, setPinned] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const profile = await api<{ intro: string; contact: string }>('/api/portal/profile');
      setIntro(profile.intro); setContact(profile.contact);
      setPosts(await api<PostRow[]>('/api/portal/posts'));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    await api('/api/portal/profile', { method: 'PUT', body: JSON.stringify({ intro, contact }) });
    setMsg('简介已保存');
  }

  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/portal/posts', { method: 'POST', body: JSON.stringify({ title, content, kind, pinned }) });
      setMsg('已发布');
      setTitle(''); setContent(''); setPinned(false);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '标题和内容必填' : err.code) : '网络异常');
    }
  }

  async function del(id: string) {
    await api(`/api/portal/posts/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div>
      <h2 style={h2}>协会门户</h2>

      <h3 style={h3}>协会简介</h3>
      <form onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560 }}>
        <textarea style={{ ...input, minHeight: 80 }} placeholder="协会简介" value={intro} onChange={e => setIntro(e.target.value)} />
        <input style={input} placeholder="联系方式" value={contact} onChange={e => setContact(e.target.value)} />
        <button style={btn} type="submit">保存简介</button>
      </form>

      <h3 style={h3}>发布动态 / 公告</h3>
      <form onSubmit={createPost} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <select style={input} value={kind} onChange={e => setKind(e.target.value as 'post' | 'notice')}>
            <option value="post">动态</option>
            <option value="notice">公告</option>
          </select>
          <label style={{ fontSize: 13, color: '#7a5230', alignSelf: 'center' }}>
            <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} /> 置顶
          </label>
        </div>
        <input style={input} placeholder="标题" value={title} onChange={e => setTitle(e.target.value)} />
        <textarea style={{ ...input, minHeight: 80 }} placeholder="内容" value={content} onChange={e => setContent(e.target.value)} />
        <button style={btn} type="submit">发布</button>
      </form>
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}

      <h3 style={h3}>已发布内容（{posts.length}）</h3>
      {posts.map(p => (
        <div key={p.id} style={row}>
          <div style={{ flex: 1 }}>
            <b style={{ color: '#5b3a1e' }}>{p.pinned ? '【置顶】' : ''}{p.title}</b>
            <span style={detail}>　{p.kind === 'notice' ? '公告' : '动态'}　{new Date(p.published_at).toLocaleDateString('zh-CN')}</span>
          </div>
          <button style={miniBtn} onClick={() => del(p.id)}>删除</button>
        </div>
      ))}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', alignSelf: 'flex-start' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const detail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
