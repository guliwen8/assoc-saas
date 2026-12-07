import { useEffect, useState } from 'react';
import { api, errText, type MyBill } from '../api';
import { btn, btnGhost, card, errText as errStyle, h1, h2, input, okText, page, yuan } from '../theme';

interface CodeRow {
  image_url: string;
  account_name: string;
  note: string;
}

/** 我的账单：查看待缴会费并发起支付（开发模式为模拟支付） */
export default function Bills() {
  const [bills, setBills] = useState<MyBill[]>([]);
  const [code, setCode] = useState<CodeRow | null>(null);
  const [paying, setPaying] = useState<MyBill | null>(null);
  const [payNote, setPayNote] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setBills(await api<MyBill[]>('/api/billing/my-bills'));
    } catch (e) {
      setError(errText(e));
    }
    try {
      setCode(await api<CodeRow>('/api/billing/my/payment-code'));
    } catch {
      setCode(null);   // 未配置收款码时走模拟支付
    }
  }
  useEffect(() => { load(); }, []);

  // 模拟支付（开发模式或未配置收款码时）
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

  // 打开扫码付款面板
  function openQr(bill: MyBill) {
    setPaying(bill); setPayNote(''); setError(''); setMsg('');
  }

  // 提交"已付款"，等待秘书处核销
  async function submitPaid() {
    if (!paying) return;
    setError(''); setMsg('');
    try {
      await api(`/api/billing/submit-payment/${paying.id}`, {
        method: 'POST',
        body: JSON.stringify({ note: payNote }),
      });
      setMsg('已提交付款信息，秘书处核对后将为您核销');
      setPaying(null);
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
          {code ? (
            <button style={{ ...btn, marginTop: 12 }} onClick={() => openQr(b)}>
              扫码缴纳 ¥{yuan(b.amount)}
            </button>
          ) : (
            <button style={{ ...btn, marginTop: 12 }} onClick={() => pay(b.id)}>
              立即缴纳
            </button>
          )}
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

      {paying && code && (
        <div style={card}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>
            扫码支付 ¥{yuan(paying.amount)}
          </div>
          <img
            src={code.image_url}
            alt="收款码"
            style={{ width: 200, height: 200, objectFit: 'contain', display: 'block', margin: '0 auto 10px' }}
          />
          {code.account_name && (
            <div style={{ fontSize: 13, color: '#7a5230', textAlign: 'center', marginBottom: 6 }}>
              收款人：{code.account_name}
            </div>
          )}
          {code.note && (
            <div style={{ fontSize: 13, color: '#c96f2f', textAlign: 'center', marginBottom: 10 }}>{code.note}</div>
          )}
          <input
            style={input}
            placeholder="付款后填写备注（如已转账 500 元）"
            value={payNote}
            onChange={e => setPayNote(e.target.value)}
          />
          <button style={btn} onClick={submitPaid}>我已完成付款</button>
          <button style={{ ...btnGhost, marginTop: 8 }} onClick={() => setPaying(null)}>取消</button>
        </div>
      )}
    </div>
  );
}
