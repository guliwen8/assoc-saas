import { useEffect, useState } from 'react';
import Login from './pages/Login';
import Profile from './pages/Profile';
import AdminLayout from './layouts/AdminLayout';
import { api, type Me } from './api';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Me | null>(null);
  const [page, setPage] = useState<'home' | 'profile'>('home');

  function loadMe() {
    api<Me>('/api/auth/me')
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }
  useEffect(loadMe, []);

  if (loading) return <div style={{ padding: 24, color: '#5b3a1e' }}>加载中…</div>;
  if (!me) return <Login onOk={loadMe} />;

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' });
    setMe(null);
    setPage('home');
  }

  return (
    <AdminLayout me={me} onLogout={logout}>
      <div style={{ marginBottom: 16 }}>
        <button style={tabBtn} onClick={() => setPage('home')}>首页</button>
        <button style={tabBtn} onClick={() => setPage('profile')}>账号设置</button>
      </div>
      {page === 'profile'
        ? <Profile onDone={() => { setMe(null); setPage('home'); }} />
        : <div><h2 style={{ color: '#5b3a1e' }}>欢迎，{me.displayName}</h2><p style={{ color: '#7a5230' }}>各业务模块在左侧菜单，建设中。</p></div>}
    </AdminLayout>
  );
}

const tabBtn: React.CSSProperties = {
  padding: '6px 14px', marginRight: 8, background: '#fff', border: '1px solid #d9c5a7',
  borderRadius: 6, color: '#5b3a1e', cursor: 'pointer',
};
