import type { Annotation, Article, KnowledgeEntry, Occurrence } from './model';
import { textOf } from './importer';
import { resolveKnowledgeSource } from './vocabulary';

export const basketColors = [
  { id: 'sage', name: '鼠尾草' }, { id: 'blue', name: '雾蓝' },
  { id: 'rose', name: '藕粉' }, { id: 'oat', name: '燕麦' },
  { id: 'lilac', name: '灰紫' }, { id: 'clay', name: '陶土' },
] as const;
export type BasketColor = typeof basketColors[number]['id'];
export interface ThemeBasket { id: string; name: string; entryIds: string[]; color?: BasketColor }
export const basketsKey = 'knowledge-theme-baskets';
export interface CollectionData { entries: KnowledgeEntry[]; sources: Occurrence[]; notes: Annotation[]; articles: Article[] }

export function entryContexts(entry: KnowledgeEntry, data: CollectionData) {
  return data.sources.filter(s => s.entryId === entry.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(source => {
    const record = resolveKnowledgeSource(source, data.articles, data.notes);
    const article = data.articles.find(a => a.id === source.articleId);
    const examples = record?.anchors.map(anchor => textOf(article?.paragraphs.find(p => p.id === anchor.paragraphId)?.html || anchor.quote)) || [];
    return { source, record, meaning: source.meaning || entry.meaning, examples: [...new Set(examples)] };
  });
}

export function searchCollection(entries: KnowledgeEntry[], query: string, data: CollectionData) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries.map(entry => ({ entry, match: '' }));
  return entries.flatMap(entry => {
    const contexts = entryContexts(entry, data);
    const fields = [entry.expression, [entry.meaning, ...contexts.map(c => c.meaning)].join(' '), contexts.flatMap(c => c.examples).join(' '), contexts.map(c => c.record?.note || '').join(' ')];
    if (!words.every(word => fields.some(field => field.toLowerCase().includes(word)))) return [];
    const rank = entry.expression.toLowerCase() === query.trim().toLowerCase() ? 0 : fields.findIndex(field => words.some(word => field.toLowerCase().includes(word))) + 1;
    return [{ entry, rank, match: ['英文表达', '核心释义', '原文语境', '批注讲解'][Math.max(0, rank - 1)] }];
  }).sort((a, b) => a.rank - b.rank);
}

const escapeMarkdown = (text: string) => text.replace(/([\\`*_{}\[\]<>#|])/g, '\\$1');
export function collectionMarkdown(entries: KnowledgeEntry[], data: CollectionData) {
  let missing = 0;
  const text = entries.map(entry => {
    const contexts = entryContexts(entry, data);
    const groups = contexts.length ? contexts : [{ meaning: entry.meaning, examples: [] as string[] }];
    return `### ${escapeMarkdown(entry.expression.replace(/[\r\n]+/g, ' '))}\n\n` + groups.map(group => {
      if (!group.meaning || !group.examples.length) missing++;
      return `**核心释义**：${escapeMarkdown(group.meaning || '（暂无核心释义）')}\n\n**原文例句**：\n` + (group.examples.length ? group.examples : ['（暂无真实原文例句）']).map(example => example.split(/\r?\n/).map(line => `> ${escapeMarkdown(line)}`).join('\n')).join('\n>\n');
    }).join('\n\n');
  }).join('\n\n');
  return { text, missing };
}

export function randomEntries(entries: KnowledgeEntry[], count = 4) {
  const shuffled = [...entries];
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  return shuffled.slice(0, count).map(e => e.id);
}

export function validateBaskets(value: unknown): ThemeBasket[] {
  if (!Array.isArray(value)) throw new Error('主题篮子格式无效。');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item.id !== 'string' || ids.has(item.id) || typeof item.name !== 'string' || !item.name.trim() || !Array.isArray(item.entryIds) || !item.entryIds.every((id: unknown) => typeof id === 'string')) throw new Error('主题篮子格式无效。');
    ids.add(item.id);
    return { id: item.id, name: item.name, entryIds: [...new Set<string>(item.entryIds)],
      ...(basketColors.some(color => color.id === item.color) ? { color: item.color as BasketColor } : {}) };
  });
}
