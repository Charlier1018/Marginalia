import { validateBaskets, type ThemeBasket } from './collection';
import type { Annotation, Article, KnowledgeEntry, Occurrence, MarkKind, TextAnchor } from './model';
import { validateBackup } from './importer';
import { validAnchor } from './annotations';

export function validateAnnotations(value: unknown, articles: Article[]): Annotation[] {
  if (!Array.isArray(value)) throw new Error('备份缺少批注与标记数据。');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object') throw new Error('标记格式不正确。');
    const r = item as Annotation;
    const article = articles.find(a => a.id === r.articleId);
    if (typeof r.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(r.id) || ids.has(r.id) || !article ||
      !(['bold', 'underline', 'highlight', 'note'] as MarkKind[]).includes(r.kind) || typeof r.note !== 'string' ||
      (r.kind === 'note' ? !r.note.trim() : !!r.note) ||
      typeof r.createdAt !== 'string' || !Number.isFinite(Date.parse(r.createdAt)) ||
      typeof r.updatedAt !== 'string' || !Number.isFinite(Date.parse(r.updatedAt)) || !Array.isArray(r.anchors) || !r.anchors.length) throw new Error('批注字段无效、ID 重复或缺少来源文章。');
    ids.add(r.id);
    if (r.term !== undefined && (r.kind !== 'note' || typeof r.term !== 'string' || !r.term.trim())) throw new Error('批注词条名称无效。');
    const anchors = r.anchors.map((anchor: TextAnchor) => {
      if (!anchor || typeof anchor.paragraphId !== 'string' || typeof anchor.quote !== 'string' ||
        typeof anchor.prefix !== 'string' || typeof anchor.suffix !== 'string' ||
        !validAnchor(article.paragraphs.find(p => p.id === anchor.paragraphId), anchor)) throw new Error('批注的原文位置无效，已取消恢复。');
      return { paragraphId: anchor.paragraphId, start: anchor.start, end: anchor.end, quote: anchor.quote, prefix: anchor.prefix, suffix: anchor.suffix };
    });
    return { id: r.id, articleId: r.articleId, kind: r.kind, anchors, note: r.note, ...(r.term !== undefined ? { term: r.term } : {}), createdAt: r.createdAt, updatedAt: r.updatedAt };
  });
}

export function validateKnowledge(value: unknown, sources: unknown, annotations: Annotation[], articles: Article[] = []): { knowledge: KnowledgeEntry[]; occurrences: Occurrence[] } {
  if (!Array.isArray(value) || !Array.isArray(sources)) throw new Error('备份缺少知识库或来源记录。');
  const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
  const date = (s: unknown) => typeof s === 'string' && Number.isFinite(Date.parse(s));
  const ids = new Set<string>();
  const knowledge = value.map((e: KnowledgeEntry) => {
    if (!e || !validId(e.id) || ids.has(e.id) || typeof e.expression !== 'string' || !e.expression.trim() || typeof e.meaning !== 'string' || !e.meaning.trim() || !['unfamiliar', 'familiar', 'mastered'].includes(e.familiarity) || !date(e.createdAt) || !date(e.updatedAt)) throw new Error('知识条目字段无效或 ID 重复。');
    ids.add(e.id);
    return { id: e.id, expression: e.expression, meaning: e.meaning, familiarity: e.familiarity, createdAt: e.createdAt, updatedAt: e.updatedAt };
  });
  const sourceIds = new Set<string>(), noteIds = new Set<string>(), linked = new Set<string>();
  const occurrences = sources.map((s: Occurrence) => {
    let reference: Occurrence['reference'];
    if (s?.reference !== undefined) {
      if (!s.reference || typeof s.reference.original !== 'string' || !s.reference.original.trim()) throw new Error('原文讲解来源格式无效。');
      const annotation = validateAnnotations([s.reference.annotation], articles)[0];
      if (annotation.id !== s.annotationId || annotation.kind !== 'note') throw new Error('原文讲解来源不匹配。');
      reference = { original: s.reference.original, annotation };
    }
    const note = reference?.annotation || (s && annotations.find(a => a.id === s.annotationId && a.kind === 'note'));
    if (!s || !validId(s.id) || sourceIds.has(s.id) || noteIds.has(s.annotationId) || !ids.has(s.entryId) || !note || note.articleId !== s.articleId || !date(s.createdAt)) throw new Error('知识来源重复或缺少对应批注。');
    sourceIds.add(s.id); noteIds.add(s.annotationId); linked.add(s.entryId);
    if (s.meaning !== undefined && typeof s.meaning !== 'string') throw new Error('来源释义格式无效。');
    return { id: s.id, entryId: s.entryId, annotationId: s.annotationId, articleId: s.articleId, createdAt: s.createdAt, ...(s.meaning !== undefined ? { meaning: s.meaning } : {}), ...(reference ? { reference } : {}) };
  });
  if (knowledge.some(e => !linked.has(e.id))) throw new Error('知识条目缺少来源。');
  return { knowledge, occurrences };
}

export function readBackup(value: unknown): { articles: Article[]; annotations: Annotation[]; knowledge: KnowledgeEntry[]; occurrences: Occurrence[]; baskets: ThemeBasket[] } {
  if (!value || typeof value !== 'object') throw new Error('备份格式不正确。');
  const b = value as { version?: number; annotations?: unknown; knowledge?: unknown; occurrences?: unknown; baskets?: unknown };
  if (b.version !== 1 && b.version !== 2 && b.version !== 3) throw new Error('不支持的备份版本。');
  const articles = validateBackup({ ...b, version: 1 });
  const annotations = b.version === 1 ? [] : validateAnnotations(b.annotations, articles);
  return { articles, annotations, baskets: validateBaskets(b.baskets ?? []), ...(b.version === 3 ? validateKnowledge(b.knowledge, b.occurrences, annotations, articles) : { knowledge: [], occurrences: [] }) };
}
