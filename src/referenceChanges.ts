import type { Article } from './model';

export function referenceLossMessage(previous: Article, next: Article): string | null {
  const byId = new Map(next.paragraphs.map(p => [p.id, p]));
  const translations = previous.paragraphs.filter(p => p.translation.trim() && !byId.get(p.id)?.translation.trim()).length;
  const notes = previous.paragraphs.filter(p => (p.notes.trim() || p.structuredVocabulary?.length) && !(byId.get(p.id)?.notes.trim() || byId.get(p.id)?.structuredVocabulary?.length)).length;
  const appendix = previous.unmatchedReference.trim() && !next.unmatchedReference.trim();
  const losses = [translations ? `这 ${translations} 段的译文` : '', notes ? `这 ${notes} 段的词汇讲解` : '', appendix ? '原有文末补充' : ''].filter(Boolean);
  return losses.length ? `${losses.join('、')}会被清空。确定保存吗？取消可返回预览调整，现有内容不会改变。` : null;
}
