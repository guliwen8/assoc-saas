import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';

interface UnitRow {
  id: string;
  parent_id: string | null;
  name: string;
  unit_type: string;
}

interface MemberAttach {
  om_id: string;
  unit_id: string;
  title_in_unit: string;
  member_id: string;
  member_name: string;
  company: string | null;
}

const UNIT_TYPE_TEXT: Record<string, string> = {
  council: '理事会',
  secretariat: '秘书处',
  branch: '分会',
  committee: '专业委员会',
};

export default function Org() {
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [members, setMembers] = useState<MemberAttach[]>([]);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [unitType, setUnitType] = useState('branch');
  const [attachUnitId, setAttachUnitId] = useState('');
  const [attachTitle, setAttachTitle] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const tree = await api<{ units: UnitRow[]; members: MemberAttach[] }>('/api/org/tree');
      setUnits(tree.units);
      setMembers(tree.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.code : '网络异常');
    }
  }
  useEffect(() => { load(); }, []);

  async function createUnit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api('/api/org/units', {
        method: 'POST',
        body: JSON.stringify({ name, parentId: parentId || undefined, unitType }),
      });
      setMsg('单元已创建');
      setName('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'NOT_FOUND' ? '父级单元不存在' : err.code) : '网络异常');
    }
  }

  async function attachMember(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    if (!attachUnitId) { setError('请选择单元'); return; }
    try {
      const target = units.find(u => u.id === attachUnitId);
      // 简化：按姓名匹配第一个会员（正式交互为搜索选择，V1.1 优化）
      const listResp = await api<Array<{ id: string; name: string }>>('/api/members');
      const member = listResp.find(m => attachTitle && m.name === attachTitle) ?? listResp[0];
      if (!member) { setError('暂无会员，请先在会员管理中录入'); return; }
      await api(`/api/org/units/${attachUnitId}/members`, {
        method: 'POST',
        body: JSON.stringify({ memberId: member.id, titleInUnit: attachTitle || '成员' }),
      });
      setMsg(`已挂接 ${member.name} 到 ${target?.name ?? '单元'}`);
      setAttachTitle('');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? (err.body?.detail ?? err.code) : '网络异常');
    }
  }

  async function removeAttach(omId: string) {
    await api(`/api/org/members/${omId}`, { method: 'DELETE' });
    load();
  }

  async function delUnit(id: string) {
    try {
      await api(`/api/org/units/${id}`, { method: 'DELETE' });
      setMsg('单元已删除');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? '单元非空（有子单元或挂接会员），不能删除' : '网络异常');
    }
  }

  function unitLabel(id: string | null): string {
    if (!id) return '（顶层）';
    const u = units.find(x => x.id === id);
    return u ? u.name : '—';
  }

  return (
    <div>
      <h2 style={h2}>组织架构</h2>

      <h3 style={h3}>创建单元</h3>
      <form onSubmit={createUnit} style={formRow}>
        <input style={input} placeholder="单元名称，如 第三届理事会" value={name} onChange={e => setName(e.target.value)} />
        <select style={input} value={unitType} onChange={e => setUnitType(e.target.value)}>
          {Object.entries(UNIT_TYPE_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select style={input} value={parentId} onChange={e => setParentId(e.target.value)}>
          <option value="">（顶层）</option>
          {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <button style={btn} type="submit">创建</button>
      </form>

      <h3 style={h3}>挂接会员</h3>
      <form onSubmit={attachMember} style={formRow}>
        <select style={input} value={attachUnitId} onChange={e => setAttachUnitId(e.target.value)}>
          <option value="">选择单元</option>
          {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <input style={input} placeholder="职务，如 会长" value={attachTitle} onChange={e => setAttachTitle(e.target.value)} />
        <button style={btn} type="submit">挂接</button>
      </form>
      {error && <p style={err}>{error}</p>}
      {msg && <p style={ok}>{msg}</p>}

      <h3 style={h3}>架构一览</h3>
      {units.map(u => (
        <div key={u.id} style={row}>
          <div style={{ flex: 1 }}>
            <b style={{ color: '#5b3a1e' }}>{u.name}</b>
            <span style={detail}>　{UNIT_TYPE_TEXT[u.unit_type] ?? u.unit_type}　上级：{unitLabel(u.parent_id)}</span>
            {members.filter(m => m.unit_id === u.id).map(m => (
              <span key={m.om_id} style={detail}>　· {m.member_name}（{m.title_in_unit}）</span>
            ))}
          </div>
          <button style={miniBtn} onClick={() => delUnit(u.id)}>删除</button>
        </div>
      ))}
      {units.length === 0 && <p style={detail}>暂无单元，先创建一个顶层单元（如理事会）。</p>}
    </div>
  );
}

const h2: React.CSSProperties = { color: '#5b3a1e' };
const h3: React.CSSProperties = { color: '#7a5230', fontSize: 15, margin: '20px 0 8px' };
const formRow: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' };
const input: React.CSSProperties = { padding: '8px 12px', border: '1px solid #d9c5a7', borderRadius: 8, background: '#fffdf9' };
const btn: React.CSSProperties = { padding: '8px 18px', background: '#c96f2f', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' };
const miniBtn: React.CSSProperties = { padding: '4px 12px', background: '#fff', border: '1px solid #d9c5a7', borderRadius: 6, color: '#5b3a1e', cursor: 'pointer' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: '#fffaf3', borderRadius: 8, marginBottom: 6 };
const detail: React.CSSProperties = { color: '#7a5230', fontSize: 13 };
const err: React.CSSProperties = { color: '#b3402a', fontSize: 13 };
const ok: React.CSSProperties = { color: '#3d7a3d', fontSize: 13 };
