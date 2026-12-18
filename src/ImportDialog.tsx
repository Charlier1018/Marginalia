import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, X } from 'lucide-react';
import { associateReferences, clipboardHTML, plainTextHTML, prepareArticle, textOf } from './importer';
import { expressionQuote } from './semanticImport';
import type { Article, ImportDraft } from './model';
import { preparePastedArticle } from './pasteImporter';
import { referenceLossMessage } from './referenceChanges';
import { prepareAIArticle } from './aiImporter';
import { applyTranslations, requestTranslations } from './translateArticle';
import ExtensionInstall from './ExtensionInstall';
import { trackProductEvent, type ImportMethod } from './productAnalytics';

export default function ImportDialog({ onClose, onSave, article, initialMaterial }: { onClose: () => void; onSave: (article: Article) => Promise<void>; article?: Article; initialMaterial?: string }) {
  const [draft, setDraft] = useState<ImportDraft>({ title: '', source: '', url: '', body: '', reference: article?.referenceText ?? '' });
  const [preview, setPreview] = useState<Article | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'paste' | 'manual' | 'clip'>('paste');
  const [material, setMaterial] = useState(initialMaterial ?? '');
  const [organizing, setOrganizing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const request = useRef<AbortController | null>(null);
  const cached = useRef<{ key: string; article: Article } | null>(null);
  const inputKey = JSON.stringify([mode, material, draft]);
  const importAttempt = useRef<{ key: string; id: string; method: ImportMethod } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); return () => request.current?.abort(); }, []);
  function close() { request.current?.abort(); onClose(); }
  async function translate() {
    if (!preview || translating || saving) return;
    request.current = new AbortController();
    setTranslating(true); setError('');
    try {
      const values = await requestTranslations(preview, request.current.signal);
      if (!request.current.signal.aborted) setPreview(current => current ? applyTranslations(current, values) : current);
    } catch (e) { if (!request.current?.signal.aborted) setError(`${(e as Error).message} 英文和已有译文仍保留，可以重试或直接保存文章。`); }
    finally { setTranslating(false); }
  }
  async function next(useAI = false) {
    if (organizing) return;
    request.current = null;
    setError('');
    const engine = useAI ? 'deepseek' : 'paste-rules';
    if (!article && (mode === 'paste' ? material.trim() : draft.body.trim()) && importAttempt.current?.key !== inputKey) {
      importAttempt.current = { key: inputKey, id: crypto.randomUUID(), method: mode === 'manual' ? 'manual' : initialMaterial ? 'extension' : 'paste' };
      trackProductEvent('import_started', { import_id: importAttempt.current.id, method: importAttempt.current.method });
    }
    try {
      if (cached.current?.key === inputKey && (mode !== 'paste' || article || cached.current.article.importData?.method === engine)) { setPreview(cached.current.article); return; }
      if (!article && mode === 'paste' && useAI) {
        request.current = new AbortController();
        setOrganizing(true);
        const result = await prepareAIArticle(material, request.current.signal);
        if (!request.current.signal.aborted) setPreview(result);
      } else setPreview(article ? associateReferences(article, draft.reference) : mode === 'paste' ? preparePastedArticle(material) : prepareArticle(draft));
    } catch (e) { if (!request.current?.signal.aborted) setError((e as Error).message); }
    finally { setOrganizing(false); }
  }
  async function save() {
    if (!preview) return;
    if (!preview.title.trim()) { setError('请填写文章标题。'); return; }
    if (preview.paragraphs.some(p => p.structuredVocabulary?.some(v => !v.term.trim() || !v.explanation.trim() || !expressionQuote(textOf(p.html), v.expressionInText)))) { setError('请核对词条：词条和讲解不能为空，正文中的表达必须与该段原文一致。'); return; }
    const loss = article ? referenceLossMessage(article, preview) : null;
    if (loss && !window.confirm(loss)) return;
    setSaving(true);
    try { await onSave(preview); if (!article && importAttempt.current) trackProductEvent('import_saved', { import_id: importAttempt.current.id, method: importAttempt.current.method }); } catch { setError('保存失败，请检查浏览器存储权限。内容仍保留在此窗口。'); setSaving(false); }
  }
  return <dialog ref={dialog} className="import-dialog" aria-labelledby="import-title" aria-busy={organizing} onCancel={e => { e.preventDefault(); if (!saving) close(); }}>
    <header className="dialog-heading"><div><span className="eyebrow">{article ? 'READING REFERENCES' : 'A NEW READING'}</span><h2 id="import-title">{preview ? '确认参考内容' : article ? '重新整理参考内容' : '留下一篇值得读的文章'}</h2></div><button className="icon-button" aria-label="关闭导入" disabled={saving} onClick={close}><X size={20} /></button></header>
    <div className="import-steps"><span className={!preview ? 'current' : ''}>01 添加内容</span><ArrowRight size={14} /><span className={preview ? 'current' : ''}>02 检查并保存</span></div>
    {!preview ? <div className="import-form">
      {initialMaterial && <p className="muted">已接收浏览器剪藏。请检查正文、已有译文、词汇讲解及文末是否完整；尚未调用 AI 或保存文章。</p>}
      {!article && <><div className="import-modes" role="group" aria-label="导入方式"><button disabled={organizing} aria-pressed={mode === 'clip'} onClick={() => { setMode('clip'); setError(''); }}>网页剪藏</button><button disabled={organizing} aria-pressed={mode === 'paste'} onClick={() => { setMode('paste'); setError(''); }}>整篇粘贴</button><button disabled={organizing} aria-pressed={mode === 'manual'} onClick={() => { setMode('manual'); setError(''); }}>手动导入</button></div>{mode !== 'clip' && <p className="muted">可使用 DeepSeek 整理已有内容，不会自动补写翻译或讲解。基础规则与手动导入仍可使用，切换方式会保留各自输入。</p>}</>}
      {!article && mode === 'clip' ? <ExtensionInstall /> : !article && mode === 'paste' ? <><label htmlFor="import-material">整篇文章<textarea id="import-material" readOnly={organizing} autoFocus rows={14} value={material} onChange={e => setMaterial(e.target.value)} placeholder={'粘贴整篇文章，可包含标题、中英对照和讲解。\n\n标题：A small change\n来源：自编示例\n原文：Small changes can make a difference.\n译文：小小的改变也能带来不同。\n讲解：make a difference 表示“产生影响”。'} /></label><p className="muted">AI 整理不要求标签、音标或固定排版，可识别中英混排、自然语言解释及文末词汇讲解。请检查整理结果；基础规则整理仍需较明确的格式。</p></> : <>{article ? <p className="muted">{article.title}<br />重新识别会生成一份新的参考归段预览，保存时替换当前译文、讲解与文末补充；正文和段落位置保持不变。关闭窗口可取消。</p> : <><p className="muted">复制正文到下方，保留段落和基本格式。</p>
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
      </>}
      {organizing && <p className="muted" role="status">正在等待 AI 整理，长文章可能需要约 1 分钟。请保持窗口打开；可取消整理，原始材料会保留。</p>}
    </div> : <div className="import-preview">
      <div className="import-actions"><button className="text-button" disabled={saving || (!translating && !preview.paragraphs.some(p => !p.translation.trim()))} onClick={translating ? () => request.current?.abort() : translate}>{translating ? '取消翻译' : '补充 AI 翻译'}</button><span className="muted" role="status">{translating ? '正在结合全文翻译缺失段落…' : preview.paragraphs.some(p => !p.translation.trim()) ? '只补充缺失译文；将向 DeepSeek 发送文章内容并产生 API 费用。' : '各段已有译文，无需补充。'}</span></div>
      <fieldset disabled={translating} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div className="preview-summary"><Check size={17} /><span>正文 {preview.paragraphs.length} 段 · 译文 {preview.paragraphs.filter(p => p.translation).length} 段 · 讲解 {preview.paragraphs.filter(p => p.notes || p.structuredVocabulary?.length).length} 段</span></div>
      {draft.reference.trim() && !preview.paragraphs.some(p => p.translation || p.notes || p.structuredVocabulary?.length) && <p className="error" role="alert">未能将参考内容对应到正文。请保留参考版本中的英文原段落，或在下方逐段填写译文与讲解；原始参考全文仍会保存。</p>}
      {article && referenceLossMessage(article, preview) && <p className="reference-warning" role="alert">{referenceLossMessage(article, preview)}</p>}
      <h3>{preview.title}</h3>
      {!article && mode === 'paste' && <><p className="muted">{preview.importData?.method === 'deepseek' ? 'DeepSeek 辅助归段 · 文字取自原始材料，请核对分类、归段及待确认内容。' : '基础规则整理 · 内容均来自粘贴材料。请核对正文是否完整，以及译文、讲解的归属；未标注的内容不会自动判断。'}</p><label>文章标题<input value={preview.title} onChange={e => setPreview({ ...preview, title: e.target.value })} /></label><label>原文来源<input value={preview.source} onChange={e => setPreview({ ...preview, source: e.target.value })} /></label></>}
      <p className="muted">请核对各段归属，可直接调整译文与讲解。{article ? '此次整理不会修改正文。' : '返回上一步可调整正文。保存后的正文暂不支持编辑。'}</p>
      {preview.paragraphs.map((p, i) => <section className="preview-paragraph" key={p.id}><span className="eyebrow">段落 {String(i + 1).padStart(2, '0')}</span><div className="english preview-english" dangerouslySetInnerHTML={{ __html: p.html }} /><label>对应译文{p.translationOrigin === 'ai' && <span> · AI 译文</span>}<textarea value={p.translation} rows={2} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, translation: e.target.value } : x) })} /></label>{p.structuredVocabulary?.map((v, j) => <div key={j}><label>词条<input value={v.term} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, structuredVocabulary: x.structuredVocabulary?.map((entry, k) => k === j ? { ...entry, term: e.target.value } : entry) } : x) })} /></label><label>正文中的表达<input value={v.expressionInText} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, structuredVocabulary: x.structuredVocabulary?.map((entry, k) => k === j ? { ...entry, expressionInText: e.target.value } : entry) } : x) })} /></label><label>已有词汇讲解<textarea value={v.explanation} rows={3} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, structuredVocabulary: x.structuredVocabulary?.map((entry, k) => k === j ? { ...entry, explanation: e.target.value } : entry) } : x) })} /></label></div>)}<label>{p.structuredVocabulary ? '其他讲解与补充' : '词汇讲解'}<textarea value={p.notes} rows={3} onChange={e => setPreview({ ...preview, paragraphs: preview.paragraphs.map(x => x.id === p.id ? { ...x, notes: e.target.value } : x) })} /></label></section>)}
      <label>待确认内容 / 未归段参考 / 文末补充<textarea rows={5} value={preview.unmatchedReference} onChange={e => setPreview({ ...preview, unmatchedReference: e.target.value })} /></label>
      {preview.importData && <details className="import-original"><summary>查看原始粘贴内容（完整保留）</summary><pre>{preview.importData.rawText}</pre></details>}
      <p className="muted">最初粘贴的参考全文也会保留，可在阅读页文末核对。</p>
      </fieldset>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {!preview && !article && mode === 'paste' && <p className="muted import-ai-notice" role="status">{organizing ? 'DeepSeek 正在整理，通常需要一些时间。取消后会保留输入。' : '点击 AI 整理会将整篇材料发送至 DeepSeek，并产生 API 用量费用。基础规则整理仅在本地进行。'}</p>}
    <footer className="dialog-footer"><button className="text-button" disabled={saving || translating} onClick={organizing ? () => request.current?.abort() : preview ? () => { cached.current = { key: inputKey, article: preview }; setPreview(null); setError(''); } : close}>{organizing ? '取消整理' : preview ? <><ArrowLeft size={16} />返回调整</> : '取消'}</button><div className="import-actions">{!preview && !article && mode === 'paste' && <button className="text-button" disabled={organizing} onClick={() => next(false)}>基础整理并预览</button>}{!preview && !article && mode === 'clip' ? <button className="primary-button" onClick={() => setMode('paste')}>改用整篇粘贴<ArrowRight size={16} /></button> : <button className="primary-button" disabled={saving || organizing || translating} onClick={preview ? save : () => next(!article && mode === 'paste')}>{preview ? <><Check size={16} />{saving ? '正在保存…' : article ? '保存参考内容' : '保存并开始阅读'}</> : <><ClipboardPaste size={16} />{organizing ? '正在整理…' : article ? '重新识别并预览' : mode === 'paste' ? 'AI 整理并预览' : '预览文章'}<ArrowRight size={16} /></>}</button>}</div></footer>
  </dialog>;
}
