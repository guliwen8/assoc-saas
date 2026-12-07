import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface CodeRow {
  id: string;
  account_name: string;
  image_url: string;
  note: string;
}

interface PendingBill {
  id: string;
  amount: number;
  submitted_at: string | null;
  pay_note: string | null;
  member_name: string;
  phone: string | null;
}

function yuan(fen: number): string {
  return (fen / 100).toFixed(2);
}

export default function PaymentCode() {
  const [code, setCode] = useState<CodeRow | null>(null);
  const [accountName, setAccountName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<PendingBill[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const c = await api<CodeRow | null>('/api/billing/payment-code');
      setCode(c);
      setAccountName(c?.account_name ?? '');
      setImageUrl(c?.image_url ?? '');
      setNote(c?.note ?? '');
      setPending(await api<PendingBill[]>('/api/billing/pending-confirm'));
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/billing/payment-code', {
        method: 'PUT',
        body: JSON.stringify({ accountName, imageUrl, note }),
      });
      setMsg('收款码已保存');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '请填写收款码图片地址' : err.code) : '网络异常');
    }
  }

  async function act(id: string, action: 'confirm' | 'reject') {
    setError(''); setMsg('');
    await api(`/api/billing/${action}/${id}`, { method: 'POST' });
    setMsg(action === 'confirm' ? '已确认到账' : '已驳回');
    load();
  }

  return (
    <div>
      <h2 style={h2}>收款码与核销</h2>

      <h3 style={h3}>收款码配置</h3>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 520 }}>
        <input style={input} placeholder="收款人（个人微信昵称）" value={accountName} onChange={e => setAccountName(e.target.value)} />
        <input style={input} placeholder="图片地址，如 /payment-codes/shaoxing-ai-qr.png" value={imageUrl} onChange={e => setImageUrl(e.target.value)} />
        <textarea style={{ ...input, minHeight: 60 }} placeholder="会员端提示，如：请备注姓名手机号" value={note} onChange={e => setNote(e.target.value)} />
        <button style={btn} type="submit">保存收款码</button>
      </form>
      {code && (
        <div style={card}>
          <div style={{ fontSize: 13, color: '#7a5230', marginBottom: 8 }}>当前收款码预览：</div>
          <img src={code.image_url} alt="收款码" style={{ width: 180, height: 180, objectFit: 'contain' }} />
        </div>
      )}
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}

      <h3 style={h3}>待核销（{pending.length}）</h3>
      {pending.length === 0 && <div style={card}>暂无待核销账单</div>}
      {pending.map(b => (
        <div key={b.id} style={row}>
          <div style={{ flex: 1 }}>
            <b style={{ color: '#5b3a1e' }}>{b.member_name}</b>
            <span style={detail}>　{b.phone ?? ''}　¥{yuan(b.amount)}</span>
            <div style={detail}>提交时间：{b.submitted_at ? new Date(b.submitted_at).toLocaleString('zh-CN') : '—'}</div>
            {b.pay_note && <div style={detail}>会员备注：{b.pay_note}</div>}
          </div>
          <button style={miniBtn} onClick={() => act(b.id, 'confirm')}>确认到账</button>
          <button style={miniBtn} onClick={() => act(b.id, 'reject')}>驳回</button>
        </div>
      ))}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const card: React.CSSProperties = { background: '#fffaf3', border: '1px solid #e8d9c5', borderRadius: 10, padding: 14, marginTop: 12 };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', alignSelf: 'flex-start' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer', marginLeft: 6 };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const detail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
