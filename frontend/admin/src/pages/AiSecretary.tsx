import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface Binding {
  group_id: string;
  group_name: string;
  source: string;
}

export default function AiSecretary() {
  const [enabled, setEnabled] = useState(false);
  const [persona, setPersona] = useState('');
  const [bindings, setBindings] = useState<Binding[]>([]);
  const [groupId, setGroupId] = useState('');
  const [groupName, setGroupName] = useState('');
  const [source, setSource] = useState('personal');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const cfg = await api<{ enabled: boolean; persona: string; bindings: Binding[] }>('/api/ai/config');
      setEnabled(cfg.enabled);
      setPersona(cfg.persona);
      setBindings(cfg.bindings);
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/ai/config', { method: 'PUT', body: JSON.stringify({ enabled, persona }) });
      setMsg('配置已保存');
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '人格设定不能为空' : err.code) : '网络异常');
    }
  }

  async function bind(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/ai/bindings', { method: 'POST', body: JSON.stringify({ groupId, groupName, source }) });
      setMsg('群已绑定');
      setGroupId(''); setGroupName('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'VALIDATION_ERROR' ? '群 ID 必填或已被其他协会绑定' : err.code) : '网络异常');
    }
  }

  async function unbind(gid: string) {
    await api(`/api/ai/bindings/${encodeURIComponent(gid)}`, { method: 'DELETE' });
    load();
  }

  return (
    <div>
      <h2 style={h2}>AI 秘书</h2>

      <h3 style={h3}>机器人配置</h3>
      <form onSubmit={saveConfig} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 520 }}>
        <label style={{ fontSize: 13, color: '#7a5230' }}>
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> 启用 AI 秘书
        </label>
        <textarea style={{ ...input, minHeight: 70 }} placeholder="人格设定，如：我是协会的贴心秘书小蜜，回答简洁热情。" value={persona} onChange={e => setPersona(e.target.value)} />
        <button style={btn} type="submit">保存配置</button>
      </form>
      <p style={{ color: '#7a5230', fontSize: 13 }}>群消息能力依赖机器人桥接（.env 配 BRIDGE_TOKEN 与你的自研机器人对接）；LLM 走 .env 的 LLM_API_KEY，未配置时为演示模式。</p>

      <h3 style={h3}>绑定协会群（{bindings.length}）</h3>
      <form onSubmit={bind} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <input style={input} placeholder="群 ID（机器人上报）" value={groupId} onChange={e => setGroupId(e.target.value)} />
        <input style={input} placeholder="群名称" value={groupName} onChange={e => setGroupName(e.target.value)} />
        <select style={input} value={source} onChange={e => setSource(e.target.value)}>
          <option value="personal">个人微信群</option>
          <option value="wecom">企微群</option>
        </select>
        <button style={btn} type="submit">绑定</button>
      </form>
      {bindings.map(b => (
        <div key={b.group_id} style={row}>
          <span style={{ flex: 1, color: '#5b3a1e', fontSize: 14 }}>
            <b>{b.group_name || b.group_id}</b>
            <span style={{ color: '#7a5230', fontSize: 13 }}>　{b.source === 'wecom' ? '企微群' : '个人微信群'}</span>
          </span>
          <button style={miniBtn} onClick={() => unbind(b.group_id)}>解绑</button>
        </div>
      ))}
      {bindings.length === 0 && <p style={{ color: '#7a5230', fontSize: 13 }}>暂无绑定群。绑定机器人在的群 ID 后，群里发消息即可触发秘书。</p>}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', alignSelf: 'flex-start' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer', marginLeft: 6 };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
