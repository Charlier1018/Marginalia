import { useEffect, useState } from 'react';
import { Copy, MessageSquare, X } from 'lucide-react';
import type { Article, TextAnchor } from './model';
import { requestSelectionTranslation } from './translateSelection';

export default function SelectionTranslation({ article, selection, onClose, onNote }: {
  article: Article; selection: { anchors: TextAnchor[]; left: number; top: number }; onClose: () => void; onNote: (text: string) => void;
}) {
  const [translation, setTranslation] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    requestSelectionTranslation(article, selection.anchors, controller.signal).then(text => {
      if (!controller.signal.aborted) setTranslation(text);
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '翻译失败，请重试。'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [article, selection, attempt]);
  return <section className="selection-translation" role="region" aria-label="AI 选区翻译" style={{ left: Math.max(12, Math.min(selection.left, window.innerWidth - 384)), top: Math.max(12, Math.min(selection.top + 52, window.innerHeight - 380)) }}>
    <header><strong>AI 翻译</strong><button className="icon-button" aria-label="关闭 AI 翻译" onClick={onClose}><X size={17} /></button></header>
    <blockquote>{selection.anchors.map(a => a.quote).join('\n\n')}</blockquote>
    <div aria-live="polite" aria-busy={loading}>{loading ? <p>正在结合段落语境翻译…</p> : error ? <><p className="annotation-error" role="alert">{error}</p><button className="text-button" onClick={() => setAttempt(n => n + 1)}>重试翻译</button></> : <p className="selection-translation-result">{translation}</p>}</div>
    <p className="muted">AI 生成，请结合原文核对。尚未保存为批注。</p>
    {translation && !loading && !error && <footer><button className="text-button" onClick={async () => {
      try { await navigator.clipboard.writeText(translation); setStatus('已复制译文'); } catch { setStatus('复制失败，请手动选择译文复制。'); }
    }}><Copy size={14} />复制译文</button><button className="text-button" onClick={() => onNote(translation)}><MessageSquare size={14} />加入批注</button></footer>}
    {status && <p role="status" className="muted">{status}</p>}
  </section>;
}
