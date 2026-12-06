import { useState } from 'react';
import { api, errText } from '../api';
import { btn, card, errText as errStyle, h1, input, okText, page } from '../theme';

/** 入会申请：会员填写资料提交，秘书处审批 */
export default function Apply({ tenantId, onDone }: { tenantId: string; onDone?: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/auth/wx/apply', {
        method: 'POST',
        body: JSON.stringify({ tenantId, name, phone, company, title }),
      });
      setMsg('申请已提交，请等待秘书处审核。');
      setName(''); setPhone(''); setCompany(''); setTitle('');
      onDone?.();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div style={{ ...page, padding: 16, paddingBottom: 70 }}>
      <h1 style={h1}>申请入会</h1>
      <div style={card}>
        <form onSubmit={submit}>
          <input style={input} placeholder="姓名 *" value={name} onChange={e => setName(e.target.value)} />
          <input style={input} placeholder="手机号 *" value={phone} onChange={e => setPhone(e.target.value)} />
          <input style={input} placeholder="企业名称" value={company} onChange={e => setCompany(e.target.value)} />
          <input style={input} placeholder="职务" value={title} onChange={e => setTitle(e.target.value)} />
          {error && <p style={errStyle}>{error}</p>}
          {msg && <p style={okText}>{msg}</p>}
          <button style={btn} type="submit">提交申请</button>
        </form>
      </div>
    </div>
  );
}
