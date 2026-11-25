import { aiFetch } from './auth';
import type { Article, TextAnchor } from './model';
import { validAnchor } from './annotations';
import { textOf } from './importer';

export async function requestSelectionTranslation(article: Article, anchors: TextAnchor[], signal: AbortSignal): Promise<string> {
  if (!anchors.length || anchors.some(a => !validAnchor(article.paragraphs.find(p => p.id === a.paragraphId), a))) throw new Error('选区已变化，请重新选择原文。');
  const text = anchors.map(a => a.quote).join('\n\n');
  const context = article.paragraphs.filter(p => anchors.some(a => a.paragraphId === p.id)).map(p => textOf(p.html)).join('\n\n');
  if (text.length > 6000 || context.length > 24000) throw new Error('选区或所在段落过长，请缩小选区后重试。');
  const response = await aiFetch('/api/translate-selection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ title: article.title.slice(0, 1000), text, context }) });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('翻译服务尚未启动，请重启本地服务。');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '翻译失败，请重试。');
  if (typeof data.translation !== 'string' || !data.translation.trim()) throw new Error('翻译结果格式异常，请重试。');
  return data.translation.trim();
}
