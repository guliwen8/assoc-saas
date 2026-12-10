import { useEffect, useState } from 'react';
import { api, errText } from '../api';
import { card, h1, h2, input, btn, btnGhost, okText } from '../theme';

interface MyCard {
  id: string;
  name: string;
  phone: string;
  company: string | null;
  title: string | null;
  level: string;
  cardIntro: string | null;
  cardProducts: string | null;
  cardPhonePublic: boolean;
  cardPublic: boolean;
  cardUrl: string;
}

/**
 * 我的名片：查看/编辑本人名片，展示秘书处公开状态与转发链接。
 */
export default function Card() {
  const [data, setData] = useState<MyCard | null>(null);
  const [intro, setIntro] = useState('');
  const [products, setProducts] = useState('');
  const [phonePublic, setPhonePublic] = useState(false);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api<MyCard>('/api/members/my/card')
      .then(d => {
        setData(d);
        setIntro(d.cardIntro ?? '');
        setProducts(d.cardProducts ?? '');
        setPhonePublic(d.cardPhonePublic);
      })
      .catch(e => setMsg(errText(e)));
  }, []);

  const save = async () => {
    setMsg('');
    try {
      await api('/api/members/my/card', {
        method: 'PUT',
        body: JSON.stringify({ cardIntro: intro, cardProducts: products, cardPhonePublic: phonePublic }),
      });
      setMsg('已保存');
      setEditing(false);
      const d = await api<MyCard>('/api/members/my/card');
      setData(d);
    } catch (e) {
      setMsg(errText(e));
    }
  };

  if (msg && !data) return <div style={{ padding: 20 }}>{msg}</div>;
  if (!data) return <div style={{ padding: 20 }}>加载中…</div>;

  return (
    <div style={{ padding: 16, paddingBottom: 80 }}>
      <h1 style={h1}>我的名片</h1>

      <div style={card}>
        <div style={{ fontSize: 18, fontWeight: 600 }}>{data.name}</div>
        <div style={{ color: '#7a5230', fontSize: 14, marginTop: 4 }}>
          {data.company ?? ''}{data.title ? ` · ${data.title}` : ''}
        </div>
        <div style={{ color: '#a08a6c', fontSize: 13, marginTop: 4 }}>
          {data.level === 'vice_president' ? '副会长' : data.level === 'director' ? '理事' : '会员'}
          {data.cardPublic ? ' · 已公开' : ' · 未公开（秘书处审核后可公开）'}
        </div>
        {data.phone && (
          <div style={{ fontSize: 14, marginTop: 8 }}>
            {data.cardPhonePublic ? data.phone : '手机号已隐藏'}
          </div>
        )}
        {data.cardIntro && <div style={{ fontSize: 14, marginTop: 8, whiteSpace: 'pre-wrap' }}>{data.cardIntro}</div>}
        {data.cardProducts && (
          <>
            <div style={{ color: '#7a5230', fontSize: 13, marginTop: 10 }}>主营产品/服务</div>
            <div style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{data.cardProducts}</div>
          </>
        )}
      </div>

      <button style={editing ? btnGhost : btn} onClick={() => setEditing(!editing)}>
        {editing ? '收起编辑' : '编辑名片'}
      </button>

      {editing && (
        <div style={card}>
          <div style={h2}>个人/企业简介</div>
          <textarea style={{ ...input, minHeight: 80 }} value={intro} onChange={e => setIntro(e.target.value)} />
          <div style={h2}>主营产品/服务</div>
          <textarea style={{ ...input, minHeight: 60 }} value={products} onChange={e => setProducts(e.target.value)} />
          <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={phonePublic} onChange={e => setPhonePublic(e.target.checked)} />
            在公开名片中展示手机号
          </label>
          <button style={{ ...btn, marginTop: 12 }} onClick={save}>保存</button>
        </div>
      )}

      {data.cardPublic && (
        <div style={{ ...card, fontSize: 13, color: '#7a5230' }}>
          名片已公开，可从协会企业名录查看。链接：<code>{data.cardUrl}</code>
        </div>
      )}
      {msg && <div style={okText}>{msg}</div>}
    </div>
  );
}
