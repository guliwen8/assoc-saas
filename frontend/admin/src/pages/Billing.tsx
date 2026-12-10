import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface FeeItem {
  id: string;
  name: string;
  year: number;
  amount_regular: number;
  amount_director: number;
  amount_vice: number;
  status: string;
  auto_renew?: number;
}

interface BillRow {
  id: string;
  amount: number;
  status: 'pending' | 'paid' | 'void';
  member_name: string;
  level: string;
  fee_item_name: string;
  paid_at: string | null;
}

interface Stats {
  receivable: number;
  received: number;
  outstanding: number;
  paid_count: number;
  pending_count: number;
}

const LEVEL_TEXT: Record<string, string> = {
  regular: '普通会员',
  director: '理事',
  vice_president: '副会长',
};

/** 分转元显示 */
function yuan(fen: number): string {
  return (fen / 100).toFixed(2);
}

export default function Billing() {
  const [feeItems, setFeeItems] = useState<FeeItem[]>([]);
  const [bills, setBills] = useState<BillRow[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [name, setName] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [amountRegular, setAmountRegular] = useState('');
  const [amountDirector, setAmountDirector] = useState('');
  const [amountVice, setAmountVice] = useState('');
  const [autoRenew, setAutoRenew] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setFeeItems(await api<FeeItem[]>('/api/billing/fee-items'));
      setBills(await api<BillRow[]>('/api/billing/bills'));
      setStats(await api<Stats>('/api/billing/stats'));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function createFeeItem(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/billing/fee-items', {
        method: 'POST',
        body: JSON.stringify({
          name, year,
          amountRegular: Math.round(Number(amountRegular) * 100),
          amountDirector: Math.round(Number(amountDirector) * 100),
          amountVice: Math.round(Number(amountVice) * 100),
          autoRenew,
        }),
      });
      setMsg('费项已创建');
      setName(''); setAmountRegular(''); setAmountDirector(''); setAmountVice(''); setAutoRenew(false);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '请完整填写且金额大于 0' : err.code) : '网络异常');
    }
  }

  async function generateBills(feeItemId: string) {
    setMsg(''); setError('');
    const r = await api<{ created: number }>('/api/billing/bills/generate', { method: 'POST', body: JSON.stringify({ feeItemId }) });
    setMsg(`已生成 ${r.created} 张账单`);
    load();
  }

  async function runAutoGenerate() {
    setMsg(''); setError('');
    try {
      const r = await api<{ year: number; rolled: number; bills: number }>('/api/billing/auto-generate/run', { method: 'POST' });
      setMsg(`本年度账单处理完成：滚动费项 ${r.rolled} 个，新增账单 ${r.bills} 张`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }

  async function runDunning() {
    const r = await api<{ sent: number }>('/api/billing/dunning/run', { method: 'POST' });
    setMsg(`已生成 ${r.sent} 条催缴记录`);
    load();
  }

  return (
    <div>
      <h2 style={h2}>会费收缴</h2>

      {stats && (
        <div style={statsRow}>
          <div style={statCard}><div style={statNum}>¥{yuan(stats.receivable)}</div><div style={statLabel}>应收</div></div>
          <div style={statCard}><div style={statNum}>¥{yuan(stats.received)}</div><div style={statLabel}>实收</div></div>
          <div style={statCard}><div style={statNum}>¥{yuan(stats.outstanding)}</div><div style={statLabel}>欠收</div></div>
          <div style={statCard}><div style={statNum}>{stats.paid_count}/{stats.paid_count + stats.pending_count}</div><div style={statLabel}>已缴/应缴笔数</div></div>
        </div>
      )}

      <h3 style={h3}>费项</h3>
      <form onSubmit={createFeeItem} style={formRow}>
        <input style={input} placeholder="费项名，如 2026 年度会费" value={name} onChange={e => setName(e.target.value)} />
        <input style={input} placeholder="年度" type="number" value={year} onChange={e => setYear(Number(e.target.value))} />
        <input style={input} placeholder="普通会员(元)" type="number" value={amountRegular} onChange={e => setAmountRegular(e.target.value)} />
        <input style={input} placeholder="理事(元)" type="number" value={amountDirector} onChange={e => setAmountDirector(e.target.value)} />
        <input style={input} placeholder="副会长(元)" type="number" value={amountVice} onChange={e => setAmountVice(e.target.value)} />
        <label style={{ fontSize: 13, color: '#5b3a1e', display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={autoRenew} onChange={e => setAutoRenew(e.target.checked)} />
          每年自动生成
        </label>
        <button style={btn} type="submit">创建费项</button>
      </form>
      {feeItems.map(f => (
        <div key={f.id} style={feeRow}>
          <b style={{ color: '#5b3a1e' }}>{f.name}</b>
          <span style={feeDetail}>普通 ¥{yuan(f.amount_regular)} / 理事 ¥{yuan(f.amount_director)} / 副会长 ¥{yuan(f.amount_vice)}</span>
          {f.auto_renew ? <span style={autoTag}>每年自动</span> : null}
          <button style={miniBtn} onClick={() => generateBills(f.id)}>批量生成账单</button>
        </div>
      ))}

      <h3 style={h3}>账单</h3>
      <button style={miniBtn} onClick={runAutoGenerate}>生成本年度账单</button>
      <button style={miniBtn} onClick={runDunning}>一键催缴（超期待缴）</button>
      <table style={table}>
        <thead>
          <tr><th style={th}>会员</th><th style={th}>费项</th><th style={th}>等级</th><th style={th}>金额</th><th style={th}>状态</th><th style={th}>缴款时间</th></tr>
        </thead>
        <tbody>
          {bills.map(b => (
            <tr key={b.id}>
              <td style={td}>{b.member_name}</td>
              <td style={td}>{b.fee_item_name}</td>
              <td style={td}>{LEVEL_TEXT[b.level]}</td>
              <td style={td}>¥{yuan(b.amount)}</td>
              <td style={td}>{b.status === 'paid' ? '已缴' : b.status === 'pending' ? '待缴' : '已作废'}</td>
              <td style={td}>{b.paid_at ? new Date(b.paid_at).toLocaleString('zh-CN') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const statsRow: React.CSSProperties = { display: 'flex', gap: 12, margin: '12px 0', flexWrap: 'wrap' };
const statCard: React.CSSProperties = { background: '#fffaf3', border: '1px solid #e8d9c5', borderRadius: 10, padding: '12px 20px', textAlign: 'center' };
const statNum: React.CSSProperties = { fontSize: 20, fontWeight: 700, color: '#c96f2f' };
const statLabel: React.CSSProperties = { fontSize: 12, color: '#7a5230' };
const formRow: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9', width: 150 };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer', marginLeft: 8 };
const table: React.CSSProperties = { borderCollapse: 'collapse', width: '100%', background: '#fffaf3', marginTop: 12 };
const th: React.CSSProperties = { textAlign: 'left', padding: 10, borderBottom: '2px solid #e8d9c5', color: '#7a5230' };
const td: React.CSSProperties = { padding: 10, borderBottom: '1px solid #f0e5d3', color: '#5b3a1e', fontSize: 14 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
const feeRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const feeDetail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const autoTag: React.CSSProperties = { fontSize: 12, color: '#3d7a3d', background: '#eaf3ea', borderRadius: 6, padding: '2px 8px' };
