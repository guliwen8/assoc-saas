import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface Overview {
  members: { total: number; new_this_month: number };
  billing: { receivable: number; received: number; pending_count: number; rate_percent: number | null };
  notifications: { sent_this_month: number };
}

interface TrendPoint {
  month: string;
  new_members: number;
  paid_amount: number;
}

function yuan(fen: number): string {
  return (fen / 100).toFixed(2);
}

export default function Dashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api<Overview>('/api/dashboard/overview'),
      api<TrendPoint[]>('/api/dashboard/trend'),
    ])
      .then(([o, t]) => { setOverview(o); setTrend(t); })
      .catch(err => setError(err instanceof ApiError ? err.code : '网络异常'));
  }, []);

  if (error) return <p style={err}>{error}</p>;
  if (!overview) return <p style={{ color: '#7a5230' }}>加载中…</p>;

  const maxPaid = Math.max(...trend.map(t => t.paid_amount), 1);

  return (
    <div>
      <h2 style={h2}>数据看板</h2>

      <div style={statsRow}>
        <div style={statCard}>
          <div style={statNum}>{overview.members.total}</div>
          <div style={statLabel}>会员总数</div>
        </div>
        <div style={statCard}>
          <div style={statNum}>+{overview.members.new_this_month}</div>
          <div style={statLabel}>本月新增会员</div>
        </div>
        <div style={statCard}>
          <div style={statNum}>{overview.billing.rate_percent === null ? '—' : `${overview.billing.rate_percent}%`}</div>
          <div style={statLabel}>会费收缴率</div>
        </div>
        <div style={statCard}>
          <div style={statNum}>¥{yuan(overview.billing.received)}</div>
          <div style={statLabel}>实收会费</div>
        </div>
        <div style={statCard}>
          <div style={statNum}>{overview.billing.pending_count}</div>
          <div style={statLabel}>待缴账单</div>
        </div>
        <div style={statCard}>
          <div style={statNum}>{overview.notifications.sent_this_month}</div>
          <div style={statLabel}>本月通知</div>
        </div>
      </div>

      <h3 style={h3}>近 6 个月趋势</h3>
      <div style={chartBox}>
        {trend.map(t => (
          <div key={t.month} style={chartCol}>
            <div style={chartBarWrap}>
              <div style={{ ...chartBar, height: `${Math.max((t.paid_amount / maxPaid) * 120, 4)}px` }} title={`¥${yuan(t.paid_amount)}`} />
            </div>
            <div style={chartLabel}>{t.month.slice(5)}月</div>
            <div style={chartValue}>{t.new_members > 0 ? `+${t.new_members}人` : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const statsRow: React.CSSProperties = { display: 'flex', gap: 12, margin: '12px 0', flexWrap: 'wrap' };
const statCard: React.CSSProperties = { background: '#fffaf3', border: '1px solid #e8d9c5', borderRadius: 10, padding: '14px 22px', textAlign: 'center', minWidth: 110 };
const statNum: React.CSSProperties = { fontSize: 22, fontWeight: 700, color: '#c96f2f' };
const statLabel: React.CSSProperties = { fontSize: 12, color: '#7a5230', marginTop: 4 };
const chartBox: React.CSSProperties = { display: 'flex', gap: 18, alignItems: 'flex-end', background: '#fffaf3', border: '1px solid #e8d9c5', borderRadius: 10, padding: 20 };
const chartCol: React.CSSProperties = { textAlign: 'center' };
const chartBarWrap: React.CSSProperties = { height: 120, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' };
const chartBar: React.CSSProperties = { width: 28, background: '#c96f2f', borderRadius: '6px 6px 0 0' };
const chartLabel: React.CSSProperties = { fontSize: 12, color: '#7a5230', marginTop: 6 };
const chartValue: React.CSSProperties = { fontSize: 11, color: '#a0642f' };
const err: React.CSSProperties = { color: '#b3402a' };
