import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SaveState } from './SaveStatus';
import { Bold, Check, ChevronRight, Copy, Highlighter, MessageSquare, Pencil, Trash2, Underline, X } from 'lucide-react';
import type { Annotation, Article, MarkKind, TextAnchor } from './model';
import { db, saveAnnotations } from './db';
import { decorateParagraph, newAnnotation, selectionAnchors, styleCovered, toggleStyle, validAnchor } from './annotations';

const names: Record<MarkKind, string> = { bold: '加粗', underline: '下划线', highlight: '高亮', note: '批注' };
const styles = [
  { kind: 'bold' as const, Icon: Bold }, { kind: 'underline' as const, Icon: Underline }, { kind: 'highlight' as const, Icon: Highlighter },
];

function NoteEditor({ record, busy, onClose, onSave }: { record: Annotation; busy: boolean; onClose: () => void; onSave: (record: Annotation) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(record.note);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); dialog.current?.querySelector('textarea')?.focus(); }, []);
  return <dialog ref={dialog} className="note-dialog" aria-labelledby="note-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); if (!text.trim() || busy) return;
      try { await onSave({ ...record, note: text.trim(), updatedAt: new Date().toISOString() }); onClose(); }
      catch (e) { setError(e instanceof Error ? e.message : '保存失败，请重试。'); }
    }}>
      <header><h2 id="note-title">{record.note ? '编辑批注' : '写下你的理解'}</h2><button type="button" className="icon-button" aria-label="关闭批注编辑" disabled={busy} onClick={onClose}><X size={18} /></button></header>
      <blockquote>{record.anchors.map(a => a.quote).join(' … ')}</blockquote>
      <label>个人批注<textarea autoFocus rows={6} value={text} onChange={event => setText(event.target.value)} placeholder="记下此刻的理解，不必急着整理成标准答案。" /></label>
      {error && <p className="annotation-error" role="alert">{error}</p>}
      <footer><button type="button" className="text-button" disabled={busy} onClick={onClose}>取消</button><button className="primary-button" disabled={busy || !text.trim()}><Check size={15} />{busy ? '正在保存…' : '保存批注'}</button></footer>
    </form>
  </dialog>;
}

export default function AnnotatedReader({ article, drawer, setDrawer, panelHost, onSaveStateChange }: { article: Article; drawer: boolean; setDrawer: (open: boolean) => void; panelHost: HTMLElement | null; onSaveStateChange: (state: SaveState) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const [records, setRecords] = useState<Annotation[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<{ anchors: TextAnchor[]; left: number; top: number } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const pending = useRef<Annotation[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState<string[]>([]);
  const [editing, setEditing] = useState<Annotation | null>(null);
  const html = useMemo(() => article.paragraphs.map(p => decorateParagraph(p, records)), [article.paragraphs, records]);
  const sorted = useMemo(() => {
    const positions = new Map(article.paragraphs.map((p, i) => [p.id, i]));
    return [...records].sort((a, b) => (positions.get(a.anchors[0].paragraphId)! - positions.get(b.anchors[0].paragraphId)!) || a.anchors[0].start - b.anchors[0].start || a.createdAt.localeCompare(b.createdAt));
  }, [article.paragraphs, records]);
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
      if (!(event.target instanceof Element) || !event.target.closest('.selection-toolbar, [data-paragraph-id]')) hide();
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { hide(); if (!editing) setDrawer(false); } };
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
    const target = records.find(r => focused.includes(r.id) && r.kind === 'note')?.id || focused[0];
    panel.current?.querySelector<HTMLElement>(`[data-record-id="${CSS.escape(target)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [drawer, focused, records, panelHost]);
  function capture() {
    if (!root.current || !ready || busy || editing) return;
    const selection = window.getSelection();
    const anchors = selection ? selectionAnchors(root.current, selection, article) : [];
    if (!selection || !anchors.length) { setSelected(null); return; }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    setSelected({ anchors, left: Math.max(12, Math.min(rect.left, window.innerWidth - 320)), top: rect.top >= 115 ? rect.top - 49 : Math.min(rect.bottom + 9, window.innerHeight - 54) });
  }
  async function commit(next: Annotation[]) {
    setBusy(true); setError(''); pending.current = next;
    onSaveStateChange({ articleId: article.id, phase: 'saving' });
    try {
      await saveAnnotations(article.id, next);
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
  return <div className="annotation-reader" ref={root}>
    <div className="annotation-heading"><span className="annotation-hint">选中英文，留下标记或批注</span><button className="text-button" aria-expanded={drawer} onClick={() => { setDrawer(!drawer); setFocused([]); }}><MessageSquare size={14} />批注与标记{ready ? ` · ${records.length}` : ''}</button></div>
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
        <div className="reference-controls">{[['查看译文', p.translation], ['词汇讲解', p.notes]].filter(([, text]) => text).map(([label, text]) => <details className="reference" data-reading-detail={`${p.id}:${label}`} key={label}><summary><ChevronRight size={14} />{label}</summary><div className="reference-content">{text}</div></details>)}</div>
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
      <button className="icon-button" aria-label="关闭文字工具" title="关闭" onClick={() => setSelected(null)}><X size={15} /></button>
    </div>}
    {drawer && panelHost && createPortal(<aside ref={panel} className="annotation-drawer" aria-label="文章批注与标记">
      <header><div><span className="eyebrow">IN THE MARGINS</span><h2>批注与标记 <small>{records.length}</small></h2></div><button className="icon-button" aria-label="关闭批注面板" onClick={() => setDrawer(false)}><X size={19} /></button></header>
      <p className="muted">按原文顺序排列，保留每一次阅读的语境。</p>
      <div className="annotation-list">{sorted.map(record => {
        const valid = record.anchors.every(a => validAnchor(article.paragraphs.find(p => p.id === a.paragraphId), a));
        return <section className={`annotation-card ${focused.includes(record.id) ? 'focused' : ''}`} data-record-id={record.id} key={record.id}>
          <div className="annotation-card-heading"><span>{names[record.kind]}</span><span>段落 {article.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1}</span></div>
          <blockquote>{record.anchors.map(a => a.quote).join(' … ')}</blockquote>
          {record.note && <p className="personal-note">{record.note}</p>}
          {!valid && <p className="annotation-error">原文位置已变化，未自动重定位。</p>}
          <footer><button className="text-button" disabled={!valid} onClick={() => locate(record)}>回到原文 ↑</button><div>{record.kind === 'note' && <button className="icon-button" aria-label="编辑此条批注" disabled={busy || failed} onClick={() => setEditing(record)}><Pencil size={14} /></button>}<button className="icon-button delete-button" aria-label={`删除此条${names[record.kind]}`} disabled={busy || failed} onClick={async () => {
            try { await commit(records.filter(r => r.id !== record.id)); } catch (e) { setError(e instanceof Error ? e.message : '删除失败，请重试。'); }
          }}><Trash2 size={14} /></button></div></footer>
        </section>;
      })}{ready && !records.length && <p className="muted">还没有标记。选中正文中的一句话，开始记录。</p>}</div>
    </aside>, panelHost)}
    {editing && <NoteEditor record={editing} busy={busy} onClose={() => setEditing(null)} onSave={async record => {
      await commit([...records.filter(r => r.id !== record.id), record]);
    }} />}
  </div>;
}
