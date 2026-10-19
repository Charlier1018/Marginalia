import type { Annotation, Article, MarkKind, TextAnchor } from './model';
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
    const anchors = r.anchors.map((anchor: TextAnchor) => {
      if (!anchor || typeof anchor.paragraphId !== 'string' || typeof anchor.quote !== 'string' ||
        typeof anchor.prefix !== 'string' || typeof anchor.suffix !== 'string' ||
        !validAnchor(article.paragraphs.find(p => p.id === anchor.paragraphId), anchor)) throw new Error('批注的原文位置无效，已取消恢复。');
      return { paragraphId: anchor.paragraphId, start: anchor.start, end: anchor.end, quote: anchor.quote, prefix: anchor.prefix, suffix: anchor.suffix };
    });
    return { id: r.id, articleId: r.articleId, kind: r.kind, anchors, note: r.note, createdAt: r.createdAt, updatedAt: r.updatedAt };
  });
}

export function readBackup(value: unknown): { articles: Article[]; annotations: Annotation[] } {
  if (!value || typeof value !== 'object') throw new Error('备份格式不正确。');
  const b = value as { version?: number; annotations?: unknown };
  if (b.version !== 1 && b.version !== 2) throw new Error('不支持的备份版本。');
  const articles = validateBackup({ ...b, version: 1 });
  return { articles, annotations: b.version === 1 ? [] : validateAnnotations(b.annotations, articles) };
}
