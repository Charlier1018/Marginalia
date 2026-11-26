import { aiFetch } from './auth';
import { streamLines } from './chatStream';
import { escapeHTML, prepareArticle } from './importer';
import { materialLines, validateImportPlan, MAX_IMPORT_LENGTH } from './aiImportPlan';
import type { Article } from './model';
import { splitVocabulary } from './vocabulary';
import { articleFromSemanticPlan } from './semanticArticle';

export function articleFromAIPlan(rawText: string, value: unknown): Article {
  if (value && typeof value === 'object' && 'version' in value && value.version === 3) return articleFromSemanticPlan(rawText, value);
  const plan = validateImportPlan(value, rawText);
  const lines = materialLines(rawText);
  // Recover omitted vocabulary blocks only when they begin with a recognizable dictionary entry.
  const assigned = new Set([plan.title, plan.source, plan.url, ...plan.paragraphs.flatMap(p => [...p.english, ...p.translation, ...p.notes])]);
  plan.paragraphs.forEach((p, index) => {
    if (p.notes.length) return;
    const start = Math.max(...p.english, ...p.translation) + 1;
    const end = plan.paragraphs[index + 1]?.english[0] ?? lines.length;
    const candidates: number[] = [];
    for (let id = start; id < end; id++) {
      if (/词汇(?:盘点|助记)/.test(lines[id])) break;
      if (lines[id].trim() && !assigned.has(id)) candidates.push(id);
    }
    const parsed = splitVocabulary(candidates.map(id => lines[id]).join('\n'));
    if (parsed.entries.length && !parsed.remainder) p.notes = candidates;
  });
  const used = new Set<number>();
  const take = (ids: number[], label: RegExp) => ids.map(id => {
    used.add(id);
    return lines[id].replace(label, '');
  }).join('\n');
  const title = take(plan.title === null ? [] : [plan.title], /^\s*(?:(?:标题|Title)\s*[:：]\s*|#\s+)/i);
  const source = take(plan.source === null ? [] : [plan.source], /^\s*(?:来源|Source|From)\s*[:：]\s*/i);
  let url = '';
  if (plan.url !== null) {
    const candidate = lines[plan.url].replace(/^\s*(?:链接|URL)\s*[:：]\s*/i, '').trim();
    try { if (/^https?:$/.test(new URL(candidate).protocol)) { url = candidate; used.add(plan.url); } } catch { /* Keep invalid links in unmatched material. */ }
  }
  const paragraphs = plan.paragraphs.map(p => ({
    text: take(p.english, /^\s*(?:英文原文|原文)\s*[:：]\s*/),
    translation: take(p.translation, /^\s*(?:中文译文|译文|翻译)\s*[:：]\s*/),
    notes: take(p.notes, /^\s*(?:词汇讲解|词汇|讲解|批注|注释)\s*[:：]\s*/),
  }));
  const article = prepareArticle({ title: title || '未命名文章', source, url, body: paragraphs.map(p => `<p>${escapeHTML(p.text)}</p>`).join(''), reference: '' });
  article.paragraphs = article.paragraphs.map((p, i) => ({ ...p, translation: paragraphs[i].translation, notes: paragraphs[i].notes }));
  article.referenceText = rawText;
  article.unmatchedReference = lines.filter((text, i) => text.trim() && !used.has(i)).join('\n');
  article.importData = { method: 'deepseek', rawText, contentOrigin: 'provided' };
  return article;
}

export async function prepareAIArticle(rawText: string, signal: AbortSignal): Promise<Article> {
  if (!rawText.trim()) throw new Error('请先粘贴文章内容。');
  if (rawText.length > MAX_IMPORT_LENGTH) throw new Error('单次 AI 整理最多支持 60,000 个字符，请分篇导入。');
  try {
    const response = await aiFetch('/api/import-article', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify({ text: rawText }), signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    });
    if (response.headers.get('content-type')?.includes('application/x-ndjson') && response.ok && response.body) {
      for await (const line of streamLines(response.body)) {
        if (!line.trim()) continue;
        let event;
        try { event = JSON.parse(line); } catch { throw new Error('AI 整理连接返回的数据不完整。原始材料仍保留，请重试或使用基础整理。'); }
        if (typeof event.error === 'string') throw new Error(event.error);
        if (event.plan) return articleFromAIPlan(rawText, event.plan);
      }
      throw new Error('AI 整理连接中断，尚未收到完整结果。原始材料仍保留，请重试或使用基础整理。');
    }
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(`AI 服务返回异常（HTTP ${response.status}）。原始材料仍保留，请稍后重试或使用基础整理。`);
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'AI 整理失败，请重试。');
    return articleFromAIPlan(rawText, data?.plan);
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof Error && error.name === 'TimeoutError') throw new Error('AI 整理等待超时。原始材料仍保留，请缩短材料后重试，或使用基础整理。');
    if (error instanceof TypeError && /fetch|network|load|terminated/i.test(error.message)) throw new Error('与 AI 整理服务的连接失败或中断。原始材料仍保留，请检查网络后重试，或使用基础整理。');
    throw error;
  }
}
