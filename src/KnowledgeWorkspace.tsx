import { useEffect, useMemo, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { ArrowLeft, ArrowUpRight, Check, Pencil, Search, Star, X } from 'lucide-react';
import { db } from './db';
import { collectAnnotation, normalizeExpression, uncollectAnnotation, updatePersonalNote } from './knowledge';
import { textOf } from './importer';
import type { Annotation, Article, KnowledgeEntry, Occurrence } from './model';
import { articleVocabulary, resolveKnowledgeSource } from './vocabulary';
import { saveVocabularyEdit } from './vocabularyStore';

function CollectionEditor({ record, entries, noteOnly, reference, onClose }: { record: Annotation; entries: KnowledgeEntry[]; noteOnly: boolean; reference?: { original: string; term?: string }; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expression, setExpression] = useState(reference?.term || record.anchors.map(a => a.quote).join(' … '));
  const [meaning, setMeaning] = useState('');
  const [note, setNote] = useState(record.note);
  const [mode, setMode] = useState<'merge' | 'separate' | undefined>();
  const [entryId, setEntryId] = useState('');
  const [selection, setSelection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const candidates = entries.filter(e => normalizeExpression(e.expression) === normalizeExpression(expression));
  const existing = candidates.find(e => e.id === entryId) || candidates[0];
  const merge = mode === 'merge' && !!existing;
  useEffect(() => { dialog.current?.showModal(); dialog.current?.querySelector<HTMLElement>(noteOnly ? 'textarea' : 'input')?.focus(); }, []);
  return <dialog ref={dialog} className="note-dialog collection-dialog" aria-labelledby="collection-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <form noValidate onSubmit={async e => {
      e.preventDefault(); if (busy) return;
      if (!note.trim()) { setError(reference ? '请填写词汇讲解。' : '请填写个人批注。'); return; }
      if (!noteOnly && (!expression.trim() || (candidates.length && !mode) || (!merge && !meaning.trim()))) {
        setError(!expression.trim() ? '请填写英文表达。' : candidates.length && !mode ? '请选择合并来源或另建独立知识。' : '请填写核心释义。'); return;
      }
      setBusy(true); setError('');
      try {
        if (noteOnly && reference) await saveVocabularyEdit({ ...record, note }, reference.original, record.note);
        else if (noteOnly) await updatePersonalNote(record, note);
        else await collectAnnotation({ ...record, note }, expression, meaning, mode, existing?.id, reference ? { original: reference.original, previousText: record.note } : undefined);
        onClose();
      } catch (e) { setError(e instanceof Error ? e.message : '保存失败，请重试。'); }
      finally { setBusy(false); }
    }}>
      <header><h2 id="collection-title">{noteOnly ? reference ? '编辑原文讲解' : '编辑个人批注' : '收藏到知识库'}</h2><button type="button" className="icon-button" aria-label="关闭编辑窗口" disabled={busy} onClick={onClose}><X size={18} /></button></header>
      {!noteOnly && <>
        <label>英文表达 <span className="required">*</span><input autoFocus value={expression} onChange={e => { setExpression(e.target.value); setMode(undefined); setEntryId(''); setError(''); }} /></label>
        <p className="muted">可调整词形或提炼短语，原始选区和来源仍会保留。</p>
        {!!candidates.length && <fieldset className="duplicate-options"><legend>已有相同表达</legend>{candidates.map(entry => <div key={entry.id}><p>{entry.expression} · {entry.meaning}</p><label><input type="radio" name="duplicate" checked={mode === 'merge' && existing?.id === entry.id} onChange={() => { setMode('merge'); setEntryId(entry.id); setError(''); }} />合并到这条知识，保留已有核心释义</label></div>)}<label><input type="radio" name="duplicate" checked={mode === 'separate'} onChange={() => { setMode('separate'); setError(''); }} />另建一条独立知识</label></fieldset>}
        <label>核心释义 <span className="required">*</span><input value={merge ? existing.meaning : meaning} readOnly={merge} onChange={e => { setMeaning(e.target.value); setError(''); }} placeholder="用自己的话，留下一条简明释义" /></label>
        <p className="muted">{merge ? '仅追加来源，不覆盖已有核心释义。' : '新收藏默认设为“不熟悉”。'}</p>
      </>}
      <label>{reference ? '原文词汇讲解' : '个人批注'}<textarea autoFocus={noteOnly} rows={4} value={note} onChange={e => { setNote(e.target.value); setSelection(''); setError(''); }} onSelect={e => { const field = e.currentTarget; setSelection(field.value.slice(field.selectionStart, field.selectionEnd).trim()); }} /></label>
      <p className="muted">修改后同步更新{reference ? '词条和知识库来源讲解' : '来源批注'}，不会改动已有核心释义。</p>
      {!noteOnly && <button className="text-button" type="button" disabled={!selection || merge || busy} onClick={() => { setMeaning(selection); setError(''); }}>用选中的{reference ? '讲解' : '批注'}文字填入释义</button>}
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
  const [search, setSearch] = useState('');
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
  return <div className="knowledge-page">
    <button className="text-button" onClick={() => article ? onRead(article.id) : onLibrary()}><ArrowLeft size={15} />{article ? '返回阅读' : '返回文章库'}</button>
    <div className="knowledge-heading"><span className="eyebrow">{article ? 'KEEP WHAT MATTERS' : 'YOUR KNOWLEDGE'}</span><h1>{article ? '整理本篇' : '留下来的表达'}</h1>{article && <p>{article.title}</p>}</div>
    {error && <p className="annotation-error" role="alert">{error}</p>}
    <p className="knowledge-status" role="status">{status}</p>
    {!data ? <p className="muted">正在打开批注与知识库…</p> : article ? <>
      <div className="knowledge-list-meta">全部批注 · 按原文顺序 <span>{notes.filter(n => referenceFor(n)).length} 条原文讲解 · {notes.filter(n => !referenceFor(n)).length} 条个人批注 · {notes.filter(n => sourceFor(n)).length} 条已收藏</span></div>
      {notes.map(record => {
        const source = sourceFor(record), entry = entries.find(e => e.id === source?.entryId), reference = referenceFor(record);
        return <article className="organized-note" key={record.id}>
          <header><span className="muted">段落 {article.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1} · {reference ? '原文讲解 · 自动识别' : '个人批注'}</span><button className="collection-star" aria-pressed={!!source} disabled={busy} onClick={() => source ? void uncollect(record) : setEditing({ record, noteOnly: false, reference })}><Star size={17} fill={source ? 'currentColor' : 'none'} />{source ? '已收藏' : '未收藏'}</button></header>
          <h2>{reference?.term || record.anchors.map(a => a.quote).join(' … ')}</h2>{reference ? <details><summary>查看词汇讲解</summary><p className="personal-note">{record.note}</p></details> : <p className="personal-note">{record.note}</p>}<button className="text-button" onClick={() => setEditing({ record, noteOnly: true, reference })}><Pencil size={13} />{reference ? '编辑讲解' : '编辑批注'}</button>
          {entry && <p className="collected-meaning">{entry.expression} · {entry.meaning}</p>}
          <details><summary>查看原文语境</summary>{sourceContent(record)}</details>
        </article>;
      })}
      {!notes.length && <div className="empty-state">还没有批注或可关联的原文词条。返回阅读，添加讲解或写下你的理解。</div>}
    </> : <>
      <label className="search-field knowledge-search"><Search size={16} /><input aria-label="搜索知识库" placeholder="搜索表达或核心释义" value={search} onChange={e => setSearch(e.target.value)} /></label>
      {entries.filter(e => (e.expression + ' ' + e.meaning).toLowerCase().includes(search.toLowerCase())).map(entry => <article className="organized-note knowledge-entry" key={entry.id}>
        <h2>{entry.expression}</h2><p>{entry.meaning}</p>
        <div className="knowledge-entry-meta"><label>熟悉程度 <select aria-label={`${entry.expression} 的熟悉程度`} value={entry.familiarity} disabled={busy} onChange={async e => {
          const familiarity = e.target.value as KnowledgeEntry['familiarity']; setBusy(true); setError('');
          try { await db.knowledge.update(entry.id, { familiarity, updatedAt: new Date().toISOString() }); setStatus('熟悉程度已保存。'); }
          catch { setError('熟悉程度保存失败，请重试。'); } finally { setBusy(false); }
        }}><option value="unfamiliar">不熟悉</option><option value="familiar">有印象</option><option value="mastered">已掌握</option></select></label><span>{data.sources.filter(s => s.entryId === entry.id).length} 个来源</span></div>
        <details><summary>查看来源与批注</summary>{data.sources.filter(s => s.entryId === entry.id).map(source => {
          const record = resolveKnowledgeSource(source, data.articles, data.notes), origin = data.articles.find(a => a.id === source.articleId);
          if (!record || !origin) return null;
          return <section className="knowledge-source" key={source.id}><h3>{origin.title}</h3><p className="muted">{origin.source || '个人导入'} · 段落 {origin.paragraphs.findIndex(p => p.id === record.anchors[0].paragraphId) + 1} · {source.reference ? '原文讲解' : '个人批注'}</p><blockquote>{record.anchors.map(a => a.quote).join(' … ')}</blockquote>{sourceContent(record)}<p className="personal-note">{record.note}</p><div className="knowledge-source-actions"><button className="text-button" onClick={() => setEditing({ record, noteOnly: true, reference: source.reference ? { original: source.reference.original } : undefined })}><Pencil size={13} />{source.reference ? '编辑讲解' : '编辑批注'}</button><button className="collection-star" disabled={busy} aria-pressed="true" onClick={() => void uncollect(record, source.annotationId)}><Star size={15} fill="currentColor" />已收藏</button></div></section>;
        })}</details>
      </article>)}
      {!entries.length && <div className="empty-state">还没有收藏的表达。读完文章后，在「整理本篇」挑选值得留下的批注。</div>}
      {!!entries.length && !entries.some(e => (e.expression + ' ' + e.meaning).toLowerCase().includes(search.toLowerCase())) && <p className="muted">没有找到匹配的表达。</p>}
    </>}
    {editing && <CollectionEditor key={editing.record.id} record={editing.record} noteOnly={editing.noteOnly} reference={editing.reference} entries={entries} onClose={() => setEditing(undefined)} />}
  </div>;
}
