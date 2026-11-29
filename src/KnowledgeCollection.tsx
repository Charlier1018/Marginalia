import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import { ArrowDownToLine, ArrowLeft, ArrowUpRight, Bookmark, Check, ChevronRight, Copy, FolderPlus, Leaf, Pencil, Plus, Search, Shuffle, Trash2, X } from 'lucide-react';
import { db } from './db';
import type { KnowledgeEntry } from './model';
import { basketColors, type BasketColor, basketsKey, collectionMarkdown, entryContexts, randomEntries, searchCollection, validateBaskets, type CollectionData, type ThemeBasket } from './collection';
import './knowledgeCollection.css';

function CollectionDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { const dialog = ref.current; if (!dialog) return; dialog.showModal(); (dialog.querySelector<HTMLElement>('input:not([type=checkbox]), textarea') ?? dialog).focus(); }, []);
  return <dialog ref={ref} className="note-dialog kb-dialog" aria-labelledby={titleId} onCancel={onClose}><header><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="关闭窗口" onClick={onClose}><X size={18} /></button></header>{children}</dialog>;
}

export default function KnowledgeCollection({ data, renderSources, onLibrary }: { data: CollectionData; renderSources: (entry: KnowledgeEntry) => ReactNode; onLibrary: () => void }) {
  const [view, setView] = useState<'collection' | 'baskets' | 'rediscover'>('collection');
  const [baskets, setBaskets] = useState<ThemeBasket[]>();
  const [basketId, setBasketId] = useState<string>();
  const [query, setQuery] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const content = useRef<HTMLElement>(null);
  function updateQuery(value: string) { setQuery(value); setPageNumber(1); }
  const [random, setRandom] = useState<string[]>([]);
  const [assign, setAssign] = useState<KnowledgeEntry>();
  const [editor, setEditor] = useState<{ id?: string; name: string; color?: BasketColor }>();
  const [deleting, setDeleting] = useState<ThemeBasket>();
  const [fallback, setFallback] = useState<string>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sub = liveQuery(() => db.meta.get(basketsKey)).subscribe({ next: value => setBaskets(validateBaskets(value ? JSON.parse(value.value) : [])), error: () => setError('主题篮子读取失败，请刷新重试。') });
    return () => sub.unsubscribe();
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!page.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(items => items.forEach(item => {
      if (item.isIntersecting) { item.target.classList.add('kb-arrived'); observer.unobserve(item.target); }
    }), { threshold: 0.08 });
    page.current.querySelectorAll('.kb-reveal').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [view, basketId, query, data.entries.length, baskets?.length, random, pageNumber]);
  const selected = baskets?.find(b => b.id === basketId);
  const scoped = selected ? selected.entryIds.flatMap(id => data.entries.find(e => e.id === id) || []) : view === 'rediscover' ? random.flatMap(id => data.entries.find(e => e.id === id) || []) : data.entries;
  const results = searchCollection(scoped, query, data);
  const paginated = view === 'collection';
  const pageCount = Math.max(1, Math.ceil(results.length / 8));
  const currentPage = Math.min(pageNumber, pageCount);
  const offset = paginated ? (currentPage - 1) * 8 : 0;
  const visibleResults = paginated ? results.slice(offset, offset + 8) : results;
  function turnPage(next: number) {
    setPageNumber(next);
    content.current?.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const exportResult = collectionMarkdown(scoped, data);
  const unavailable = selected ? selected.entryIds.length - scoped.length : 0;
  async function mutate(change: (items: ThemeBasket[]) => ThemeBasket[], success: string) {
    if (saving) return;
    setSaving(true); setError('');
    try {
      await db.transaction('rw', db.meta, async () => {
        const current = await db.meta.get(basketsKey);
        const items = validateBaskets(current ? JSON.parse(current.value) : []);
        await db.meta.put({ key: basketsKey, value: JSON.stringify(change(items)) });
      });
      setMessage(success); return true;
    } catch { setError('未能保存主题篮子，请重试。'); return false; }
    finally { setSaving(false); }
  }
  function changeView(next: typeof view) {
    setView(next); setBasketId(undefined); updateQuery('');
    if (next === 'rediscover') setRandom(randomEntries(data.entries));
  }
  async function copyAll() {
    try { await navigator.clipboard.writeText(exportResult.text); setMessage(`已复制 ${scoped.length} 个表达${unavailable ? `，跳过 ${unavailable} 个失效条目` : ''}`); }
    catch { setFallback(exportResult.text); }
  }
  return <div className="kb-collection" ref={page}>
    <header className="kb-hero"><div><span className="eyebrow">THE COMMONPLACE BOOK</span><h1>字句有归处<span>，</span><br />灵感有来处<span>。</span></h1><div className="kb-tally"><span><b>{data.entries.length.toString().padStart(2, '0')}</b> 个表达</span><i /><span><b>{(baskets?.length || 0).toString().padStart(2, '0')}</b> 个主题篮子</span></div></div><div className="kb-still-life" aria-hidden="true"><div className="kb-loose-sheet"><span>MARGINALIA / FIELD NOTES</span><Leaf size={54} strokeWidth={0.7} /><em>Words worth<br />keeping.</em><span>拾起字句，让思考生长。</span></div><div className="kb-paper-under" /><span className="kb-still-caption">A SMALL ARCHIVE OF YOUR OWN</span></div></header>
    <nav className="kb-nav" aria-label="知识库视图"><button aria-current={view === 'collection' ? 'page' : undefined} onClick={() => changeView('collection')}><Bookmark size={15} />全部收藏 <small>{data.entries.length}</small></button><button aria-current={view === 'baskets' ? 'page' : undefined} onClick={() => changeView('baskets')}><FolderPlus size={15} />主题篮子 <small>{baskets?.length || 0}</small></button><button aria-current={view === 'rediscover' ? 'page' : undefined} onClick={() => changeView('rediscover')}><Shuffle size={15} />随机重遇</button></nav>
    {error && <p className="annotation-error" role="alert">{error}</p>}
    {view === 'baskets' && !selected ? <section className="kb-baskets-section"><div className="kb-section-head"><div><span className="eyebrow">A PLACE FOR EVERY THOUGHT</span><h2>给表达，分一个主题。</h2><p>同一个表达，可以住进不同的篮子。</p></div><button className="secondary-button" disabled={!baskets || saving} onClick={() => setEditor({ name: '' })}><Plus size={15} />新建主题</button></div><div className="kb-folder-grid">{baskets?.map((basket, i) => <button className="kb-folder kb-reveal" data-tone={i % 3} data-color={basket.color} key={basket.id} onClick={() => { setBasketId(basket.id); updateQuery(''); }}><span className="kb-folder-tab">COLLECTION / {String(i + 1).padStart(2, '0')}</span><span className="kb-folder-papers" aria-hidden="true"><i /><i /><i /></span><span className="kb-folder-front"><Leaf size={24} strokeWidth={1} /><strong>{basket.name}</strong><span>{basket.entryIds.filter(id => data.entries.some(e => e.id === id)).length} 个表达 <ArrowUpRight size={17} /></span></span></button>)}<button className="kb-folder-new" disabled={!baskets || saving} onClick={() => setEditor({ name: '' })}><FolderPlus size={27} strokeWidth={1} /><span>新建一个主题篮子</span><small>为下一次表达，留一处空间</small></button></div>{!baskets && <p className="muted">正在打开主题篮子…</p>}</section> : <section className="kb-content-section" ref={content}>
      {selected && <button className="text-button kb-basket-back" onClick={() => { setBasketId(undefined); updateQuery(''); }}><ArrowLeft size={14} />所有主题篮子</button>}
      <div className="kb-section-head"><div><span className="eyebrow">{selected ? 'YOUR WRITING BASKET' : view === 'rediscover' ? 'A LITTLE SERENDIPITY' : 'MY COLLECTION'}</span><h2>{selected?.name || (view === 'rediscover' ? '再遇见，曾经心动的字句。' : '记忆，留存，收藏。')}</h2><p>{selected ? `${scoped.length} 个表达 · 长期保留，随时取用` : view === 'rediscover' ? '无需计划，不必打分。换一组，让熟悉的字句重新发芽。' : '从「页」边，到「叶」边。'}</p></div><div className="kb-heading-actions">{selected ? <><button className="icon-button" aria-label="编辑主题篮子" onClick={() => setEditor({ id: selected.id, name: selected.name, color: selected.color })}><Pencil size={16} /></button><button className="icon-button" aria-label="删除主题篮子" onClick={() => setDeleting(selected)}><Trash2 size={16} /></button><button className="secondary-button" disabled={!scoped.length} onClick={() => void copyAll()}><Copy size={15} />复制全部</button></> : view === 'rediscover' && <button className="secondary-button" disabled={!data.entries.length} onClick={() => setRandom(randomEntries(data.entries))}><Shuffle size={15} />换一组</button>}</div></div>
      {view !== 'rediscover' && <div className="kb-search-row"><label className="search-field knowledge-search"><Search size={17} /><input aria-label="搜索知识库" placeholder="搜索英文表达、中文释义或原文语境…" value={query} onChange={e => updateQuery(e.target.value)} />{query && <button className="icon-button" aria-label="清空搜索" onClick={() => updateQuery('')}><X size={14} /></button>}</label><span>{results.length} 个表达</span></div>}
      {selected && exportResult.missing > 0 && <p className="kb-export-note">{exportResult.missing} 组批注缺少释义或例句，复制时会保留缺失提示。</p>}
      {selected && unavailable > 0 && <div className="kb-export-note">{unavailable} 个表达已不可用，复制时将跳过。<button className="text-button" disabled={saving} onClick={() => void mutate(items => items.map(b => b.id === selected.id ? { ...b, entryIds: b.entryIds.filter(id => data.entries.some(e => e.id === id)) } : b), '已移除失效引用')}>移除失效引用</button></div>}
      <div className={selected ? 'kb-basket-list' : 'kb-entry-grid'}>{visibleResults.map(({ entry, match }, index) => {
        const contexts = entryContexts(entry, data), memberships = baskets?.filter(b => b.entryIds.includes(entry.id)) || [];
        return <article className="kb-entry kb-reveal" key={entry.id}><header><span className="kb-index">{String(offset + index + 1).padStart(2, '0')} / {selected ? 'KEPT' : 'EXPRESSION'}</span><button className="kb-keep" disabled={!baskets || saving} aria-label={`将 ${entry.expression} 加入主题篮子`} onClick={() => setAssign(entry)}><FolderPlus size={15} />{memberships.length ? `${memberships.length} 个主题` : '收进篮子'}</button></header><h3>{entry.expression}</h3>{!selected && <><p className="kb-meaning">{entry.meaning}</p>{contexts[0]?.examples[0] && <blockquote className="kb-example">{contexts[0].examples[0]}</blockquote>}</>}{query && match && <span className="kb-match">命中：{match}</span>}<details className="kb-entry-detail"><summary><span>{selected ? '展开释义与原文' : `${contexts.length} 条批注 · 查看原文与用法`}</span><ChevronRight size={14} /></summary>{renderSources(entry)}</details>{selected && <button className="text-button kb-remove" disabled={saving} onClick={() => void mutate(items => items.map(b => b.id === selected.id ? { ...b, entryIds: b.entryIds.filter(id => id !== entry.id) } : b), '已从主题篮子移除，原收藏保留')}><X size={13} />移出此篮子</button>}</article>;
      })}</div>
      {paginated && pageCount > 1 && <nav className="kb-pagination" aria-label="收藏分页"><span aria-live="polite">第 {currentPage} / {pageCount} 页 · 共 {results.length} 个表达</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => turnPage(currentPage - 1)}><ArrowLeft size={14} />上一页</button><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => turnPage(currentPage + 1)}>下一页<ChevronRight size={14} /></button></div></nav>}
      {!results.length && <div className="kb-empty"><Leaf size={32} strokeWidth={1} /><h3>{query ? '暂时没有找到这句表达' : selected ? '这个主题，还留着空白。' : '值得留下的字句，会在这里相遇。'}</h3><p>{query ? '试试更短的词或已保存的中文释义。' : selected ? '从全部收藏中，把合适的表达收进来。' : '在文章的「整理本篇」中，收藏你想留下的批注。'}</p><button className="secondary-button" onClick={() => query ? updateQuery('') : selected ? changeView('collection') : onLibrary()}>{query ? '清空搜索' : selected ? '去全部收藏挑选' : '去文章库阅读'}<ArrowUpRight size={14} /></button></div>}
    </section>}
    <footer className="kb-footnote"><Leaf size={14} /><span>读有所留，写有所用。</span><span>READ · KEEP · RETURN</span></footer>
    {assign && <CollectionDialog title="收进主题篮子" onClose={() => setAssign(undefined)}><p className="kb-dialog-expression">{assign.expression}</p><p className="muted">可以同时收进多个主题，内容始终同步。</p><div className="kb-assign-list">{baskets?.map(basket => { const included = basket.entryIds.includes(assign.id); return <label key={basket.id}><input type="checkbox" checked={included} disabled={saving} onChange={() => void mutate(items => items.map(b => b.id === basket.id ? { ...b, entryIds: included ? b.entryIds.filter(id => id !== assign.id) : [...new Set([...b.entryIds, assign.id])] } : b), included ? '已移出主题篮子' : '已加入主题篮子')} /><span>{basket.name}</span><small>{basket.entryIds.length} 条批注</small></label>; })}</div><button className="text-button" disabled={saving} onClick={() => setEditor({ name: '' })}><Plus size={15} />新建主题篮子</button>{error && <p className="annotation-error" role="alert">{error}</p>}<footer><button className="primary-button" disabled={saving} onClick={() => setAssign(undefined)}><Check size={15} />完成</button></footer></CollectionDialog>}
    {editor && <CollectionDialog title={editor.id ? '编辑主题篮子' : '新建主题篮子'} onClose={() => !saving && setEditor(undefined)}><form onSubmit={async e => { e.preventDefault(); if (!editor.name.trim()) return; const name = editor.name.trim(); const ok = await mutate(items => editor.id ? items.map(b => b.id === editor.id ? { ...b, name, color: editor.color } : b) : [...items, { id: crypto.randomUUID(), name, color: editor.color, entryIds: assign ? [assign.id] : [] }], editor.id ? '主题篮子已保存' : '主题篮子已创建'); if (ok) setEditor(undefined); }}><label>主题名称<input autoFocus required maxLength={60} placeholder="例如：人与社会、观点表达…" value={editor.name} onChange={e => setEditor({ ...editor, name: e.target.value })} /></label><fieldset className="kb-color-picker"><legend>篮子颜色</legend><div>{[{ id: undefined, name: '默认' }, ...basketColors].map(color => <button type="button" key={color.id || 'default'} className="kb-color-option" data-color={color.id} aria-pressed={editor.color === color.id} onClick={() => setEditor({ ...editor, color: color.id })}><span className="kb-color-swatch" aria-hidden="true">{editor.color === color.id && <Check size={16} />}</span>{color.name}</button>)}</div></fieldset>{error && <p className="annotation-error" role="alert">{error}</p>}<footer><button type="button" className="text-button" disabled={saving} onClick={() => setEditor(undefined)}>取消</button><button className="primary-button" disabled={saving || !editor.name.trim()}><Plus size={15} />{saving ? '保存中…' : '保存主题'}</button></footer></form></CollectionDialog>}
    {deleting && <CollectionDialog title={`删除「${deleting.name}」？`} onClose={() => !saving && setDeleting(undefined)}><p className="muted">只删除这个主题分类，全部收藏中的表达和批注会继续保留。</p>{error && <p className="annotation-error" role="alert">{error}</p>}<footer><button className="text-button" disabled={saving} onClick={() => setDeleting(undefined)}>取消</button><button className="secondary-button" disabled={saving} onClick={async () => { if (await mutate(items => items.filter(b => b.id !== deleting.id), '主题已删除，原收藏保留')) { setDeleting(undefined); setBasketId(undefined); } }}><Trash2 size={15} />确认删除主题</button></footer></CollectionDialog>}
    {fallback !== undefined && <CollectionDialog title="手动复制 Markdown" onClose={() => setFallback(undefined)}><p className="muted">剪贴板暂时不可用，请选中下方内容复制。</p><textarea aria-label="导出的 Markdown" rows={12} readOnly value={fallback} onFocus={e => e.currentTarget.select()} /><footer><button className="secondary-button" onClick={() => setFallback(undefined)}><ArrowDownToLine size={15} />完成</button></footer></CollectionDialog>}
    {message && <div className="toast" role="status"><Check size={16} />{message}</div>}
  </div>;
}
