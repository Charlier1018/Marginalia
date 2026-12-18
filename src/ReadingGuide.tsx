import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { authClient } from './auth';
import { finishGuide, readGuideProgress, type GuideChapter } from './guideProgress';
import './onboarding.css';

type Props = { request: number; ready: boolean; page: string; backup: boolean; sampleId?: string; onLibrary: () => void; onRead: (id: string) => void; onKnowledge: () => void; onJourney: () => void; onBackup: () => void; onCloseBackup: () => void };
type Step = { target: string; title: string; text: string; page?: 'library' | 'reader' | 'backup-entry' | 'backup-panel'; rows?: string[] };
const chapters: Record<GuideChapter, { title: string; steps: Step[] }> = {
  start: { title: '文章库', steps: [
    { target: '[data-guide="library"]', page: 'library', title: '文章，都留在这里', text: '文章库保存你导入的所有文章。右侧搜索框可以按标题查找，读过的文字随时都能回来。' },
    { target: '.import-button', title: '带来一篇想读的文章', text: '三种方式，按材料选择即可。现在先认识入口，稍后再导入自己的文章。', rows: ['浏览器扩展 · 在原网页点击剪藏，送回这里预览', '整篇粘贴 · 粘贴全文，整理正文与已有参考', '手动粘贴 · 分别填写正文、译文与讲解'] },
    { target: '[data-guide="knowledge"]', title: '阅读之后，还有回响', text: '知识库留下你收藏的批注；学习历程回看每周、每月的阅读投入。首次进入时，我们再介绍具体用法。' },
    { target: '.recent-articles', title: '快速回到最近的阅读', text: '这里展示最近导入的三篇文章。下方「本地存储与备份」可以备份和恢复阅读数据，首次打开时会有说明。' },
    { target: '.reading-paragraph .english', page: 'reader', title: '从一个词，留下一点思考', text: '这是网站自带的示例文章。阅读时用鼠标划选词句，会出现编辑工具，可高亮、加粗、下划线或写批注。结束引导后就能亲手试一试。' },
    { target: '.assistant-launcher', title: '难懂的地方，问问阅读助手', text: '右下角的助手可以围绕当前文章交流，也可以引用划选内容提问。引导不会自动发起 AI 请求；登录后可使用 AI，并受账号调用额度限制。' },
    { target: '.organize-entry', title: '把值得留下的批注收藏起来', text: '读完后，点击文末「整理本篇」，挑选批注收藏到知识库。你也可以随时从账号菜单重新打开新手指引。' },
  ] },
  knowledge: { title: '知识库', steps: [
    { target: '.kb-nav button:nth-child(1)', title: '所有收藏，在这里相遇', text: '「全部收藏」展示你留下的收藏，可以搜索英文表达、中文释义或原文语境。还没有收藏时，先去文章里留下批注，再整理收藏。' },
    { target: '.kb-nav button:nth-child(2)', title: '用主题篮子整理思考', text: '把收藏归入不同主题，同一条收藏可以收进多个篮子，内容保持同步。' },
    { target: '.kb-nav button:nth-child(3)', title: '和旧收藏随机重遇', text: '每轮随机展示四个收藏；收藏不足四个时展示已有内容。换一轮，给熟悉的表达一次新的相遇。' },
  ] },
  journey: { title: '学习历程', steps: [
    { target: '.lj-switch', title: '按周或月，回看投入', text: '切换「周」「月」查看学习记录，也可以回看历史周期。记录衡量网站中的主动使用时长，不代表掌握程度；学习时长保存在本地，不包含在文章备份里。' },
  ] },
  backup: { title: '本地存储与备份', steps: [
    { target: '.backup-trigger', page: 'backup-entry', title: '从这里打开备份面板', text: '左侧栏底部的「本地存储与备份」是入口。点击后，可以设置自动备份、手动导出或恢复数据。下一步带你看看面板。' },
    { target: '.backup-auto-section', page: 'backup-panel', title: '自动备份，需要先连接文件', text: '支持的浏览器中，开启后选择一个专用 JSON 文件。网站运行时，数据变化会更新这个文件；它不会保留历史版本，也不是云同步。' },
    { target: '.backup-manual-section', title: '手动导出，恢复前先备份', text: '「导出备份」下载当前数据；「恢复备份」会替换当前数据，开启的自动备份也会随之更新。恢复前请先另存一份现有数据。' },
    { target: '.backup-dialog footer', title: '哪些会保存，哪些不会', text: '备份包含文章、批注、知识库、来源和主题篮子，不含学习时长和助手对话。关闭备份窗口不会停止已开启的自动备份。' },
  ] },
};

export default function Onboarding(props: Props) {
  const [userId, setUserId] = useState<string>();
  const [chapter, setChapter] = useState<GuideChapter>();
  const [chooser, setChooser] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect>();
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const actions = useRef(props); actions.current = props;
  const sessionDone = useRef(new Set<string>());
  const account = useRef<string | undefined>(undefined);
  const returnFocus = useRef<HTMLElement | null>(null);
  const id = useId();
  const scope = userId || 'visitor';
  const step = chapter ? chapters[chapter].steps[index] : undefined;
  const open = chooser || !!chapter;

  useEffect(() => {
    if (!authClient) return;
    let live = true;
    void authClient.auth.getSession().then(({ data }) => { if (live) { account.current = data.session?.user.id; setUserId(account.current); } });
    const { data } = authClient.auth.onAuthStateChange((_event, session) => { if (live) { const next = session?.user.id; setUserId(next); if (account.current !== next) { setChapter(undefined); setChooser(false); } account.current = next; } });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => { if (props.request) { setChapter(undefined); setChooser(true); } }, [props.request]);

  function start(next: GuideChapter, firstStep = 0) {
    if (next === 'knowledge') actions.current.onKnowledge();
    if (next === 'journey') actions.current.onJourney();
    setIndex(firstStep); setChooser(false); setRect(undefined); setChapter(next);
  }
  function close() {
    if (chapter) { finishGuide(scope, chapter); sessionDone.current.add(`${scope}:${chapter}`); }
    setChapter(undefined); setChooser(false);
  }
  useEffect(() => {
    if (!props.ready || open) return;
    const timer = window.setInterval(() => {
      if (document.getElementById('root')?.hasAttribute('inert') || document.querySelector('dialog[open]:not(.guide-dialog)') && !actions.current.backup) return;
      const progress = readGuideProgress(scope);
      const done = (key: GuideChapter) => progress[key] || sessionDone.current.has(`${scope}:${key}`);
      if (!done('start')) { if (userId && !actions.current.backup) start('start'); return; }
      const next = actions.current.backup ? 'backup' : actions.current.page === 'knowledge' ? 'knowledge' : actions.current.page === 'journey' ? 'journey' : undefined;
      if (next && !done(next)) start(next, next === 'backup' ? 1 : 0);
    }, 600);
    return () => window.clearInterval(timer);
  }, [props.ready, props.page, props.backup, userId, scope, open]);

  useEffect(() => {
    if (!open) return;
    if (!dialog.current?.open) returnFocus.current = document.activeElement as HTMLElement;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true }); };
  }, [open, chapter, props.backup]);
  useEffect(() => {
    if (!step) return;
    if (step.page === 'backup-entry') actions.current.onCloseBackup();
    if (step.page === 'backup-panel') actions.current.onBackup();
    if (step.page === 'library') actions.current.onLibrary();
    if (step.page === 'reader' && actions.current.sampleId) actions.current.onRead(actions.current.sampleId);
    setRect(undefined);
    let target: HTMLElement | null = null;
    const update = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const element = document.querySelector<HTMLElement>(step.target);
      const current = element?.getBoundingClientRect();
      if (element && (element !== target || current && (current.bottom < 70 || current.top > window.innerHeight - 40))) { target = element; element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); }
      const box = element?.getBoundingClientRect();
      setRect(box && box.width && box.height ? box : undefined);
    };
    update();
    const timer = window.setInterval(update, 250);
    window.addEventListener('resize', update);
    card.current?.focus({ preventScroll: true });
    return () => { clearInterval(timer); window.removeEventListener('resize', update); };
  }, [step]);

  if (!open) return null;
  const rightSpace = viewport.width - (rect?.right || 0) - 64;
  const leftSpace = (rect?.left || 0) - 64;
  const side = !!rect && viewport.width > 700 && Math.max(rightSpace, leftSpace) >= 260;
  const onRight = rightSpace >= leftSpace;
  const width = Math.min(390, viewport.width - 32, side ? Math.max(rightSpace, leftSpace) : 390);
  const height = card.current?.offsetHeight || 330;
  const cx = rect ? Math.max(20, Math.min(viewport.width - 20, rect.x + rect.width / 2)) : viewport.width / 2;
  const cy = rect ? Math.max(20, Math.min(viewport.height - 20, rect.y + rect.height / 2)) : 100;
  const left = side && rect ? onRight ? rect.right + 48 : rect.left - width - 48 : Math.max(16, Math.min(viewport.width - width - 16, cx - width / 2));
  const proposedTop = side ? Math.max(16, Math.min(viewport.height - height - 16, cy - height / 2)) : rect && rect.bottom + height + 55 < viewport.height ? rect.bottom + 55 : Math.max(16, (rect?.top || viewport.height) - height - 55);
  const top = Math.max(16, Math.min(viewport.height - Math.min(height, viewport.height - 32) - 16, proposedTop));
  const arrowPath = side && rect ? `M ${onRight ? left - 7 : left + width + 7} ${top + Math.min(height / 2, 100)} Q ${onRight ? rect.right + 30 : rect.left - 30} ${cy - 45} ${onRight ? rect.right + 21 : rect.left - 21} ${cy}` : `M ${left + width / 2} ${top < cy ? top + height + 6 : top - 6} Q ${cx + 50} ${cy + (top < cy ? -70 : 70)} ${cx} ${cy + (top < cy ? -1 : 1) * ((rect?.height || 0) / 2 + 22)}`;
  return <dialog ref={dialog} className="guide-dialog" aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); close(); }}>
    {chooser ? <div className="guide-card guide-chooser"><button className="guide-close icon-button" aria-label="退出新手指引" onClick={close}><X size={18} /></button><span className="eyebrow">A LITTLE GUIDANCE</span><h2 id={`${id}-title`}>从哪里开始？</h2><p>可以反复查看，也可以随时跳过。引导不会替你修改阅读内容。</p><div className="guide-chapters">{(Object.keys(chapters) as GuideChapter[]).map(key => <button key={key} onClick={() => start(key)}>{chapters[key].title}<ArrowRight size={16} /></button>)}</div><button className="text-button" onClick={close}>暂时跳过</button></div> : step && <>
      <svg className="guide-ink" width="100%" height="100%" aria-hidden="true"><defs><mask id={`${id}-mask`}><rect width="100%" height="100%" fill="white" />{rect && <ellipse cx={cx} cy={cy} rx={Math.min(rect.width / 2 + 15, viewport.width / 2 - 10)} ry={rect.height / 2 + 12} fill="black" />}</mask><marker id={`${id}-arrow`} markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto"><path d="M1 1 L9 5 L1 9" fill="none" stroke="#fff8e8" strokeWidth="2" /></marker></defs><rect width="100%" height="100%" fill="#253326" fillOpacity=".53" mask={`url(#${id}-mask)`} />{rect && <><ellipse cx={cx} cy={cy} rx={Math.min(rect.width / 2 + 19, viewport.width / 2 - 6)} ry={rect.height / 2 + 16} fill="none" stroke="#fff8e8" strokeWidth="2" transform={`rotate(-2 ${cx} ${cy})`} /><path d={arrowPath} fill="none" stroke="#fff8e8" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="7 10" markerEnd={`url(#${id}-arrow)`} /></>}</svg>
      <div ref={card} className="guide-card" tabIndex={-1} style={{ left, top, width }}><div className="guide-meta"><span>{chapters[chapter!].title} · {index + 1} / {chapters[chapter!].steps.length}</span><button className="icon-button" aria-label="退出新手指引" onClick={close}><X size={18} /></button></div><h2 id={`${id}-title`}>{step.title}</h2><p>{step.page === 'reader' && !props.sampleId ? '示例文章已被移除。你可以导入一篇文章后体验划词编辑，或继续了解其他阅读功能。' : step.text}</p>{step.rows && <ul>{step.rows.map(row => <li key={row}>{row}</li>)}</ul>}{!rect && <small className="guide-missing">此处暂未显示对应区域，仍可继续阅读说明。</small>}<footer><button className="text-button" onClick={close}>跳过引导</button><div>{index > 0 && <button className="icon-button" aria-label="上一步" onClick={() => setIndex(i => i - 1)}><ArrowLeft size={17} /></button>}<button className="primary-button" onClick={() => index === chapters[chapter!].steps.length - 1 ? close() : setIndex(i => i + 1)}>{index === chapters[chapter!].steps.length - 1 ? '开始体验' : '下一步'}<ArrowRight size={16} /></button></div></footer></div>
    </>}
  </dialog>;
}
