import { useEffect, useState } from 'react';
import { api, type WxStatus } from './api';
import Bind from './pages/Bind';
import Portal from './pages/Portal';
import Bills from './pages/Bills';
import Activities from './pages/Activities';
import Apply from './pages/Apply';
import Card from './pages/Card';
import Messages from './pages/Messages';
import { page, tabItem, tabItemActive, tabs } from './theme';

type Tab = 'portal' | 'bills' | 'activities' | 'card' | 'messages' | 'apply';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'portal', label: '协会主页' },
  { key: 'bills', label: '我的会费' },
  { key: 'activities', label: '活动报名' },
  { key: 'card', label: '我的名片' },
  { key: 'messages', label: '消息' },
  { key: 'apply', label: '申请入会' },
];

export default function App() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<WxStatus | null>(null);
  const [tab, setTab] = useState<Tab>('portal');
  const [tenantId, setTenantId] = useState('');

  useEffect(() => {
    // 从 URL 查询参数取协会标识（公众号菜单链接携带），或用绑定关系里的租户
    const q = new URLSearchParams(window.location.search);
    setTenantId(q.get('tenantId') ?? '');
    api<WxStatus>('/api/auth/wx/status')
      .then(setStatus)
      .catch(() => setStatus(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ ...page, padding: 20 }}>加载中…</div>;

  // 未绑定：先完成绑定（绑定后才可看账单/活动/申请）
  if (!status || !status.bound) {
    return <Bind onDone={st => { setStatus(st); if (!tenantId && st.binding?.tenant_id) setTenantId(st.binding.tenant_id); }} />;
  }

  const tid = tenantId || status.binding?.tenant_id || '';

  return (
    <div style={page}>
      {tab === 'portal' && <Portal tenantId={tid} />}
      {tab === 'bills' && <Bills />}
      {tab === 'activities' && <Activities />}
      {tab === 'card' && <Card />}
      {tab === 'messages' && <Messages />}
      {tab === 'apply' && <Apply tenantId={tid} />}

      <nav style={tabs}>
        {TABS.map(t => (
          <div key={t.key} style={tab === t.key ? tabItemActive : tabItem} onClick={() => setTab(t.key)}>
            {t.label}
          </div>
        ))}
      </nav>
    </div>
  );
}
