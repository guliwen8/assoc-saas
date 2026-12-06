import { useEffect, useState } from 'react';
import Login from './pages/Login';
import TenantList from './pages/TenantList';
import { api } from './api';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    api('/api/auth/me')
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24, color: '#5b3a1e' }}>加载中…</div>;
  return authed ? <TenantList /> : <Login />;
}
