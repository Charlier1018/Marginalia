import { useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { ArrowLeft, ArrowUpRight, BookOpen, Bookmark, Clock3, Check, ChevronRight, FileText, House, Library, Minus, Plus, Search, Settings2, Trash2, X } from 'lucide-react';
import { db, deleteArticleData, exportData, loadArticles, restoreArticles } from './db';
import { wordCount } from './importer';
import type { Article } from './model';
import ImportDialog from './ImportDialog';
import AnnotatedReader from './AnnotatedReader';
import KnowledgeWorkspace from './KnowledgeWorkspace';
import LittleWorld from './LittleWorld';
import { useWorldReading } from './useWorldReading';
import LearningJourney from './LearningJourney';
import Home from './Home';
import ThemeSwitcher from './ThemeSwitcher';
import { useJourney } from './useJourney';
import quotes from './quotes.json';
import { readBackup } from './backup';
import { useNavigation } from './navigation';
import { readFontSize, useReadingPosition } from './readingPosition';
import SaveStatus, { type SaveState } from './SaveStatus';
import { updateWelcome } from './welcome';
import { consumeClip } from './clipImport';
import AutoBackupPanel from './AutoBackupPanel';
import AILogin from './AILogin';
import Feedback from './Feedback';
import Onboarding from './ReadingGuide';
import { useProductAnalytics } from './useProductAnalytics';

function Reference({ label, children, detailId }: { label: string; children: string; detailId?: string }) {
  return <details className="reference" data-reading-detail={detailId}><summary><ChevronRight size={14} />{label}</summary><div className="reference-content">{children}</div></details>;
}

export default function App({progress, onSync}: {progress?: import('./accountProgress').ProgressDB; onSync?: () => void} = {}) {
  useEffect(() => {
    const originalTitle = document.title;
    const updateTitle = () => { document.title = document.hidden ? '等你翻页 ˙ᵕ˙' : originalTitle; };
    document.addEventListener('visibilitychange', updateTitle);
    updateTitle();
    return () => { document.removeEventListener('visibilitychange', updateTitle); document.title = originalTitle; };
  }, []);
  const journey = useJourney(progress);
  const [quote] = useState(() => quotes[Math.floor(Math.random() * quotes.length)]);
  const [articles, setArticles] = useState<Article[]>([]);
  const { articleId: activeId, navigate: setActiveId, reset: resetNavigation, page, annotationId, openKnowledge, openOrganize, openSource, openJourney, openHome } = useNavigation();
  const [knowledgeCount, setKnowledgeCount] = useState(0);
  const [lastReadId, setLastReadId] = useState<string | null>(() => { try { return localStorage.getItem('marginalia:last-article'); } catch { return null; } });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [panelHost, setPanelHost] = useState<HTMLDivElement | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ articleId: '', phase: 'loading' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { if (!loading) updateWelcome(error); }, [loading, error]);
  const [importing, setImporting] = useState(false);
  const [clipMaterial, setClipMaterial] = useState<string>();
  const clipChecked = useRef(false);
  useEffect(() => {
    if (clipChecked.current) return;
    clipChecked.current = true;
    try { const material = consumeClip(sessionStorage); if (material) { setClipMaterial(material); setImporting(true); } }
    catch (e) { setError((e as Error).message); }
  }, []);
  const [referenceArticle, setReferenceArticle] = useState<Article | undefined>();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [backup, setBackup] = useState(false);
  const [guideRequest, setGuideRequest] = useState(0);
  const [search, setSearch] = useState('');
  const [fontSize, setFontSize] = useState(readFontSize);
  const [fontMenu, setFontMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const main = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useProductAnalytics(!loading && !error, page === 'reader' ? activeId || undefined : undefined, main);
  const active = articles.find(a => a.id === activeId);
  useWorldReading(!loading && !importing && !referenceArticle && !backup && !feedbackOpen && ((page === 'reader' && !!active) || page === 'knowledge'), setNotice, progress);
  useEffect(() => {
    let live = true;
    loadArticles().then(items => { if (live) { setArticles(items); setLoading(false); } })
      .catch(() => { if (live) { setError('无法打开本地数据库，请检查浏览器是否允许此网站保存数据，然后刷新重试。'); setLoading(false); } });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const subscription = liveQuery(() => db.articles.orderBy('createdAt').reverse().toArray()).subscribe({
      next: setArticles, error: () => setError('读取文章更新失败，请刷新重试。'),
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const subscription = liveQuery(() => db.knowledge.count()).subscribe({ next: setKnowledgeCount, error: () => {} });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (page === 'reader' && active) {
      setLastReadId(active.id);
      try { localStorage.setItem('marginalia:last-article', active.id); } catch { /* Reading works without preference storage. */ }
    }
  }, [page, active?.id]);
  useEffect(() => { setFontMenu(false); setDrawerOpen(false); if (!activeId || page !== 'reader') main.current?.scrollTo(0, 0); }, [activeId, page]);
  useEffect(() => { if (!loading && activeId && !active) resetNavigation(); }, [loading, activeId, active]);
  useEffect(() => { try { localStorage.setItem('marginalia:font-size', String(fontSize)); } catch { /* Reading still works without preference storage. */ } }, [fontSize]);
  useReadingPosition(main, page === 'reader' ? active?.id : undefined, saveState.articleId === active?.id && saveState.phase !== 'loading');
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer); } }, [notice]);

  async function saveArticle(article: Article) {
    setSaveState({ articleId: article.id, phase: 'saving' });
    try {
      if (referenceArticle) await db.articles.put(article); else await db.articles.add(article);
    } catch (e) {
      setSaveState({ articleId: article.id, phase: 'error', message: '文章未保存成功，请在导入窗口重试。' }); throw e;
    }
    setSaveState({ articleId: article.id, phase: 'saved' });
    setArticles(items => [article, ...items.filter(item => item.id !== article.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setActiveId(article.id); setImporting(false); setClipMaterial(undefined); setReferenceArticle(undefined); setNotice('文章已保存到此浏览器');
  }

  async function deleteArticle(article: Article) {
    try {
      const [count, sources] = await Promise.all([db.annotations.where('articleId').equals(article.id).count(), db.occurrences.where('articleId').equals(article.id).count()]);
      if (!window.confirm(`确定删除《${article.title}》吗？${count || sources ? `其中的 ${count} 条个人批注与标记及 ${sources} 条收藏来源也会删除；没有其他来源的知识条目将一并删除。` : ''}删除后只能通过先前导出的备份恢复。`)) return;
      await deleteArticleData(article.id); setArticles(await loadArticles()); if (activeId === article.id) setActiveId(null); setNotice('文章已删除');
    }
    catch { setError('删除失败，文章仍保留，请重试。'); }
  }
  async function exportBackup() {
    try {
      const records = await exportData();
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `marginalia-${new Date().toLocaleDateString('sv-SE')}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice('已导出文章、批注、知识库与主题篮子备份');
    } catch { setError('备份导出失败，请重试。'); }
  }
  async function importBackup(selected: File) {
    try {
      const restored = readBackup(JSON.parse(await selected.text()));
      if (!window.confirm(`备份包含 ${restored.articles.length} 篇文章、${restored.annotations.length} 条批注与标记、${restored.knowledge.length} 条知识及 ${restored.baskets.length} 个主题篮子。恢复将替换当前全部 ${articles.length} 篇文章、批注与标记、知识库及主题篮子，不影响学习历程。已开启的自动备份也会更新，请先另存当前数据。继续恢复吗？`)) return;
      await restoreArticles(restored.articles, restored.annotations, restored.knowledge, restored.occurrences, restored.baskets);
      setArticles(await loadArticles()); resetNavigation(); setBackup(false); setNotice('备份已恢复');
    } catch (e) { setError(`恢复失败：${e instanceof Error ? e.message : '文件无法读取'}。现有数据未被替换。`); }
  }
  const filtered = articles.filter(a => a.title.toLowerCase().includes(search.toLowerCase()));
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="sidebar-top"><a className="brand" href="#" onClick={e => { e.preventDefault(); openHome(); }}><span className="brand-icon">m<span>✳</span></span><span>Marginalia<span className="brand-dot">.</span></span></a>
      <p className="brand-caption">READ. NOTICE. KEEP.</p>
      <button className="primary-button import-button" disabled={loading || !!error} onClick={() => setImporting(true)}><Plus size={17} />导入文章</button>
      <div className="nav-label">我的阅读空间</div>
      <button className={`nav-item ${page === 'home' ? 'selected' : ''}`} onClick={openHome}><House size={18} />阅读角</button>
      <button data-guide="library" className={`nav-item ${['library', 'reader', 'organize'].includes(page) ? 'selected' : ''}`} onClick={() => setActiveId(null)}><Library size={18} />文章库<span className="nav-count">{articles.length.toString().padStart(2, '0')}</span></button>
      <button data-guide="knowledge" className={`nav-item ${page === 'knowledge' ? 'selected' : ''}`} onClick={openKnowledge}><Bookmark size={18} />知识库</button>
      <button className={`nav-item ${page === 'journey' ? 'selected' : ''}`} onClick={openJourney}><Clock3 size={18} />学习历程</button></div>
      <div className="sidebar-section"><div className="nav-label">最近导入</div><div className="recent-articles" tabIndex={0} role="region" aria-label="最近导入文章">{articles.slice(0, 3).map(a => <button key={a.id} className={`recent-article ${activeId === a.id ? 'active' : ''}`} onClick={() => setActiveId(a.id)}><span className="recent-dot" /><span>{a.title}</span></button>)}</div></div>
      <div className="sidebar-bottom"><AILogin onSync={onSync} onBackup={() => setBackup(true)} onFeedback={() => setFeedbackOpen(true)} onGuide={() => setGuideRequest(value => value + 1)} /></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumb"><button onClick={() => { if (['reader', 'organize', 'library'].includes(page)) setActiveId(null); }}>{page === 'world' ? '休闲空间' : page === 'home' ? '阅读角' : page === 'journey' ? '学习历程' : page === 'knowledge' ? '知识库' : '文章库'}</button>{active && <><ChevronRight size={13} /><span>{page === 'organize' ? '整理本篇' : '阅读'}</span></>}</div><span className="topbar-motto">A little reading, a lasting thought.</span><div className="topbar-appearance"><ThemeSwitcher /></div></header>
      {error && <div className="error-banner" role="alert">{error}<button className="icon-button" aria-label="关闭错误提示" onClick={() => setError('')}><X size={16} /></button></div>}
            <AutoBackupPanel visible={backup} ready={!loading && !error} onOpen={() => setBackup(true)} onClose={() => setBackup(false)} onExport={() => void exportBackup()} onRestore={() => file.current?.click()} />
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { const selected = e.target.files?.[0]; if (selected) void importBackup(selected); e.target.value = ''; }} />
      <div className={`reading-workspace ${drawerOpen && active && page === 'reader' ? 'panel-open' : ''}`}><main ref={main} className="main-scroll">
        {loading ? <div className="empty-state">正在打开你的阅读空间…</div> : page === 'home' ? <Home articles={articles} knowledgeCount={knowledgeCount} lastReadId={lastReadId} journey={journey} onRead={setActiveId} onImport={() => setImporting(true)} onLibrary={() => setActiveId(null)} onKnowledge={openKnowledge} onJourney={openJourney} /> : page === 'world' ? <LittleWorld progress={progress} back={openJourney} /> : page === 'journey' ? <LearningJourney {...journey} quote={quote} /> : page === 'knowledge' || (page === 'organize' && active) ? <KnowledgeWorkspace key={page + (active?.id || '')} article={page === 'organize' ? active : undefined} onRead={openSource} onLibrary={() => setActiveId(null)} /> : active ? <div className="reader-layout">
          <div className="reader-toolbar"><button className="text-button back-button" onClick={() => setActiveId(null)}><ArrowLeft size={15} />返回文章库</button><div className="reader-tools"><button className="text-button" onClick={() => openOrganize(active.id)}>整理本篇</button><SaveStatus state={saveState.articleId === active.id ? saveState : { articleId: active.id, phase: 'loading' }} /><div className="font-control"><button className={`icon-button type-button ${fontMenu ? 'on' : ''}`} aria-label="阅读字号" aria-expanded={fontMenu} onClick={() => setFontMenu(!fontMenu)}>Aa</button>{fontMenu && <div className="font-popover"><span>正文字号</span><button className="icon-button" aria-label="减小字号" disabled={fontSize <= 16} onClick={() => setFontSize(fontSize - 1)}><Minus size={15} /></button><span>{fontSize}</span><button className="icon-button" aria-label="增大字号" disabled={fontSize >= 28} onClick={() => setFontSize(fontSize + 1)}><Plus size={15} /></button></div>}</div>{active.url && <a className="icon-button" href={active.url} target="_blank" rel="noopener noreferrer" aria-label="打开原文"><ArrowUpRight size={18} /></a>}</div></div>
          <article className="reader" style={{ '--reading-size': `${fontSize}px` } as React.CSSProperties}>
            <div className="article-kicker"><span className="source-pill">{active.source || '个人导入'}</span><span>ENGLISH READING</span>{active.sample && <span className="sample-badge">示例文章</span>}</div>
            <h1>{active.title}</h1>
            <div className="article-meta"><span><BookOpen size={14} />{wordCount(active)} 词</span><span className="meta-dot">·</span><span>{active.paragraphs.length} 个段落</span><span className="meta-dot">·</span><span>{new Date(active.createdAt).toLocaleDateString('zh-CN')} 导入</span></div>
            <div className="reading-note"><span className="note-line" />先读英文，让理解发生。译文与讲解，留在需要的时候。</div>
            <AnnotatedReader key={active.id} article={active} drawer={drawerOpen} setDrawer={setDrawerOpen} panelHost={panelHost} onSaveStateChange={setSaveState} annotationId={annotationId} onArticleChange={updated => setArticles(items => items.map(item => item.id === updated.id ? updated : item))} />
            <div className="article-appendix"><span className="eyebrow">READING REFERENCES</span><button className="text-button" onClick={() => setReferenceArticle(active)}>重新整理参考内容</button></div>
            {active.referenceText && <details className="original-reference" data-reading-detail="original-reference"><summary>查看导入时的参考全文</summary><div className="reference-content">{active.referenceText}</div></details>}
            <div className="organize-entry"><button className="primary-button" onClick={() => openOrganize(active.id)}>整理本篇 · 挑选值得留下的批注</button></div><footer className="article-end"><span /> <span className="end-symbol">✳</span> <span /><p>读到这里，也是一次积累。</p><button className="text-button" onClick={() => main.current?.scrollTo({ top: 0, behavior: 'smooth' })}>回到文章开头 ↑</button></footer>
          </article>
        </div> : <div className="library-page"><div className="library-heading"><div><span className="eyebrow">YOUR PERSONAL LIBRARY</span><h1>给思考，留一点页边。</h1><p>从一篇文章开始，让每一次阅读有所留下。</p></div><span className="library-decoration">m<span>✳</span></span></div><div className="library-controls"><h2>全部文章 <span>{articles.length}</span></h2><label className="search-field"><Search size={16} /><input placeholder="搜索文章标题" aria-label="搜索文章标题" value={search} onChange={e => setSearch(e.target.value)} /></label></div><div className="article-list">{filtered.map((a, i) => <div className="article-row" key={a.id}><span className="row-number">{String(i + 1).padStart(2, '0')}</span><button className="article-row-main" onClick={() => setActiveId(a.id)}><div className="row-meta">{a.source || '个人导入'}<span>·</span>{wordCount(a)} 词{a.sample && <span className="sample-badge">示例</span>}</div><h3>{a.title}</h3><span className="row-date">{new Date(a.createdAt).toLocaleDateString('zh-CN')} 导入</span></button><button className="icon-button delete-button" aria-label={`删除文章 ${a.title}`} onClick={() => deleteArticle(a)}><Trash2 size={16} /></button><button className="icon-button" aria-label={`阅读 ${a.title}`} onClick={() => setActiveId(a.id)}><ArrowUpRight size={20} /></button></div>)}</div>{!filtered.length && <div className="empty-state"><FileText size={30} /><h3>{search ? '没有找到这篇文章' : '你的下一篇阅读，从这里开始'}</h3><p>{search ? '换一个标题关键词试试。' : '粘贴英文正文，创建你的第一篇阅读。'}</p>{!search && <button className="primary-button" onClick={() => setImporting(true)}><Plus size={16} />导入文章</button>}</div>}<div className="library-footnote"><Settings2 size={15} />阅读后打开「整理本篇」，将值得留下的批注收藏到知识库。</div></div>}
      </main>{drawerOpen && active && page === 'reader' && <div className="annotation-panel-host" ref={setPanelHost} />}</div>
    </div>
    {(importing || referenceArticle) && <ImportDialog initialMaterial={clipMaterial} article={referenceArticle} onClose={() => { setImporting(false); setClipMaterial(undefined); setReferenceArticle(undefined); }} onSave={saveArticle} />}
    {feedbackOpen && <Feedback onClose={() => setFeedbackOpen(false)} />}
    <Onboarding request={guideRequest} ready={!loading && !error && !importing && !referenceArticle} page={page} backup={backup} sampleId={articles.find(article => article.sample)?.id} onLibrary={() => setActiveId(null)} onRead={setActiveId} onKnowledge={openKnowledge} onJourney={openJourney} onBackup={() => setBackup(true)} onCloseBackup={() => setBackup(false)} />
    {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
  </div>;
}
