import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { aiFetch } from './auth';
import './feedback.css';

export default function Feedback({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState('遇到问题');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [imageError, setImageError] = useState('');
  useEffect(() => {
    if (!image) { setPreview(''); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  function selectImage(files: File[]) {
    if (!files.length) return;
    if (files.length !== 1 || image) { setImageError('每次可添加一张截图，请先移除已有图片。'); return; }
    const file = files[0];
    if (!['image/png', 'image/jpeg'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      setImageError('请选择 5 MB 以内的 PNG 或 JPG 图片。'); return;
    }
    setImageError('');
    setImage(file);
  }
  const [attempted, setAttempted] = useState(false);
  const messageError = !message.trim() ? '请先写下您的反馈。' : message.trim().length < 5 ? '请再补充一点，至少填写 5 个字。' : '';
  const emailError = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '请检查邮箱格式，或留空后提交。' : '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="feedback-dialog" aria-labelledby="feedback-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="feedback-heading"><h2 id="feedback-title">意见反馈</h2><button className="icon-button" aria-label="关闭反馈" disabled={busy} onClick={onClose}><X size={20} /></button></header>
    {sent ? <><p role="status">反馈已提交，谢谢你帮助 Marginalia 变得更好。</p><button className="primary-button" onClick={onClose}>完成</button></> : <form noValidate onPaste={event => {
      const files = Array.from(event.clipboardData.files);
      if (!files.length) return;
      event.preventDefault();
      if (!busy) selectImage(files);
    }} onSubmit={async event => {
      event.preventDefault();
      setAttempted(true);
      setError('');
      if (messageError || emailError) {
        event.currentTarget.querySelector<HTMLElement>(messageError ? '#feedback-message' : '#feedback-email')?.focus();
        return;
      }
      setBusy(true);
      try {
        let screenshot: string | undefined;
        if (image) {
          screenshot = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.onerror = () => reject(new Error('截图读取失败，请重新选择图片。'));
            reader.readAsDataURL(image);
          });
        }
        const response = await aiFetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category, message, email: email.trim(), screenshot }), signal: AbortSignal.timeout(30000) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '提交失败，请稍后再试。');
        setSent(true);
      } catch (error) { setError(error instanceof Error && error.name !== 'TimeoutError' ? error.message : '暂时无法确认反馈是否送达，请稍后再试。'); }
      finally { setBusy(false); }
    }}>
      <p className="feedback-hint">登录后可将反馈发给开发者，不会附带文章、批注或聊天记录。</p>
      <fieldset disabled={busy}>
        <legend>反馈类型</legend>
        <div className="feedback-types">
          {['遇到问题', '功能建议', '其他'].map(type => <label key={type}>
            <input type="radio" name="category" checked={category === type} onChange={() => setCategory(type)} />
            <span>{type}</span>
          </label>)}
        </div>
      </fieldset>
      <div>
        <div className="feedback-caption">
          <label htmlFor="feedback-message">反馈内容</label>
          <small>{message.length} / 2000</small>
        </div>
        <textarea id="feedback-message" aria-invalid={attempted && !!messageError} aria-describedby="feedback-message-note" required minLength={5} maxLength={2000} rows={5} value={message} disabled={busy}
          placeholder={category === '遇到问题' ? '在哪一步遇到了问题？当时页面有什么提示？' : category === '功能建议' ? '你希望增加或改进什么功能？' : '有什么想告诉我们的吗？'}
          onChange={event => setMessage(event.target.value)} />
        <small id="feedback-message-note" role={attempted && messageError ? 'alert' : undefined}>
          {(attempted && messageError) || '至少 5 个字，请勿填写密码或密钥。'}
        </small>
      </div>
      <div className="feedback-screenshot">
        <input ref={picker} type="file" hidden accept="image/png,image/jpeg" onChange={event => {
          selectImage(Array.from(event.target.files || []));
          event.target.value = '';
        }} />
        {image ? <div className="feedback-thumbnail">
          {preview && <img src={preview} alt="待发送的反馈截图" />}
          <button type="button" className="text-button" disabled={busy} onClick={() => { setImage(null); setImageError(''); }}>移除截图</button>
        </div> : <button type="button" className="feedback-add-image" aria-label="添加截图" title="添加截图"
          disabled={busy} onClick={() => picker.current?.click()}>
          <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
        </button>}
        {imageError && <small role="alert">{imageError}</small>}
      </div>
      <div>
        <label htmlFor="feedback-email">您的邮箱<small>（选填）</small></label>
        <input id="feedback-email" type="email" aria-invalid={attempted && !!emailError} aria-describedby={attempted && emailError ? 'feedback-email-note' : undefined} maxLength={254} autoComplete="email" placeholder="希望收到回复时填写" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} />
        {attempted && emailError && <small id="feedback-email-note" role="alert">{emailError}</small>}
      </div>
      {error && <p role="alert">{error}</p>}
      <footer className="feedback-actions"><button type="button" className="text-button" disabled={busy} onClick={onClose}>取消</button><button className="primary-button" disabled={busy}>{busy ? '正在提交…' : '提交反馈'}</button></footer>
    </form>}
  </dialog>;
}
