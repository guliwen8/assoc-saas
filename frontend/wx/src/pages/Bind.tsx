import { useEffect, useState } from 'react';
import { api, errText, type WxStatus } from '../api';
import { card, errText as errStyle, input, btn, h1, page } from '../theme';

/**
 * 绑定页：会员首次从公众号进入时，先拿 OpenID，再填手机号+姓名完成绑定。
 * 真实模式：后端返回微信授权 URL → 跳转 → 回调带回 openid。
 * mock 模式：后端直接返回 openid（开发测试）。
 */
export default function Bind({ onDone }: { onDone: (status: WxStatus) => void }) {
  const [status, setStatus] = useState<WxStatus | null>(null);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function init() {
    try {
      const oauth = await api<{ mock: boolean; openid?: string; url?: string }>('/api/auth/wx/oauth');
      if (!oauth.mock && oauth.url) {
        window.location.href = oauth.url;   // 跳转微信授权
        return;
      }
      const st = await api<WxStatus>('/api/auth/wx/status');
      setStatus(st);
      if (st.bound) onDone(st);
    } catch (e) {
      setError(errText(e));
    }
  }
  useEffect(() => { init(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    if (!tenantId) { setError('请填写协会标识'); return; }
    try {
      await api('/api/auth/wx/bind', {
        method: 'POST',
        body: JSON.stringify({ tenantId, phone, name }),
      });
      setMsg('绑定成功');
      const st = await api<WxStatus>('/api/auth/wx/status');
      setStatus(st);
      onDone(st);
    } catch (e) {
      setError(errText(e));
    }
  }

  if (!status) {
    return <div style={{ ...page, padding: 20 }}><p style={errStyle}>{error || '正在获取微信身份…'}</p></div>;
  }

  return (
    <div style={{ ...page, padding: 16 }}>
      <div style={card}>
        <h1 style={h1}>绑定会员身份</h1>
        <p style={{ color: '#7a5230', fontSize: 14 }}>
          请填写您的手机号与姓名，用于关联协会会员档案。
        </p>
        <form onSubmit={submit}>
          <input style={input} placeholder="手机号" value={phone} onChange={e => setPhone(e.target.value)} />
          <input style={input} placeholder="姓名" value={name} onChange={e => setName(e.target.value)} />
          <input style={input} placeholder="协会标识（如 secretariat@杭州电商协会）" value={tenantId} onChange={e => setTenantId(e.target.value)} />
          {error && <p style={errStyle}>{error}</p>}
          {msg && <p style={{ color: '#3d7a3d', fontSize: 13 }}>{msg}</p>}
          <button style={btn} type="submit">确认绑定</button>
        </form>
      </div>
    </div>
  );
}
