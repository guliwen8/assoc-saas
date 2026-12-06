import type { CSSProperties } from 'react';

// 陶土橙暖色编辑风（与秘书处后台一致）
export const page: CSSProperties = {
  minHeight: '100vh', background: '#faf6f0', color: '#5b3a1e',
  fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
};

export const card: CSSProperties = {
  background: '#fffaf3', border: '1px solid #e8d9c5', borderRadius: 12, padding: 16, marginBottom: 12,
};

export const h1: CSSProperties = { fontSize: 20, margin: '0 0 12px' };
export const h2: CSSProperties = { fontSize: 16, margin: '20px 0 10px', color: '#7a5230' };

export const input: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', marginBottom: 10,
  border: '1px solid #d9c5a7', borderRadius: 8, fontSize: 15, background: '#fffdf9',
};

export const btn: CSSProperties = {
  width: '100%', padding: '11px 0', background: '#c96f2f', color: '#fff',
  border: 'none', borderRadius: 8, fontSize: 15, cursor: 'pointer',
};

export const btnGhost: CSSProperties = {
  ...btn, background: '#fff', color: '#5b3a1e', border: '1px solid #d9c5a7',
};

export const errText: CSSProperties = { color: '#b3402a', fontSize: 13, margin: '8px 0' };
export const okText: CSSProperties = { color: '#3d7a3d', fontSize: 13, margin: '8px 0' };

export const tabs: CSSProperties = {
  display: 'flex', background: '#fffaf3', borderTop: '1px solid #e8d9c5',
  position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
};

export const tabItem: CSSProperties = {
  flex: 1, textAlign: 'center', padding: '10px 0', fontSize: 12, color: '#a08a6c', cursor: 'pointer',
};

export const tabItemActive: CSSProperties = {
  ...tabItem, color: '#c96f2f', fontWeight: 600,
};

/** 分转元 */
export function yuan(fen: number): string {
  return (fen / 100).toFixed(2);
}
