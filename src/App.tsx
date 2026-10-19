import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronRight, FileText, Library, Minus, Plus, Search, Settings2, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { db, loadArticles, restoreArticles } from './db';
import { validateBackup, wordCount } from './importer';
import type { Article } from './model';
import ImportDialog from './ImportDialog';

function Reference({ label, children }: { label: string; children: string }) {
  return <details className="reference"><summary><ChevronRight size={14} />{label}</summary><div className="reference-content">{children}</div></details>;
}

export default function App() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [referenceArticle, setReferenceArticle] = useState<Article | undefined>();
  const [backup, setBackup] = useState(false);
  const [search, setSearch] = useState('');
  const [fontSize, setFontSize] = useState(20);
  const [fontMenu, setFontMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const main = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const active = articles.find(a => a.id === activeId);
  useEffect(() => {
    let live = true;
    loadArticles().then(items => { if (live) { setArticles(items); setActiveId(items[0]?.id ?? null); setLoading(false); } })
      .catch(() => { if (live) { setError('无法打开本地数据库，请检查浏览器是否允许此网站保存数据，然后刷新重试。'); setLoading(false); } });
    return () => { live = false; };
  }, []);
  useEffect(() => { main.current?.scrollTo(0, 0); setFontMenu(false); }, [activeId]);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer); } }, [notice]);

  async function saveArticle(article: Article) {
    if (referenceArticle) await db.articles.put(article);
    else await db.articles.add(article);
    setArticles(await loadArticles()); setActiveId(article.id); setImporting(false); setReferenceArticle(undefined); setNotice('文章已保存到此浏览器');
  }
  async function deleteArticle(article: Article) {
    if (!window.confirm(`确定删除《${article.title}》吗？删除后只能通过先前导出的备份恢复。`)) return;
    try { await db.articles.delete(article.id); setArticles(await loadArticles()); if (activeId === article.id) setActiveId(null); setNotice('文章已删除'); }
    catch { setError('删除失败，文章仍保留，请重试。'); }
  }
  async function exportBackup() {
    try {
      const records = await db.articles.toArray();
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), articles: records }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `marginalia-${new Date().toLocaleDateString('sv-SE')}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice('已导出文章备份');
    } catch { setError('备份导出失败，请重试。'); }
  }
  async function importBackup(selected: File) {
    try {
      const restored = validateBackup(JSON.parse(await selected.text()));
      if (!window.confirm(`备份包含 ${restored.length} 篇文章。恢复将替换当前全部 ${articles.length} 篇文章，请先导出当前数据。继续恢复吗？`)) return;
      await restoreArticles(restored);
      setArticles(await loadArticles()); setActiveId(null); setBackup(false); setNotice('备份已恢复');
    } catch (e) { setError(`恢复失败：${e instanceof Error ? e.message : '文件无法读取'}。现有数据未被替换。`); }
  }
  const filtered = articles.filter(a => a.title.toLowerCase().includes(search.toLowerCase()));
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setActiveId(null); }}><span className="brand-icon">m<span>✳</span></span><span>Marginalia<span className="brand-dot">.</span></span></a>
      <p className="brand-caption">READ. NOTICE. KEEP.</p>
      <button className="primary-button import-button" disabled={loading || !!error} onClick={() => setImporting(true)}><Plus size={17} />导入文章</button>
      <div className="nav-label">我的阅读空间</div>
      <button className="nav-item selected" onClick={() => setActiveId(null)}><Library size={18} />文章库<span className="nav-count">{articles.length.toString().padStart(2, '0')}</span></button>
      <div className="sidebar-section"><div className="nav-label">最近导入</div>{articles.slice(0, 5).map(a => <button key={a.id} className={`recent-article ${activeId === a.id ? 'active' : ''}`} onClick={() => setActiveId(a.id)}><span className="recent-dot" /><span>{a.title}</span></button>)}</div>
      <div className="sidebar-bottom"><div className="sidebar-quote">“留在页边的，<br />也是留在心里的。”</div><button className="backup-trigger" aria-label="本地存储与备份" onClick={() => setBackup(!backup)} aria-expanded={backup}><ShieldCheck size={16} /><span>本地存储与备份</span><ChevronDown size={13} /></button><span className="version">MARGINALIA · 阅读原型 v0.1</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumb"><button onClick={() => setActiveId(null)}>文章库</button>{active && <><ChevronRight size={13} /><span>阅读</span></>}</div><span className="topbar-motto">A little reading, a lasting thought.</span><div className="local-status"><span />仅保存在此浏览器</div></header>
      {error && <div className="error-banner" role="alert">{error}<button className="icon-button" aria-label="关闭错误提示" onClick={() => setError('')}><X size={16} /></button></div>}
      {backup && <div className="backup-panel"><div><strong>为阅读积累留一份备份</strong><p>清理网站数据会删除本地内容。导出 JSON 可保存在电脑上，恢复备份会替换现有文章。</p></div><button className="secondary-button" onClick={exportBackup}><ArrowDownToLine size={16} />导出备份</button><button className="secondary-button" onClick={() => file.current?.click()}><Upload size={16} />恢复备份</button><button className="icon-button" onClick={() => setBackup(false)} aria-label="关闭备份面板"><X size={17} /></button></div>}
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { const selected = e.target.files?.[0]; if (selected) void importBackup(selected); e.target.value = ''; }} />
      <main ref={main} className="main-scroll">
        {loading ? <div className="empty-state">正在打开你的阅读空间…</div> : active ? <div className="reader-layout">
          <div className="reader-toolbar"><button className="text-button back-button" onClick={() => setActiveId(null)}><ArrowLeft size={15} />返回文章库</button><div className="reader-tools"><span className="saved-status"><Check size={13} />已保存</span><div className="font-control"><button className={`icon-button type-button ${fontMenu ? 'on' : ''}`} aria-label="阅读字号" aria-expanded={fontMenu} onClick={() => setFontMenu(!fontMenu)}>Aa</button>{fontMenu && <div className="font-popover"><span>正文字号</span><button className="icon-button" aria-label="减小字号" disabled={fontSize <= 16} onClick={() => setFontSize(fontSize - 1)}><Minus size={15} /></button><span>{fontSize}</span><button className="icon-button" aria-label="增大字号" disabled={fontSize >= 28} onClick={() => setFontSize(fontSize + 1)}><Plus size={15} /></button></div>}</div>{active.url && <a className="icon-button" href={active.url} target="_blank" rel="noopener noreferrer" aria-label="打开原文"><ArrowUpRight size={18} /></a>}</div></div>
          <article className="reader" style={{ '--reading-size': `${fontSize}px` } as React.CSSProperties}>
            <div className="article-kicker"><span className="source-pill">{active.source || '个人导入'}</span><span>ENGLISH READING</span>{active.sample && <span className="sample-badge">示例文章</span>}</div>
            <h1>{active.title}</h1>
            <div className="article-meta"><span><BookOpen size={14} />{wordCount(active)} 词</span><span className="meta-dot">·</span><span>{active.paragraphs.length} 个段落</span><span className="meta-dot">·</span><span>{new Date(active.createdAt).toLocaleDateString('zh-CN')} 导入</span></div>
            <div className="reading-note"><span className="note-line" />先读英文，让理解发生。译文与讲解，留在需要的时候。</div>
            <div className="article-body">{active.paragraphs.map((p, i) => <section className="reading-paragraph" key={p.id} id={p.id}><span className="paragraph-number">{String(i + 1).padStart(2, '0')}</span><div className="english" dangerouslySetInnerHTML={{ __html: p.html }} /><div className="reference-controls">{p.translation && <Reference label="查看译文">{p.translation}</Reference>}{p.notes && <Reference label="词汇讲解">{p.notes}</Reference>}</div></section>)}</div>
            <div className="article-appendix"><span className="eyebrow">READING REFERENCES</span><p><button className="text-button" onClick={() => setReferenceArticle(active)}>重新整理参考内容</button></p>{active.unmatchedReference && <Reference label={active.sample ? '词汇盘点与文末补充' : '未归段参考与文末补充'}>{active.unmatchedReference}</Reference>}</div>
            {active.referenceText && <details className="original-reference"><summary>查看导入时的参考全文</summary><div className="reference-content">{active.referenceText}</div></details>}
            <footer className="article-end"><span /> <span className="end-symbol">✳</span> <span /><p>读到这里，也是一次积累。</p><button className="text-button" onClick={() => main.current?.scrollTo({ top: 0, behavior: 'smooth' })}>回到文章开头 ↑</button></footer>
          </article>
        </div> : <div className="library-page"><div className="library-heading"><div><span className="eyebrow">YOUR PERSONAL LIBRARY</span><h1>给思考，留一点页边。</h1><p>从一篇文章开始，让每一次阅读有所留下。</p></div><span className="library-decoration">m<span>✳</span></span></div><div className="library-controls"><h2>全部文章 <span>{articles.length}</span></h2><label className="search-field"><Search size={16} /><input placeholder="搜索文章标题" aria-label="搜索文章标题" value={search} onChange={e => setSearch(e.target.value)} /></label></div><div className="article-list">{filtered.map((a, i) => <div className="article-row" key={a.id}><span className="row-number">{String(i + 1).padStart(2, '0')}</span><button className="article-row-main" onClick={() => setActiveId(a.id)}><div className="row-meta">{a.source || '个人导入'}<span>·</span>{wordCount(a)} 词{a.sample && <span className="sample-badge">示例</span>}</div><h3>{a.title}</h3><span className="row-date">{new Date(a.createdAt).toLocaleDateString('zh-CN')} 导入</span></button><button className="icon-button delete-button" aria-label={`删除文章 ${a.title}`} onClick={() => deleteArticle(a)}><Trash2 size={16} /></button><button className="icon-button" aria-label={`阅读 ${a.title}`} onClick={() => setActiveId(a.id)}><ArrowUpRight size={20} /></button></div>)}</div>{!filtered.length && <div className="empty-state"><FileText size={30} /><h3>{search ? '没有找到这篇文章' : '你的下一篇阅读，从这里开始'}</h3><p>{search ? '换一个标题关键词试试。' : '粘贴英文正文，创建你的第一篇阅读。'}</p>{!search && <button className="primary-button" onClick={() => setImporting(true)}><Plus size={16} />导入文章</button>}</div>}<div className="library-footnote"><Settings2 size={15} />当前阶段：文章导入与阅读。划线批注、知识库和时间线将分阶段加入。</div></div>}
      </main>
    </div>
    {(importing || referenceArticle) && <ImportDialog article={referenceArticle} onClose={() => { setImporting(false); setReferenceArticle(undefined); }} onSave={saveArticle} />}
    {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
  </div>;
}
