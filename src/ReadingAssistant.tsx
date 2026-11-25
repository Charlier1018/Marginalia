import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, BookOpen, Leaf, MessageCircle, Square, X } from 'lucide-react';
import type { Article, TextAnchor } from './model';
import { chatRequest, requestAssistantChat, type ChatRequest } from './assistantChat';
import './readingAssistant.css';

export default function ReadingAssistant({ article, open, quote, onOpen, onClose, onClearQuote }: {
  article: Article; open: boolean; quote: TextAnchor[]; onOpen: () => void; onClose: () => void; onClearQuote: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [questions, setQuestions] = useState<{ text: string; quote: string; answer: string; phase: 'loading' | 'done' | 'error' | 'stopped'; error?: string; payload: ChatRequest }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; controller.current?.abort(); }; }, []);
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) input.current?.focus(); }, [open, quote]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [questions, open]);
  function close() { controller.current?.abort(); onClose(); trigger.current?.focus(); }
  async function send(retry = false) {
    if (controller.current || (!retry && !draft.trim())) return;
    let payload: ChatRequest;
    try {
      payload = retry ? questions[questions.length - 1].payload : chatRequest(article, quote, draft.trim(), questions.filter(q => q.phase === 'done').map(q => ({ question: q.text, quote: q.quote, answer: q.answer })));
    } catch (e) { setError(e instanceof Error ? e.message : '无法发送，请重试。'); return; }
    const index = retry ? questions.length - 1 : questions.length;
    const turn = { text: payload.question, quote: payload.quote, answer: '', phase: 'loading' as const, payload };
    setQuestions(items => retry ? [...items.slice(0, -1), turn] : [...items, turn]);
    if (!retry) setDraft('');
    setError(''); setBusy(true);
    const request = new AbortController(); controller.current = request;
    const update = (change: Partial<typeof questions[number]>) => { if (live.current && controller.current === request) setQuestions(items => items.map((item, i) => i === index ? { ...item, ...change } : item)); };
    let answer = '';
    try {
      await requestAssistantChat(payload, request.signal, delta => { if (!request.signal.aborted) { answer += delta; update({ answer }); } });
      update({ phase: request.signal.aborted ? 'stopped' : 'done' });
    } catch (e) {
      update(request.signal.aborted ? { phase: 'stopped' } : { phase: 'error', error: e instanceof Error ? e.message : '对话失败，请重试。' });
    } finally {
      if (controller.current === request) { controller.current = null; if (live.current) setBusy(false); }
    }
  }
  const prompts = quote.length ? ['解释这句话', '分析句子结构', '这里的词语该怎么理解？'] : ['梳理文章的主要观点', '带我读懂一个段落', '帮我整理阅读思路'];
  return <div className="reading-assistant">
    <button ref={trigger} className="assistant-launcher" aria-label={open ? '收起阅读助手' : '打开阅读助手'} aria-expanded={open} aria-controls="reading-assistant-panel" title="阅读助手" onClick={() => open ? close() : onOpen()}>
      {open ? <X size={22} /> : <Leaf size={25} strokeWidth={1.5} />}<span className="assistant-launcher-label">阅读助手</span>
    </button>
    {open && <section id="reading-assistant-panel" className="assistant-panel" role="region" aria-labelledby="assistant-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
      <header className="assistant-header"><div className="assistant-avatar"><Leaf size={22} strokeWidth={1.4} /></div><div><span className="assistant-eyebrow">A LITTLE HELP, IN THE MARGINS</span><h2 id="assistant-title">页边助手<span>AI 阅读对话</span></h2></div><button className="icon-button" aria-label="关闭阅读助手" onClick={close}><X size={18} /></button></header>
      <div className="assistant-context"><BookOpen size={14} /><div><span>正在阅读</span><p title={article.title}>{article.title}</p></div></div>
      <div ref={log} className="assistant-conversation" role="log" aria-label="阅读助手对话">
        <div className="assistant-intro"><span className="assistant-intro-leaf"><Leaf size={30} strokeWidth={1.2} /></span><h3>读到哪里，聊到哪里。</h3><p>一句难懂的表达，一个还没理清的观点。<br />把问题留在这里，我们一起读下去。</p></div>
        <p className="assistant-section-label">{quote.length ? '从这段原文开始' : '可以从这里开始'}</p>
        <div className="assistant-prompts">{prompts.map(text => <button key={text} onClick={() => { setDraft(text); input.current?.focus(); }}><MessageCircle size={14} /><span>{text}</span><ArrowUpRight size={14} /></button>)}</div>
        {questions.map((question, i) => <div className="assistant-turn" key={i}>{question.quote && <blockquote>{question.quote}</blockquote>}<p className="assistant-question">{question.text}</p><div className="assistant-answer" aria-busy={question.phase === 'loading'}><span className="assistant-answer-label"><Leaf size={14} />页边助手</span>{question.answer && <p>{question.answer}</p>}{question.phase === 'loading' && <p role="status">{question.answer ? '正在回答…' : '正在阅读并思考你的问题…'}</p>}{question.phase === 'stopped' && <p className="muted">已停止生成{question.answer ? '，以上为未完成的回答。' : '。'}</p>}{question.error && <p className="annotation-error" role="alert">{question.error}</p>}{i === questions.length - 1 && !busy && ['error', 'stopped'].includes(question.phase) && <button type="button" className="text-button" onClick={() => void send(true)}>重新回答</button>}</div></div>)}
      </div>
      <form className="assistant-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
        {quote.length > 0 && <div className="assistant-quote"><div><span>已引用原文 · {quote.length} 段</span><blockquote>{quote.map(a => a.quote).join('\n\n')}</blockquote></div><button type="button" className="icon-button" aria-label="移除引用原文" onClick={onClearQuote}><X size={14} /></button></div>}
        {error && <p className="annotation-error" role="alert">{error}</p>}
        <div className="assistant-input"><textarea ref={input} aria-label="向阅读助手提问" placeholder={quote.length ? '关于这段文字，你想了解什么？' : '有什么想一起读懂的？'} rows={2} maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} />{busy ? <button type="button" aria-label="停止生成" onClick={() => controller.current?.abort()}><Square size={14} /></button> : <button type="submit" aria-label="发送问题" disabled={!draft.trim()}><ArrowUp size={18} /></button>}</div>
        <p className="assistant-disclaimer">{quote.length ? '基于引用及所在段落' : '基于当前文章'} · 最近 6 轮完整对话（有长度上限）</p>
        <p className="assistant-disclaimer">AI 回答请核对 · 关闭后暂留，离开文章清除</p>
      </form>
    </section>}
  </div>;
}
