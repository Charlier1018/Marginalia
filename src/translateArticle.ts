import { aiFetch } from './auth';
import type { Article } from './model';
import { textOf } from './importer';

export async function requestTranslations(article: Article, signal: AbortSignal): Promise<{ id: string; text: string }[]> {
  const response = await aiFetch('/api/translate-article', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ title: article.title, paragraphs: article.paragraphs.map(p => ({ id: p.id, english: textOf(p.html), translation: p.translation })) }),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('翻译服务尚未启动，请重启本地服务。');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '翻译失败，请重试。');
  if (!Array.isArray(data.translations) || data.translations.some((v: { id: string; text: string }) => !v || typeof v.id !== 'string' || typeof v.text !== 'string' || !v.text.trim())) throw new Error('翻译结果格式异常，请重试。');
  return data.translations;
}

export function applyTranslations(article: Article, values: { id: string; text: string }[]): Article {
  return { ...article, paragraphs: article.paragraphs.map(p => {
    const value = values.find(v => v.id === p.id);
    return !p.translation.trim() && value ? { ...p, translation: value.text, translationOrigin: 'ai' as const } : p;
  }) };
}
