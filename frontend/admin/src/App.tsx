import { useEffect, useState } from 'react';
import Login from './pages/Login';
import Profile from './pages/Profile';
import Members from './pages/Members';
import Billing from './pages/Billing';
import PaymentCode from './pages/PaymentCode';
import Dashboard from './pages/Dashboard';
import Activities from './pages/Activities';
import Portal from './pages/Portal';
import Org from './pages/Org';
import Marketplace from './pages/Marketplace';
import AiSecretary from './pages/AiSecretary';
import AdminLayout, { type PageKey } from './layouts/AdminLayout';
import { api, type Me } from './api';



export default function App() {
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Me | null>(null);
  const [page, setPage] = useState<PageKey>('home');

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
    <AdminLayout me={me} onLogout={logout} active={page} onNav={setPage}>
      {page === 'profile'
        ? <Profile onDone={() => { setMe(null); setPage('home'); }} />
        : page === 'members'
          ? <Members />
          : page === 'billing'
            ? <Billing />
            : page === 'payment-code'
              ? <PaymentCode />
            : page === 'dashboard'
              ? <Dashboard />
              : page === 'activities'
                ? <Activities />
                : page === 'portal'
                  ? <Portal />
                  : page === 'org'
                    ? <Org />
                    : page === 'marketplace'
                      ? <Marketplace />
                      : page === 'ai'
                        ? <AiSecretary />
                        : <div><h2 style={{ color: '#5b3a1e' }}>欢迎，{me.displayName}</h2><p style={{ color: '#7a5230' }}>请从左侧菜单进入各业务模块。</p></div>}
    </AdminLayout>
  );
}
