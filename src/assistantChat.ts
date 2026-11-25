import { aiFetch } from './auth';
import type { Article, TextAnchor } from './model';
import { textOf } from './importer';
import { validAnchor } from './annotations';
import { streamLines } from './chatStream';

export interface ChatHistory { question: string; quote: string; answer: string }
export interface ChatRequest { title: string; paragraphs: { number: number; text: string }[]; quote: string; question: string; history: ChatHistory[] }
export function chatRequest(article: Article, anchors: TextAnchor[], question: string, history: ChatHistory[]): ChatRequest {
  if (anchors.some(a => !validAnchor(article.paragraphs.find(p => p.id === a.paragraphId), a))) throw new Error('引用原文已变化，请重新选择。');
  const paragraphs = article.paragraphs.map((p, i) => ({ number: i + 1, text: textOf(p.html), id: p.id }))
    .filter(p => !anchors.length || anchors.some(a => a.paragraphId === p.id)).map(({ number, text }) => ({ number, text }));
  if (paragraphs.reduce((n, p) => n + p.text.length, 0) > 60000) throw new Error('文章超过当前对话容量，请选中一个段落后提问。');
  const recent: ChatHistory[] = [];
  let size = 0;
  for (const item of history.slice(-6).reverse()) {
    size += item.question.length + item.quote.length + item.answer.length;
    if (size > 24000) break;
    recent.unshift(item);
  }
  return { title: article.title.slice(0, 1000), paragraphs, quote: anchors.map(a => a.quote).join('\n\n'), question, history: recent };
}

export async function requestAssistantChat(payload: ChatRequest, signal: AbortSignal, onDelta: (text: string) => void) {
  const response = await aiFetch('/api/assistant-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal });
  if (!response.ok) {
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    throw new Error(data?.error || '对话服务不可用，请重启本地服务后重试。');
  }
  if (!response.headers.get('content-type')?.includes('application/x-ndjson') || !response.body) throw new Error('对话服务尚未就绪，请重启本地服务。');
  for await (const line of streamLines(response.body)) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.error) throw new Error(event.error);
    if (typeof event.delta === 'string') onDelta(event.delta);
    if (event.done === true) return;
  }
  throw new Error('回答连接中断，已显示的内容保留，请重试。');
}
