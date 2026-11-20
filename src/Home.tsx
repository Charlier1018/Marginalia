import { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Bookmark, Clock3, Library, Plus } from 'lucide-react';
import type { Article } from './model';
import type { useJourney } from './useJourney';
import { dailyTotals, dayKey, formatMinutes } from './journey';
import { wordCount } from './importer';
import './home.css';

type Props = {
  articles: Article[]; knowledgeCount: number; lastReadId: string | null; journey: ReturnType<typeof useJourney>;
  onRead: (id: string) => void; onImport: () => void; onLibrary: () => void; onKnowledge: () => void; onJourney: () => void;
};
export default function Home({ articles, knowledgeCount, lastReadId, journey, onRead, onImport, onLibrary, onKnowledge, onJourney }: Props) {
  const lastRead = articles.find(article => article.id === lastReadId);
  const article = lastRead ?? articles[0];
  const zone = journey.config?.timeZone ?? 'Asia/Shanghai';
  const now = Date.now();
  const totals = useMemo(() => dailyTotals(journey.intervals, zone), [journey.intervals, zone]);
  const today = totals[dayKey(now, zone)] ?? 0;
  const date = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'long', day: 'numeric', weekday: 'long' }).format(now);
  const year = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric' }).format(now);
  return <div className="home-page">
    <div className="home-welcome"><span className="eyebrow">MY READING NOOK</span><time className="home-date" dateTime={dayKey(now, zone)} aria-label={`${date}, ${year}`}><span>{date}</span><small>{year}</small></time></div>
    <section className="home-hero" aria-label="今日阅读">
      <div className="home-intro"><span className="home-kicker">READ · NOTICE · KEEP</span><h1>把今天的好奇，<br />留在页边<span>。</span></h1><p><em lang="en">Reading maketh a full man; conference a ready man; and writing an exact man.</em><br />阅读使人充实，交谈使人敏捷，写作使人精确。<br /><small>— Francis Bacon · 培根</small></p><div className="home-actions"><button className="primary-button" onClick={() => article ? onRead(article.id) : onImport()}><BookOpen size={17} />{lastRead ? '继续阅读' : article ? '开始阅读' : '导入第一篇文章'}<ArrowRight size={16} /></button>{article && <button className="text-button" onClick={onImport}><Plus size={16} />导入文章</button>}</div></div>
      {article ? <button className="home-reading-card responsive-card" onClick={() => onRead(article.id)}><div className="home-book-top"><BookOpen size={23} /><span>{lastRead ? '接着上次的阅读' : '从这一篇开始'}</span><ArrowUpRight size={18} /></div><div className="home-book-body"><span className="eyebrow">{article.source || '你的书架'}</span><h2>{article.title}</h2><div className="home-book-rule" /><span className="home-book-meta">{wordCount(article)} 词 <span>·</span> {article.paragraphs.length} 个段落{article.sample && <span>· 示例文章</span>}</span></div><span className="home-book-bottom">翻开文章，让理解发生。<ArrowRight size={16} /></span></button> : <div className="home-empty-book"><BookOpen size={45} strokeWidth={1} /><span>你的第一页，留给好奇。</span><p>粘贴一篇英文文章，开启自己的阅读空间。</p></div>}
    </section>
    <div className="home-section-title"><h2>你的阅读空间</h2><span>阅读、留下，再回顾。</span></div>
    <div className="home-destinations">
      <button className="home-destination responsive-card" onClick={onLibrary}><span className="home-destination-icon"><Library size={22} strokeWidth={1.5} /></span><h3>文章库<ArrowUpRight size={17} /></h3><p>那些想读的、读过的，都在这里。</p><span className="home-card-count">{articles.length} 篇文章</span></button>
      <button className="home-destination responsive-card" onClick={onKnowledge}><span className="home-destination-icon"><Bookmark size={22} strokeWidth={1.5} /></span><h3>知识库<ArrowUpRight size={17} /></h3><p>把遇见的表达，变成自己的积累。</p><span className="home-card-count">{knowledgeCount} 条收藏</span></button>
      <button className="home-destination responsive-card" onClick={onJourney}><span className="home-destination-icon"><Clock3 size={22} strokeWidth={1.5} /></span><h3>学习历程<ArrowUpRight size={17} /></h3><p>看看投入的时间，和走过的日子。</p><span className="home-card-count">{journey.error ? '记录暂不可用' : !journey.config ? '正在读取记录…' : today > 0 ? `今天已投入 ${formatMinutes(today)} 分钟` : '今天，从一点阅读开始'}</span></button>
    </div>
    <footer className="home-footer"><span />读有所思，思有所留。<span /></footer>
  </div>;
}
