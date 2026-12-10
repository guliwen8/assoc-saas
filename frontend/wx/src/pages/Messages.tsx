import { useEffect, useState } from 'react';
import { api, errText } from '../api';
import { card, h1, btnGhost, okText } from '../theme';

interface MyMessage {
  id: string;
  scene: string;
  title: string;
  content: string;
  is_read: boolean;
  created_at: string;
}

const SCENE_LABEL: Record<string, string> = {
  dunning: '会费催缴',
  apply_result: '入会审批',
  activity_reminder: '活动提醒',
  broadcast: '协会通知',
};

/**
 * 消息中心：协会发给我的通知列表，支持单条/全部已读。
 */
export default function Messages() {
  const [list, setList] = useState<MyMessage[] | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    api<MyMessage[]>('/api/msg/my')
      .then(setList)
      .catch(e => setMsg(errText(e)));
  };

  useEffect(load, []);

  const markRead = async (id: string) => {
    try { await api(`/api/msg/my/${id}/read`, { method: 'POST' }); load(); }
    catch (e) { setMsg(errText(e)); }
  };

  const readAll = async () => {
    try { await api('/api/msg/my/read-all', { method: 'POST' }); load(); }
    catch (e) { setMsg(errText(e)); }
  };

  return (
    <div style={{ padding: 16, paddingBottom: 80 }}>
      <h1 style={h1}>我的消息</h1>
      {msg && <div style={{ color: '#b3402a', fontSize: 13 }}>{msg}</div>}
      {!list && !msg && <div>加载中…</div>}

      {list && list.length === 0 && <div style={{ color: '#a08a6c', fontSize: 14 }}>暂无消息</div>}

      {list && list.length > 0 && (
        <>
          <button style={{ ...btnGhost, marginBottom: 12 }} onClick={readAll}>全部已读</button>
          {list.map(m => (
            <div key={m.id} style={{ ...card, borderLeft: m.is_read ? '4px solid #e8d9c5' : '4px solid #c96f2f' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 15 }}>{m.title}</strong>
                <span style={{ fontSize: 12, color: '#a08a6c' }}>{SCENE_LABEL[m.scene] ?? m.scene}</span>
              </div>
              <div style={{ fontSize: 14, marginTop: 6, whiteSpace: 'pre-wrap' }}>{m.content}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 12, color: '#a08a6c' }}>{m.created_at?.slice(0, 16).replace('T', ' ')}</span>
                {!m.is_read && (
                  <span style={{ fontSize: 13, color: '#c96f2f', cursor: 'pointer' }} onClick={() => markRead(m.id)}>
                    标记已读
                  </span>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
