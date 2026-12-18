import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SaveState } from './SaveStatus';
import { Bold, Check, ChevronRight, Copy, Highlighter, Languages, Leaf, MessageSquare, Pencil, Trash2, Underline, X } from 'lucide-react';
import SelectionTranslation from './SelectionTranslation';
import ReadingAssistant from './ReadingAssistant';
import type { Annotation, Article, MarkKind, TextAnchor } from './model';
import { db, saveAnnotations } from './db';
import { decorateParagraph, newAnnotation, selectionAnchors, styleCovered, toggleStyle, validAnchor } from './annotations';
import { articleVocabulary, splitVocabulary } from './vocabulary';
import { saveVocabularyEdit } from './vocabularyStore';
import { trackProductEvent } from './productAnalytics';

const names: Record<MarkKind, string> = { bold: '加粗', underline: '下划线', highlight: '高亮', note: '批注' };
const styles = [
  { kind: 'bold' as const, Icon: Bold }, { kind: 'underline' as const, Icon: Underline }, { kind: 'highlight' as const, Icon: Highlighter },
];

function NoteEditor({ record, busy, reference, quote, onClose, onSave }: { record: Annotation; busy: boolean; reference?: boolean; quote?: string; onClose: () => void; onSave: (record: Annotation) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(record.note);
  const [term, setTerm] = useState(record.term || quote || record.anchors.map(a => a.quote).join(' … '));
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); dialog.current?.querySelector('textarea')?.focus(); }, []);
  return <dialog ref={dialog} className="note-dialog" aria-labelledby="note-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); if (!text.trim() || !term.trim() || busy) return;
      try { await onSave({ ...record, term: term.trim(), note: text.trim(), updatedAt: new Date().toISOString() }); onClose(); }
      catch (e) { setError(e instanceof Error ? e.message : '保存失败，请重试。'); }
    }}>
      <header><h2 id="note-title">{reference ? '编辑原文讲解' : record.note ? '编辑批注' : '写下你的理解'}</h2><button type="button" className="icon-button" aria-label="关闭批注编辑" disabled={busy} onClick={onClose}><X size={18} /></button></header>
      <blockquote>{quote || record.anchors.map(a => a.quote).join(' … ')}</blockquote>
      <label>词条名称<input aria-label="词条名称" value={term} onChange={event => setTerm(event.target.value)} /></label>
      <p className="muted">可改为原形或短语；原文选区保留，已收藏的表达同步更新并按完全同名归并。</p>
      <label>{reference ? '词汇讲解' : '个人批注'}<textarea autoFocus rows={6} value={text} onChange={event => setText(event.target.value)} placeholder={reference ? '修改此词条的讲解内容。' : '记下此刻的理解，不必急着整理成标准答案。'} /></label>
      {reference && <p className="muted">保存后同步更新此词条；导入时的原始讲解全文仍会保留。</p>}
      {error && <p className="annotation-error" role="alert">{error}</p>}
      <footer><button type="button" className="text-button" disabled={busy} onClick={onClose}>取消</button><button className="primary-button" disabled={busy || !text.trim() || !term.trim()}><Check size={15} />{busy ? '正在保存…' : reference ? '保存讲解' : '保存批注'}</button></footer>
    </form>
  </dialog>;
}

export default function AnnotatedReader({ article, drawer, setDrawer, panelHost, onSaveStateChange, annotationId, onArticleChange }: { article: Article; drawer: boolean; setDrawer: (open: boolean) => void; panelHost: HTMLElement | null; onSaveStateChange: (state: SaveState) => void; annotationId?: string; onArticleChange?: (article: Article) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const [records, setRecords] = useState<Annotation[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<{ anchors: TextAnchor[]; left: number; top: number } | null>(null);
  const [translating, setTranslating] = useState<typeof selected>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantQuote, setAssistantQuote] = useState<TextAnchor[]>([]);
  useEffect(() => { setAssistantOpen(false); setAssistantQuote([]); }, [article.id]);
  useEffect(() => { setTranslating(null); }, [article.id]);
  const panel = useRef<HTMLElement>(null);
  const pending = useRef<Annotation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState<string[]>([]);
  const [editing, setEditing] = useState<Annotation | null>(null);
  const [category, setCategory] = useState<'all' | 'reference' | 'personal'>('all');
  const [expanded, setExpanded] = useState<string[]>([]);
  const locatedSource = useRef<string | undefined>(undefined);
  const [referenceArticle, setReferenceArticle] = useState(article);
  useEffect(() => { setReferenceArticle(article); }, [article]);
  const vocabulary = useMemo(() => articleVocabulary(referenceArticle), [referenceArticle]);
  const referenceEntries = useMemo(() => [...vocabulary.entries].flatMap(([paragraphId, entries]) => entries.map(entry => ({ ...entry, paragraphId }))), [vocabulary]);
  const unmatched = referenceEntries.filter(entry => !entry.anchors.length);
  const supplements = useMemo(() => referenceArticle.paragraphs.map(p => ({ paragraphId: p.id, text: p.structuredVocabulary ? p.notes : splitVocabulary(p.notes).remainder })).filter(p => p.text), [referenceArticle]);
  const referenceCount = vocabulary.annotations.length + unmatched.length + supplements.length;
  const referenceIds = useMemo(() => new Set(vocabulary.annotations.map(r => r.id)), [vocabulary]);
  const allRecords = useMemo(() => [...records, ...vocabulary.annotations], [records, vocabulary]);
  const html = useMemo(() => article.paragraphs.map(p => decorateParagraph(p, records, vocabulary.annotations)), [article.paragraphs, records, vocabulary]);
  const sorted = useMemo(() => {
    const positions = new Map(article.paragraphs.map((p, i) => [p.id, i]));
    return [...allRecords].sort((a, b) => (positions.get(a.anchors[0].paragraphId)! - positions.get(b.anchors[0].paragraphId)!) || a.anchors[0].start - b.anchors[0].start || a.createdAt.localeCompare(b.createdAt));
  }, [article.paragraphs, allRecords]);
  const visible = sorted.filter(record => category === 'all' || (category === 'reference' ? referenceIds.has(record.id) : !referenceIds.has(record.id) && record.kind === 'note'));
  useEffect(() => {
    let live = true;
    onSaveStateChange({ articleId: article.id, phase: 'loading' });
    db.annotations.where('articleId').equals(article.id).toArray().then(items => {
      if (live) { setRecords(items); setReady(true); onSaveStateChange({ articleId: article.id, phase: 'saved' }); }
    }).catch(() => {
      if (live) { setError('无法读取批注，请刷新重试。'); onSaveStateChange({ articleId: article.id, phase: 'error', label: '读取失败', message: '无法读取批注，尚未确认保存状态。' }); }
    });
    return () => { live = false; };
  }, [article.id, onSaveStateChange]);
  useEffect(() => {
    const hide = () => setSelected(null);
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.selection-toolbar, .selection-translation, [data-paragraph-id]')) hide();
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { hide(); setTranslating(null); if (!editing) setDrawer(false); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', hide);
    // Scrolling changes the selection toolbar's viewport position; the saved text anchors remain intact.
    document.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key);
      window.removeEventListener('resize', hide); document.removeEventListener('scroll', hide, true);
    };
  }, [editing, setDrawer]);
  useEffect(() => {
    if (!drawer || !focused.length) return;
    const target = focused.find(id => referenceIds.has(id)) || records.find(r => focused.includes(r.id) && r.kind === 'note')?.id || focused[0];
    setExpanded([target]);
    setCategory(referenceIds.has(target) ? 'reference' : records.some(r => r.id === target && r.kind === 'note') ? 'personal' : 'all');
    let positionedFrame = 0;
    const frame = requestAnimationFrame(() => {
      positionedFrame = requestAnimationFrame(() => Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-record-id]') || []).find(element => element.dataset.recordId === target)?.scrollIntoView({ block: 'start' }));
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(positionedFrame); };
  }, [drawer, focused, records, panelHost, referenceIds]);
  function capture() {
    if (!root.current || !ready || busy || editing) return;
    const selection = window.getSelection();
    const anchors = selection ? selectionAnchors(root.current, selection, article) : [];
    if (!selection || !anchors.length) { setSelected(null); return; }
    setTranslating(null);
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    setSelected({ anchors, left: Math.max(12, Math.min(rect.left, window.innerWidth - 370)), top: rect.top >= 115 ? rect.top - 49 : Math.min(rect.bottom + 9, window.innerHeight - 54) });
  }
  async function commit(next: Annotation[]) {
    setBusy(true); setError(''); pending.current = next;
    onSaveStateChange({ articleId: article.id, phase: 'saving' });
    try {
      await saveAnnotations(article.id, next);
      if (next.some(note => note.kind === 'note' && note.note.trim() && (!records.some(old => old.id === note.id) || records.find(old => old.id === note.id)?.note !== note.note))) trackProductEvent('annotation_saved');
      setRecords(next); pending.current = null; setFailed(false);
      onSaveStateChange({ articleId: article.id, phase: 'saved' });
    } catch (e) {
      setFailed(true);
      const message = e instanceof Error ? e.message : '请检查浏览器存储权限。';
      onSaveStateChange({ articleId: article.id, phase: 'error', message, retry: () => {
        if (pending.current) void commit(pending.current).catch(() => setError('保存仍未成功，待保存内容保留在当前页面，请重试。'));
      } });
      throw e;
    } finally { setBusy(false); }
  }

  async function format(kind: Exclude<MarkKind, 'note'>) {
    if (!selected || busy || failed) return;
    try { await commit(toggleStyle(article, records, selected.anchors, kind)); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败，请重试。'); }
  }
  function openMark(target: EventTarget | null) {
    if (window.getSelection()?.toString()) return;
    const span = target instanceof Element ? target.closest<HTMLElement>('[data-annotation-ids]') : null;
    if (!span) return;
    setFocused(span.dataset.annotationIds!.split(' ')); setDrawer(true); setSelected(null);
  }
  function locate(record: Annotation) {
    const anchor = record.anchors[0];
    const paragraph = root.current?.querySelector<HTMLElement>(`[data-paragraph-id="${CSS.escape(anchor.paragraphId)}"]`);
    const marked = Array.from(paragraph?.querySelectorAll<HTMLElement>('[data-annotation-ids]') || []).find(el => el.dataset.annotationIds?.split(' ').includes(record.id));
    (marked || paragraph)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); setFocused([record.id]);
  }
  useEffect(() => {
    if (!ready || !annotationId || locatedSource.current === annotationId) return;
    const record = allRecords.find(r => r.id === annotationId);
    if (!record) return;
    if (!panelHost) { setDrawer(true); return; }
    const frame = requestAnimationFrame(() => { locate(record); locatedSource.current = annotationId; });
    return () => cancelAnimationFrame(frame);
  }, [ready, annotationId, panelHost]);
  return <div className="annotation-reader" ref={root}>
    <div className="annotation-heading"><span className="annotation-hint">点词查看原文讲解；选中英文写个人批注</span><button className="text-button" aria-expanded={drawer} onClick={() => { setDrawer(!drawer); setFocused([]); }}><MessageSquare size={14} />批注与标记{ready ? ` · ${records.length + referenceCount}` : ''}</button></div>
    {status && <div className="annotation-save-status" role="status">{status}</div>}
    {error && <p className="annotation-error" role="alert">{error}</p>}
    <div className="article-body" onMouseDown={() => clearTimeout(clickTimer.current)} onDoubleClick={() => { clearTimeout(clickTimer.current); capture(); }} onMouseUp={capture} onKeyUp={event => { if (event.key !== 'Enter' && event.key !== ' ') capture(); }} onClick={event => {
      if (!window.getSelection()?.toString() && (event.target as Element).closest('[data-annotation-ids]')) {
        event.preventDefault();
        if (event.detail === 1) { const target = event.target; clickTimer.current = setTimeout(() => openMark(target), 260); }
      }
    }} onKeyDown={event => {
      if ((event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('[data-annotation-ids]')) { event.preventDefault(); openMark(event.target); }
    }}>
      {article.paragraphs.map((p, i) => <section className="reading-paragraph" key={p.id} id={p.id}>
        <span className="paragraph-number">{String(i + 1).padStart(2, '0')}</span>
        <div className="english" data-paragraph-id={p.id} dangerouslySetInnerHTML={{ __html: html[i] }} />
        <div className="reference-controls">{p.translation && <details className="reference" data-reading-detail={`${p.id}:查看译文`}><summary><ChevronRight size={14} />查看译文</summary><div className="reference-content">{p.translationOrigin === 'ai' && <p className="muted">AI 生成，请结合英文原文核对。</p>}{p.translation}</div></details>}
        </div>
      </section>)}
    </div>
    {selected && <div className="selection-toolbar" role="toolbar" aria-label="文字标记工具" style={{ left: selected.left, top: selected.top }} onMouseDown={event => event.preventDefault()}>
      {styles.map(({ kind, Icon }) => <button key={kind} className="icon-button" aria-label={names[kind]} title={`添加或取消${names[kind]}`} aria-pressed={styleCovered(records, selected.anchors, kind)} disabled={busy || failed} onClick={() => format(kind)}><Icon size={17} /></button>)}
      <span className="toolbar-divider" />
      <button className="icon-button" aria-label="添加批注" title="添加批注" disabled={busy || failed} onClick={() => {
        const existing = records.find(r => r.kind === 'note' && JSON.stringify(r.anchors) === JSON.stringify(selected.anchors));
        setEditing(existing || newAnnotation(article.id, 'note', selected.anchors)); setSelected(null);
      }}><MessageSquare size={17} /></button>
      <button className="icon-button" aria-label="复制选中文本" title="复制" onClick={async () => {
        try { await navigator.clipboard.writeText(selected.anchors.map(a => a.quote).join('\n\n')); setStatus('已复制选中文本'); }
        catch { setError('复制失败，可以使用 Ctrl+C 复制当前选区。'); }
      }}><Copy size={17} /></button>
      <button className="icon-button" aria-label="AI 翻译选中文本" title="AI 翻译" disabled={busy || failed} onClick={() => { setTranslating(selected); setSelected(null); }}><Languages size={17} /></button>
      <button className="icon-button" aria-label="引用选区问阅读助手" title="问问助手" onClick={() => { setAssistantQuote(selected.anchors); setAssistantOpen(true); setSelected(null); setTranslating(null); }}><Leaf size={17} /></button>
      <button className="icon-button" aria-label="关闭文字工具" title="关闭" onClick={() => setSelected(null)}><X size={15} /></button>
    </div>}
    <ReadingAssistant key={article.id} article={article} open={assistantOpen} quote={assistantQuote} onOpen={() => { setAssistantOpen(true); setSelected(null); setTranslating(null); }} onClose={() => setAssistantOpen(false)} onClearQuote={() => setAssistantQuote([])} />
    {translating && <SelectionTranslation key={`${article.id}:${JSON.stringify(translating.anchors)}`} article={article} selection={translating} onClose={() => setTranslating(null)} onNote={text => {
      setEditing(newAnnotation(article.id, 'note', translating.anchors, `AI 译文：\n${text}`)); setTranslating(null);
    }} />}
    {drawer && panelHost && createPortal(<aside ref={panel} className="annotation-drawer" aria-label="文章批注与标记">
      <header><div><span className="eyebrow">IN THE MARGINS</span><h2>批注与标记 <small>{records.length + referenceCount}</small></h2></div><button className="icon-button" aria-label="关闭批注面板" onClick={() => setDrawer(false)}><X size={19} /></button></header>
      <p className="muted">{records.length} 条个人批注与标记 · {referenceCount} 条原文讲解</p>
      <div className="annotation-filters" role="group" aria-label="批注分类">{([
        ['all', '全部', records.length + referenceCount], ['reference', '原文讲解', referenceCount], ['personal', '个人批注', records.filter(r => r.kind === 'note').length],
      ] as const).map(([value, label, count]) => <button type="button" key={value} aria-pressed={category === value} onClick={() => { setCategory(value); setFocused([]); }}>{label}<span>{count}</span></button>)}</div>
      <div className="annotation-list">{visible.map(record => {
        const valid = record.anchors.every(a => validAnchor(article.paragraphs.find(p => p.id === a.paragraphId), a));
        return <section className={`annotation-card ${focused.includes(record.id) ? 'focused' : ''}`} data-record-id={record.id} key={record.id}>
          <div className="annotation-card-heading"><span>{referenceIds.has(record.id) ? '原文讲解 · 自动关联' : names[record.kind]}</span><div className="annotation-card-meta"><span>段落 {article.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1}</span>{referenceIds.has(record.id) && <button className="icon-button" aria-label="编辑原文讲解" title="编辑讲解" disabled={busy || failed} onClick={() => setEditing(record)}><Pencil size={14} /></button>}</div></div>
          <details className="annotation-disclosure" open={expanded.includes(record.id)}><summary onClick={event => { event.preventDefault(); setExpanded(ids => ids.includes(record.id) ? ids.filter(id => id !== record.id) : [...ids, record.id]); }}><span>{record.term || record.anchors.map(a => a.quote).join(' … ')}</span><ChevronRight size={15} aria-hidden="true" /></summary>
          {record.note && <p className="personal-note">{record.note}</p>}
          {!valid && <p className="annotation-error">原文位置已变化，未自动重定位。</p>}
          <footer><button className="text-button" disabled={!valid} onClick={() => locate(record)}>回到原文 ↑</button>{referenceIds.has(record.id) ? <button className="text-button" disabled={busy || failed} onClick={() => setEditing(newAnnotation(article.id, 'note', record.anchors))}>添加个人批注</button> : <div>{record.kind === 'note' && <button className="icon-button" aria-label="编辑此条批注" disabled={busy || failed} onClick={() => setEditing(record)}><Pencil size={14} /></button>}<button className="icon-button delete-button" aria-label={`删除此条${names[record.kind]}`} disabled={busy || failed} onClick={async () => {
            try { await commit(records.filter(r => r.id !== record.id)); } catch (e) { setError(e instanceof Error ? e.message : '删除失败，请重试。'); }
          }}><Trash2 size={14} /></button></div>}</footer></details>
        </section>;
      })}{category !== 'personal' && !!(unmatched.length + supplements.length) && <section className="unlocated-references" aria-label="未定位词条与补充讲解"><h3>未定位词条与补充讲解 <small>{unmatched.length + supplements.length}</small></h3><p className="muted">尚未匹配到正文，内容已保留。</p>{unmatched.map(entry => <section className="annotation-card" key={entry.id}><div className="annotation-card-heading"><span>原文讲解 · 未定位</span><div className="annotation-card-meta"><span>段落 {article.paragraphs.findIndex(p => p.id === entry.paragraphId) + 1}</span><button className="icon-button" aria-label={`编辑未定位词条 ${entry.term}`} title="编辑讲解" disabled={busy || failed} onClick={() => setEditing({ id: entry.id, articleId: article.id, kind: 'note', anchors: [], term: entry.term, note: entry.explanation, createdAt: article.createdAt, updatedAt: article.createdAt })}><Pencil size={14} /></button></div></div><details className="annotation-disclosure"><summary><span>{entry.term}</span><ChevronRight size={15} aria-hidden="true" /></summary><p className="personal-note">{entry.explanation}</p></details></section>)}{supplements.map(item => <details className="unlocated-supplement" key={item.paragraphId}><summary>段落 {article.paragraphs.findIndex(p => p.id === item.paragraphId) + 1} · 未分词讲解</summary><p className="personal-note">{item.text}</p></details>)}</section>}{ready && !visible.length && (category === 'personal' || !(unmatched.length + supplements.length)) && <p className="muted">{category === 'personal' ? '还没有个人批注。选中正文，写下你的理解。' : category === 'reference' ? '这篇文章还没有原文讲解。' : '还没有标记。选中正文中的一句话，开始记录。'}</p>}</div>
    </aside>, panelHost)}
    {editing && <NoteEditor key={editing.id} record={editing} reference={referenceEntries.some(entry => entry.id === editing.id)} quote={!editing.anchors.length ? referenceEntries.find(entry => entry.id === editing.id)?.term : undefined} busy={busy} onClose={() => setEditing(null)} onSave={async record => {
      const entry = referenceEntries.find(entry => entry.id === record.id);
      if (entry) {
        setBusy(true); onSaveStateChange({ articleId: article.id, phase: 'saving' });
        try {
          const updated = await saveVocabularyEdit(record, entry.originalExplanation, editing.note, entry.paragraphId, editing.term);
          setReferenceArticle(updated); onArticleChange?.(updated);
          onSaveStateChange({ articleId: article.id, phase: 'saved' });
        } catch (e) {
          onSaveStateChange({ articleId: article.id, phase: 'error', message: '讲解未保存成功，请在编辑窗口重试。' }); throw e;
        } finally { setBusy(false); }
        return;
      }
      await commit([...records.filter(r => r.id !== record.id), record]);
      setFocused([record.id]);
    }} />}
  </div>;
}
