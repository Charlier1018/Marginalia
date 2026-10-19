import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, X } from 'lucide-react';
import { associateReferences, clipboardHTML, plainTextHTML, prepareArticle } from './importer';
import type { Article, ImportDraft } from './model';
import { referenceLossMessage } from './referenceChanges';

export default function ImportDialog({ onClose, onSave, article }: { onClose: () => void; onSave: (article: Article) => Promise<void>; article?: Article }) {
  const [draft, setDraft] = useState<ImportDraft>({ title: '', source: '', url: '', body: '', reference: article?.referenceText ?? '' });
  const [preview, setPreview] = useState<Article | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  function next() {
    try { setPreview(article ? associateReferences(article, draft.reference) : prepareArticle(draft)); setError(''); } catch (e) { setError((e as Error).message); }
  }
  async function save() {
    if (!preview) return;
    const loss = article ? referenceLossMessage(article, preview) : null;
    if (loss && !window.confirm(loss)) return;
    setSaving(true);
    try { await onSave(preview); } catch { setError('保存失败，请检查浏览器存储权限。内容仍保留在此窗口。'); setSaving(false); }
  }
  return <dialog ref={dialog} className="import-dialog" aria-labelledby="import-title" onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <header className="dialog-heading"><div><span className="eyebrow">{article ? 'READING REFERENCES' : 'A NEW READING'}</span><h2 id="import-title">{preview ? '确认参考内容' : article ? '重新整理参考内容' : '留下一篇值得读的文章'}</h2></div><button className="icon-button" aria-label="关闭导入" disabled={saving} onClick={onClose}><X size={20} /></button></header>
    <div className="import-steps"><span className={!preview ? 'current' : ''}>01 添加内容</span><ArrowRight size={14} /><span className={preview ? 'current' : ''}>02 检查并保存</span></div>
    {!preview ? <div className="import-form">
      {article ? <p className="muted">{article.title}<br />重新识别会生成一份新的参考归段预览，保存时替换当前译文、讲解与文末补充；正文和段落位置保持不变。关闭窗口可取消。</p> : <><p className="muted">复制正文到下方，保留段落和基本格式。公众号链接自动提取将在后续加入。</p>
      <label>文章标题 <span className="required">*</span><input autoFocus value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="给这篇文章一个标题" /></label>
      <div className="form-row"><label>原文来源<input value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value })} placeholder="例如 CNBC" /></label><label>来源链接（可选）<input type="url" value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} placeholder="https://mp.weixin.qq.com/…" /></label></div>
      <label>英文原文 <span className="required">*</span></label>
      <div className="rich-input" ref={el => { if (el && !el.innerHTML && draft.body) el.innerHTML = draft.body; }} role="textbox" aria-label="英文原文" aria-multiline="true" contentEditable suppressContentEditableWarning data-placeholder="粘贴英文正文，不必重复粘贴标题和来源。" onInput={e => { const body = clipboardHTML(e.currentTarget.innerHTML); setDraft(d => ({ ...d, body })); }} onPaste={e => {
        e.preventDefault();
        const html = e.clipboardData.getData('text/html');
        const plain = e.clipboardData.getData('text/plain');
        const safe = html ? clipboardHTML(html) : plainTextHTML(plain);
        const selection = window.getSelection();
        if (selection?.rangeCount) {
          const range = selection.getRangeAt(0);
          range.deleteContents();
          const fragment = range.createContextualFragment(safe);
          const last = fragment.lastChild;
          range.insertNode(fragment);
          if (last) { range.setStartAfter(last); range.collapse(true); selection.removeAllRanges(); selection.addRange(range); }
        }
        const body = clipboardHTML(e.currentTarget.innerHTML);
        setDraft(d => ({ ...d, body }));
      }} /></>}
      <label>中英参照与词汇讲解（可选）<textarea rows={6} value={draft.reference} onChange={e => setDraft({ ...draft, reference: e.target.value })} placeholder="粘贴含英文原段落、中文翻译及词汇注释的版本。系统会尝试按英文段落关联，你可以在下一步调整。" /></label>
    </div> : <div className="import-preview">
      <div className="preview-summary"><Check size={17} /><span>正文 {preview.paragraphs.length} 段 · 译文 {preview.paragraphs.filter(p => p.translation).length} 段 · 讲解 {preview.paragraphs.filter(p => p.notes).length} 段</span></div>
      {draft.reference.trim() && !preview.paragraphs.some(p => p.translation || p.notes) && <p className="error" role="alert">未能将参考内容对应到正文。请保留参考版本中的英文原段落，或在下方逐段填写译文与讲解；原始参考全文仍会保存。</p>}
      {article && referenceLossMessage(article, preview) && <p className="reference-warning" role="alert">{referenceLossMessage(article, preview)}</p>}
      <h3>{preview.title}</h3>
      <p className="muted">请核对各段归属，可直接调整译文与讲解。{article ? '此次整理不会修改正文。' : '返回上一步可调整正文。保存后本阶段暂不支持编辑正文。'}</p>
      {preview.paragraphs.map((p, i) => <section className="preview-paragraph" key={p.id}><span className="eyebrow">段落 {String(i + 1).padStart(2, '0')}</span><div className="english preview-english" dangerouslySetInnerHTML={{ __html: p.html }} /><label>对应译文<textarea value={p.translation} rows={2} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, translation: e.target.value } : x) })} /></label><label>词汇讲解<textarea value={p.notes} rows={3} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, notes: e.target.value } : x) })} /></label></section>)}
      <label>未归段参考 / 文末补充<textarea rows={5} value={preview.unmatchedReference} onChange={e => setPreview({ ...preview, unmatchedReference: e.target.value })} /></label>
      <p className="muted">最初粘贴的参考全文也会保留，可在阅读页文末核对。</p>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    <footer className="dialog-footer"><button className="text-button" disabled={saving} onClick={preview ? () => setPreview(null) : onClose}>{preview ? <><ArrowLeft size={16} />返回调整</> : '取消'}</button><button className="primary-button" disabled={saving} onClick={preview ? save : next}>{preview ? <><Check size={16} />{saving ? '正在保存…' : article ? '保存参考内容' : '保存并开始阅读'}</> : <><ClipboardPaste size={16} />{article ? '重新识别并预览' : '预览文章'}<ArrowRight size={16} /></>}</button></footer>
  </dialog>;
}
