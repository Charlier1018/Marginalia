import { AlertCircle, Check, Loader2 } from 'lucide-react';

export interface SaveState {
  articleId: string;
  phase: 'loading' | 'saving' | 'saved' | 'error';
  message?: string;
  label?: string;
  retry?: () => void;
}

export default function SaveStatus({ state }: { state: SaveState }) {
  const Icon = state.phase === 'error' ? AlertCircle : state.phase === 'saved' ? Check : Loader2;
  const text = { loading: '正在读取…', saving: '正在保存…', saved: '已保存到此浏览器', error: '保存失败' }[state.phase];
  return <span className={`saved-status save-${state.phase}`} role={state.phase === 'error' ? 'alert' : 'status'} aria-live="polite" title={state.message}>
    <Icon size={13} />{state.label || text}{state.phase === 'error' && state.retry && <button className="text-button" onClick={state.retry}>重试保存</button>}
  </span>;
}
