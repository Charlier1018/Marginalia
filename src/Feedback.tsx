import { useEffect, useRef, useState } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { aiFetch } from './auth';
import './feedback.css';

export default function Feedback() {
  const [open, setOpen] = useState(false);
  return <><button className="backup-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog"><MessageSquare size={16} /><span>意见反馈</span></button>{open && <FeedbackDialog onClose={() => setOpen(false)} />}</>;
}
function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState('遇到问题');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="import-dialog feedback-dialog" aria-labelledby="feedback-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="dialog-heading"><h2 id="feedback-title">意见反馈</h2><button className="icon-button" aria-label="关闭反馈" disabled={busy} onClick={onClose}><X size={20} /></button></header>
    {sent ? <><p role="status">反馈已提交，谢谢你帮助 Marginalia 变得更好。</p><button className="primary-button" onClick={onClose}>完成</button></> : <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      try {
        const response = await aiFetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category, message, email: email.trim() }), signal: AbortSignal.timeout(30000) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '提交失败，请稍后再试。');
        setSent(true);
      } catch (error) { setError(error instanceof Error && error.name !== 'TimeoutError' ? error.message : '暂时无法确认反馈是否送达，请稍后再试。'); }
      finally { setBusy(false); }
    }}>
      <p className="muted">登录后即可提交。内容将通过邮件发送给开发者，不会附带文章、批注或聊天记录。</p>
      <label htmlFor="feedback-category">反馈类型</label><select id="feedback-category" value={category} disabled={busy} onChange={event => setCategory(event.target.value)}><option>遇到问题</option><option>功能建议</option><option>其他</option></select>
      <label htmlFor="feedback-message">反馈内容</label><textarea id="feedback-message" required minLength={5} maxLength={2000} rows={6} value={message} disabled={busy} placeholder="发生了什么？你希望如何改进？请勿填写密码或密钥。" onChange={event => setMessage(event.target.value)} /><span className="muted">{message.length} / 2000</span>
      <label htmlFor="feedback-email">回复邮箱（选填）</label><input id="feedback-email" type="email" maxLength={254} autoComplete="email" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /><p className="muted">希望收到回复时填写，仅用于联系本次反馈。</p>
      {error && <p role="alert">{error}</p>}
      <footer className="dialog-footer"><button type="button" className="text-button" disabled={busy} onClick={onClose}>取消</button><button className="primary-button" disabled={busy}>{busy ? '正在提交…' : '提交反馈'}</button></footer>
    </form>}
  </dialog>;
}
