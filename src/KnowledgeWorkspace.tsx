import { useEffect, useMemo, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { ArrowLeft, ArrowUpRight, Check, Pencil, Star, X } from 'lucide-react';
import { db } from './db';
import { collectAnnotation, normalizeExpression, uncollectAnnotation, updatePersonalNote } from './knowledge';
import { textOf } from './importer';
import type { Annotation, Article, KnowledgeEntry, Occurrence } from './model';
import { articleVocabulary, resolveKnowledgeSource } from './vocabulary';
import { saveVocabularyEdit } from './vocabularyStore';
import KnowledgeCollection from './KnowledgeCollection';
import { trackProductEvent } from './productAnalytics';

function CollectionEditor({ record, entries, noteOnly, reference, onClose }: { record: Annotation; entries: KnowledgeEntry[]; noteOnly: boolean; reference?: { original: string; term?: string }; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expression, setExpression] = useState(record.term || reference?.term || record.anchors.map(a => a.quote).join(' … '));
  const [meaning, setMeaning] = useState('');
  const [note, setNote] = useState(record.note);
  const [selection, setSelection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const candidates = entries.filter(e => normalizeExpression(e.expression) === normalizeExpression(expression));
  const existing = candidates[0];
  const merge = !!existing;
  useEffect(() => { dialog.current?.showModal(); dialog.current?.querySelector<HTMLElement>(noteOnly ? 'textarea' : 'input')?.focus(); }, []);
  return <dialog ref={dialog} className="note-dialog collection-dialog" aria-labelledby="collection-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <form noValidate onSubmit={async e => {
      e.preventDefault(); if (busy) return;
      if (!note.trim()) { setError(reference ? '请填写词汇讲解。' : '请填写个人批注。'); return; }
      if (!expression.trim() || (!noteOnly && !meaning.trim())) {
        setError(!expression.trim() ? '请填写英文表达。' : '请填写核心释义。'); return;
      }
      setBusy(true); setError('');
      try {
        if (noteOnly && reference) await saveVocabularyEdit({ ...record, term: expression.trim(), note }, reference.original, record.note, undefined, record.term);
        else if (noteOnly) await updatePersonalNote({ ...record, term: expression.trim() }, note);
        else await collectAnnotation({ ...record, note }, expression, meaning, merge ? 'merge' : undefined, existing?.id, reference ? { original: reference.original, previousText: record.note } : undefined);
        if (!noteOnly) trackProductEvent('collection_saved');
        else trackProductEvent('annotation_saved');
        onClose();
      } catch (e) { setError(e instanceof Error ? e.message : '保存失败，请重试。'); }
      finally { setBusy(false); }
    }}>
      <header><h2 id="collection-title">{noteOnly ? reference ? '编辑原文讲解' : '编辑个人批注' : '收藏到知识库'}</h2><button type="button" className="icon-button" aria-label="关闭编辑窗口" disabled={busy} onClick={onClose}><X size={18} /></button></header>
      <label>{noteOnly ? '词条名称' : '英文表达'} <span className="required">*</span><input autoFocus value={expression} onChange={e => { setExpression(e.target.value); setError(''); }} /></label>
        <p className="muted">可调整词形或提炼短语，原始选区和来源仍会保留；已收藏的表达同步更新并按完全同名归并。</p>
      {!noteOnly && <>
        {merge && <p className="muted">已有完全相同的表达，将自动归并，并保留这次批注的释义和原文语境。</p>}
        <label>核心释义 <span className="required">*</span><input value={meaning} onChange={e => { setMeaning(e.target.value); setError(''); }} placeholder="用自己的话，留下一条简明释义" /></label>
        <p className="muted">每次收藏保留独立释义，同一个表达的所有批注集中呈现。</p>
      </>}
      <label>{reference ? '原文词汇讲解' : '个人批注'}<textarea autoFocus={noteOnly} rows={4} value={note} onChange={e => { setNote(e.target.value); setSelection(''); setError(''); }} onSelect={e => { const field = e.currentTarget; setSelection(field.value.slice(field.selectionStart, field.selectionEnd).trim()); }} /></label>
      <p className="muted">修改后同步更新{reference ? '词条和知识库来源讲解' : '来源批注'}，不会改动已有核心释义。</p>
      {!noteOnly && <button className="text-button" type="button" disabled={!selection || busy} onClick={() => { setMeaning(selection); setError(''); }}>用选中的{reference ? '讲解' : '批注'}文字填入释义</button>}
      <details><summary>查看原始选区</summary><blockquote>{record.anchors.map(a => a.quote).join(' … ')}</blockquote></details>
      {error && <p className="annotation-error" role="alert">{error}</p>}
      <footer><button type="button" className="text-button" disabled={busy} onClick={onClose}>取消</button><button className="primary-button" disabled={busy}><Check size={15} />{busy ? '正在保存…' : noteOnly ? reference ? '保存讲解' : '保存批注' : merge ? '合并来源并收藏' : '确认收藏'}</button></footer>
    </form>
  </dialog>;
}

export default function KnowledgeWorkspace({ article, onRead, onLibrary }: { article?: Article; onRead: (articleId: string, annotationId?: string) => void; onLibrary: () => void }) {
  const [data, setData] = useState<{ entries: KnowledgeEntry[]; sources: Occurrence[]; notes: Annotation[]; articles: Article[] }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ record: Annotation; noteOnly: boolean; reference?: { original: string; term?: string } }>();
  const [status, setStatus] = useState('');
  useEffect(() => {
    const subscription = liveQuery(() => db.transaction('r', db.knowledge, db.occurrences, db.annotations, db.articles, async () => ({
      entries: await db.knowledge.orderBy('createdAt').reverse().toArray(), sources: await db.occurrences.toArray(), notes: await db.annotations.toArray(), articles: await db.articles.toArray(),
    }))).subscribe({ next: setData, error: () => setError('读取知识库失败，请刷新重试。') });
    return () => subscription.unsubscribe();
  }, []);
  const entries = data?.entries || [];
  const vocabulary = useMemo(() => (data?.articles || []).map(a => articleVocabulary(a)), [data?.articles]);
  const automatic = vocabulary.flatMap(v => v.annotations);
  const referenceEntries = vocabulary.flatMap(v => [...v.entries.values()].flat());
  const referenceFor = (record: Annotation) => {
    const entry = referenceEntries.find(e => e.id === record.id);
    return entry ? { original: entry.originalExplanation, term: entry.term } : undefined;
  };
  const sourceFor = (record: Annotation) => {
    const reference = referenceFor(record);
    return data?.sources.find(s => s.articleId === record.articleId && (reference ? s.reference?.original === reference.original && s.reference.annotation.anchors[0].paragraphId === record.anchors[0].paragraphId : !s.reference && s.annotationId === record.id));
  };
  const notes = [...(data?.notes || []), ...automatic].filter(n => n.kind === 'note' && n.articleId === article?.id).sort((a, b) => {
    const index = (n: Annotation) => article!.paragraphs.findIndex(p => p.id === n.anchors[0].paragraphId);
    return index(a) - index(b) || a.anchors[0].start - b.anchors[0].start;
  });
  async function uncollect(record: Annotation, sourceId?: string) {
    if (busy) return;
    setBusy(true); setError('');
    try { await uncollectAnnotation(sourceId || sourceFor(record)?.annotationId || record.id); setStatus('已取消收藏，原批注保留。'); }
    catch { setError('取消收藏失败，原记录仍保留，请重试。'); }
    finally { setBusy(false); }
  }
  function sourceContent(record: Annotation) {
    const origin = data?.articles.find(a => a.id === record.articleId);
    return <><p className="knowledge-context">{record.anchors.map(a => textOf(origin?.paragraphs.find(p => p.id === a.paragraphId)?.html || a.quote)).join('\n\n')}</p><button className="text-button" onClick={() => onRead(record.articleId, record.id)}>回到文章中的这一段 <ArrowUpRight size={14} /></button></>;
  }
  return <div className={article ? "knowledge-page" : "knowledge-page knowledge-page-redesigned"}>
    {article && <button className="text-button" onClick={() => article ? onRead(article.id) : onLibrary()}><ArrowLeft size={15} />{article ? '返回阅读' : '返回文章库'}</button>}
    {article && <div className="knowledge-heading"><span className="eyebrow">{article ? 'KEEP WHAT MATTERS' : 'YOUR KNOWLEDGE'}</span><h1>{article ? '整理本篇' : '留下来的表达'}</h1>{article && <p>{article.title}</p>}</div>}
    {error && <p className="annotation-error" role="alert">{error}</p>}
    <p className="knowledge-status" role="status">{status}</p>
    {!data ? <p className="muted">正在打开批注与知识库…</p> : article ? <>
      <div className="knowledge-list-meta">全部批注 · 按原文顺序 <span>{notes.filter(n => referenceFor(n)).length} 条原文讲解 · {notes.filter(n => !referenceFor(n)).length} 条个人批注 · {notes.filter(n => sourceFor(n)).length} 条已收藏</span></div>
      {notes.map(record => {
        const source = sourceFor(record), entry = entries.find(e => e.id === source?.entryId), reference = referenceFor(record);
        return <article className="organized-note" key={record.id}>
          <header><span className="muted">段落 {article.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1} · {reference ? '原文讲解 · 自动识别' : '个人批注'}</span><button className="collection-star" aria-pressed={!!source} disabled={busy} onClick={() => source ? void uncollect(record) : setEditing({ record, noteOnly: false, reference })}><Star size={17} fill={source ? 'currentColor' : 'none'} />{source ? '已收藏' : '未收藏'}</button></header>
          <h2>{record.term || reference?.term || record.anchors.map(a => a.quote).join(' … ')}</h2>{reference ? <details><summary>查看词汇讲解</summary><p className="personal-note">{record.note}</p></details> : <p className="personal-note">{record.note}</p>}<button className="text-button" onClick={() => setEditing({ record, noteOnly: true, reference })}><Pencil size={13} />{reference ? '编辑讲解' : '编辑批注'}</button>
          {entry && <p className="collected-meaning">{entry.expression} · {entry.meaning}</p>}
          <details><summary>查看原文语境</summary>{sourceContent(record)}</details>
        </article>;
      })}
      {!notes.length && <div className="empty-state">还没有批注或可关联的原文词条。返回阅读，添加讲解或写下你的理解。</div>}
    </> : <KnowledgeCollection data={data} onLibrary={onLibrary} renderSources={entry => <>{data.sources.filter(s => s.entryId === entry.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(source => {
          const record = resolveKnowledgeSource(source, data.articles, data.notes), origin = data.articles.find(a => a.id === source.articleId);
          if (!record || !origin) return null;
          return <section className="knowledge-source" key={source.id}><h3>{origin.title}</h3><p className="muted">{origin.source || '个人导入'} · 段落 {origin.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1} · {source.reference ? '原文讲解' : '个人批注'}</p><p className="collected-meaning">{source.meaning || entry.meaning}</p><blockquote>{record.anchors.map(a => a.quote).join(' … ')}</blockquote>{sourceContent(record)}<p className="personal-note">{record.note}</p><div className="knowledge-source-actions"><button className="text-button" onClick={() => setEditing({ record, noteOnly: true, reference: source.reference ? { original: source.reference.original } : undefined })}><Pencil size={13} />{source.reference ? '编辑讲解' : '编辑批注'}</button><button className="collection-star" disabled={busy} aria-pressed="true" onClick={() => void uncollect(record, source.annotationId)}><Star size={15} fill="currentColor" />已收藏</button></div></section>;
        })}</>} />}
    {editing && <CollectionEditor key={editing.record.id} record={editing.record} noteOnly={editing.noteOnly} reference={editing.reference} entries={entries} onClose={() => setEditing(undefined)} />}
  </div>;
}
