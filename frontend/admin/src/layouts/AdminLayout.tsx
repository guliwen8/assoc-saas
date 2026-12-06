import type { ReactNode } from 'react';
import type { Me } from '../api';

/** 侧边栏菜单定义：role 为可见角色；enabled=false 表示模块未建设，点击灰置提示 */
const MENU: Array<{ key: string; label: string; roles: Array<Me['role']>; enabled: boolean }> = [
  { key: 'members', label: '会员管理', roles: ['admin', 'staff'], enabled: false },
  { key: 'billing', label: '会费收缴', roles: ['admin'], enabled: false },
  { key: 'activities', label: '活动管理', roles: ['admin', 'staff'], enabled: false },
  { key: 'portal', label: '协会门户', roles: ['admin', 'staff'], enabled: false },
  { key: 'notifications', label: '消息通知', roles: ['admin', 'staff'], enabled: false },
  { key: 'org', label: '组织架构', roles: ['admin', 'staff'], enabled: false },
  { key: 'marketplace', label: '供需对接', roles: ['admin', 'staff'], enabled: false },
  { key: 'dashboard', label: '数据看板', roles: ['admin'], enabled: false },
  { key: 'ai', label: 'AI 秘书', roles: ['admin', 'staff'], enabled: false },
];

export default function AdminLayout({ me, children, onLogout }: { me: Me; children?: ReactNode; onLogout: () => void }) {
  return (
    <div style={shell}>
      <aside style={sidebar}>
        <div style={brand}>商协会云</div>
        <div style={tenant}>{me.displayName}</div>
        <nav>
          {MENU.filter(m => m.roles.includes(me.role)).map(m => (
            <div
              key={m.key}
              style={m.enabled ? menuItem : menuItemDisabled}
              onClick={() => { if (!m.enabled) alert('模块建设中，敬请期待'); }}
            >
              {m.label}
            </div>
          ))}
        </nav>
        <button style={logoutBtn} onClick={onLogout}>退出登录</button>
      </aside>
      <main style={main}>{children}</main>
    </div>
  );
}

const shell: React.CSSProperties = { display: 'flex', minHeight: '100vh', background: '#faf6f0' };
const sidebar: React.CSSProperties = {
  width: 220, background: '#fffaf3', borderRight: '1px solid #e8d9c5',
  padding: 20, display: 'flex', flexDirection: 'column', gap: 4,
};
const brand: React.CSSProperties = { fontSize: 20, fontWeight: 700, color: '#c96f2f', marginBottom: 4 };
const tenant: React.CSSProperties = { fontSize: 13, color: '#7a5230', marginBottom: 16 };
const menuItem: React.CSSProperties = { padding: '9px 12px', borderRadius: 8, color: '#5b3a1e', cursor: 'pointer', fontSize: 14 };
const menuItemDisabled: React.CSSProperties = { ...menuItem, color: '#c9b394' };
const logoutBtn: React.CSSProperties = {
  marginTop: 'auto', padding: '8px 0', background: 'transparent', border: '1px solid #d9c5a7',
  borderRadius: 8, color: '#7a5230', cursor: 'pointer',
};
const main: React.CSSProperties = { flex: 1, padding: 28 };
