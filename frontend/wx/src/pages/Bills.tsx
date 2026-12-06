import { useEffect, useState } from 'react';
import { api, errText, type MyBill } from '../api';
import { card, errText as errStyle, h1, h2, okText, page, yuan } from '../theme';

/** 我的账单：查看待缴会费并发起支付（开发模式为模拟支付） */
export default function Bills() {
  const [bills, setBills] = useState<MyBill[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setBills(await api<MyBill[]>('/api/billing/my-bills'));
    } catch (e) {
      setError(errText(e));
    }
  }
  useEffect(() => { load(); }, []);

  async function pay(id: string) {
    setError(''); setMsg('');
    try {
      await api(`/api/billing/pay/${id}`, { method: 'POST' });
      setMsg('缴费成功，感谢支持协会工作！');
      load();
    } catch (e) {
      setError(errText(e));
    }
  }

  const pending = bills.filter(b => b.status === 'pending');
  const paid = bills.filter(b => b.status === 'paid');

  return (
    <div style={{ ...page, padding: 16, paddingBottom: 70 }}>
      <h1 style={h1}>我的会费</h1>
      {error && <p style={errStyle}>{error}</p>}
      {msg && <p style={okText}>{msg}</p>}

      <h2 style={h2}>待缴（{pending.length}）</h2>
      {pending.length === 0 && <div style={card}>暂无待缴会费 🎉</div>}
      {pending.map(b => (
        <div key={b.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{b.fee_item_name}</div>
              <div style={{ fontSize: 13, color: '#a08a6c' }}>{b.due_year} 年度</div>
            </div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#c96f2f' }}>¥{yuan(b.amount)}</div>
          </div>
          <button
            style={{ ...btn, marginTop: 12 }}
            onClick={() => pay(b.id)}
          >
            立即缴纳
          </button>
        </div>
      ))}

      <h2 style={h2}>已缴（{paid.length}）</h2>
      {paid.map(b => (
        <div key={b.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{b.fee_item_name}</span>
            <span style={{ color: '#3d7a3d' }}>已缴 ¥{yuan(b.amount)}</span>
          </div>
        </div>
      ))}
      {paid.length === 0 && <div style={card}>暂无缴费记录</div>}
    </div>
  );
}
