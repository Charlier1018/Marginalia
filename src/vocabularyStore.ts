import { db } from './db';
import { articleVocabulary } from './vocabulary';
import type { Annotation } from './model';

// Keep user edits separate from the imported text, so arbitrary prose never needs to be parsed again.
export async function saveVocabularyEdit(record: Annotation, originalExplanation: string, previousText: string, paragraphId = record.anchors[0]?.paragraphId) {
  if (!record.note.trim()) throw new Error('请填写词汇讲解。');
  return db.transaction('rw', db.articles, db.occurrences, async () => {
    const article = await db.articles.get(record.articleId);
    if (!article) throw new Error('文章已不存在，讲解未保存。');
    const paragraph = article.paragraphs.find(p => p.id === paragraphId);
    const entry = paragraph && articleVocabulary(article).entries.get(paragraph.id)?.find(e => e.originalExplanation === originalExplanation);
    if (!paragraph || !entry || entry.originalExplanation !== originalExplanation) throw new Error('原始讲解已变化，请重新打开词条后编辑。');
    if (entry.explanation !== previousText) throw new Error('词条已在其他页面更新，请重新打开后编辑。');
    const updated = { ...article, paragraphs: article.paragraphs.map(p => p.id !== paragraph.id ? p : {
      ...p, vocabularyEdits: [...(p.vocabularyEdits || []).filter(edit => edit.original !== originalExplanation), { original: originalExplanation, text: record.note.trim() }],
    }) };
    await db.articles.put(updated);
    await db.occurrences.where('articleId').equals(article.id).filter(source => source.reference?.original === originalExplanation && source.reference.annotation.anchors[0].paragraphId === paragraph.id).modify(source => {
      source.reference!.annotation.note = record.note.trim();
      source.reference!.annotation.updatedAt = new Date().toISOString();
    });
    return updated;
  });
}
