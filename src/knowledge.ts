import { db } from './db';
import { validateAnnotations } from './backup';
import type { Annotation, KnowledgeEntry, Occurrence } from './model';
import { articleVocabulary } from './vocabulary';
import { saveVocabularyEdit } from './vocabularyStore';
import { basketsKey, validateBaskets } from './collection';

export const normalizeExpression = (value: string) => value.trim();

export async function collectAnnotation(annotation: Annotation, expression: string, meaning: string, mode?: 'merge' | 'separate', entryId?: string, reference?: { original: string; previousText: string }) {
  return db.transaction('rw', [db.articles, db.annotations, db.knowledge, db.occurrences, db.meta], async () => {
    const article = await db.articles.get(annotation.articleId);
    const vocabulary = reference && article ? articleVocabulary(article) : undefined;
    const term = vocabulary?.entries.get(annotation.anchors[0]?.paragraphId)?.find(e => e.originalExplanation === reference?.original);
    const current = reference ? vocabulary?.annotations.find(r => r.id === term?.id) : await db.annotations.get(annotation.id);
    if (!current || current.kind !== 'note' || !article) throw new Error('来源批注已不存在，请重新打开整理页。');
    if (reference && current.note !== reference.previousText) throw new Error('词条已在其他页面更新，请重新打开后再收藏。');
    if (current.updatedAt !== annotation.updatedAt) throw new Error('批注已在其他页面更新，请重新打开后再收藏。');
    const checked = validateAnnotations([{ ...current, id: reference ? crypto.randomUUID() : current.id, term: expression.trim(), note: annotation.note.trim(), updatedAt: new Date().toISOString() }], [article])[0];
    if (!expression.trim()) throw new Error('请填写英文表达。');
    const sources = await db.occurrences.where('articleId').equals(article.id).toArray();
    if (sources.some(s => reference ? s.reference?.original === reference.original && s.reference.annotation.anchors[0].paragraphId === current.anchors[0].paragraphId : !s.reference && s.annotationId === current.id)) throw new Error('这条批注已经收藏，请刷新页面。');
    const candidates = (await db.knowledge.toArray()).filter(e => normalizeExpression(e.expression) === normalizeExpression(expression));
    const existing = candidates.find(e => e.id === entryId) || candidates[0];
    mode = existing ? 'merge' : mode;
    if (mode === 'merge' && !existing) throw new Error('已有表达发生变化，请重新选择。');
    if (mode !== 'merge' && !meaning.trim()) throw new Error('请填写核心释义。');
    const now = new Date().toISOString();
    const entry: KnowledgeEntry = mode === 'merge' && existing ? { ...existing, updatedAt: now } : {
      id: crypto.randomUUID(), expression: expression.trim(), meaning: meaning.trim(), familiarity: 'unfamiliar', createdAt: now, updatedAt: now,
    };
    const occurrence: Occurrence = { id: crypto.randomUUID(), entryId: entry.id, annotationId: checked.id, articleId: current.articleId, createdAt: now, meaning: meaning.trim() || entry.meaning };
    if (reference) {
      await saveVocabularyEdit(checked, reference.original, current.note);
      occurrence.reference = { original: reference.original, annotation: checked };
    } else await db.annotations.put(checked);
    await db.knowledge.put(entry);
    await db.occurrences.add(occurrence);
  });
}

export async function removeSources(annotationIds: string[]) {
  const affected = new Set<string>();
  for (const id of annotationIds) {
    const sources = await db.occurrences.where('annotationId').equals(id).toArray();
    sources.forEach(s => affected.add(s.entryId));
    await db.occurrences.bulkDelete(sources.map(s => s.id));
  }
  for (const id of affected) {
    if (!await db.occurrences.where('entryId').equals(id).count()) await db.knowledge.delete(id);
    else await db.knowledge.update(id, { updatedAt: new Date().toISOString() });
  }
}

export async function uncollectAnnotation(id: string) {
  await db.transaction('rw', db.knowledge, db.occurrences, () => removeSources([id]));
}

export async function updatePersonalNote(record: Annotation, text: string) {
  await db.transaction('rw', [db.articles, db.annotations, db.knowledge, db.occurrences, db.meta], async () => {
    const current = await db.annotations.get(record.id);
    const article = current && await db.articles.get(current.articleId);
    if (!current || !article || current.kind !== 'note') throw new Error('来源批注已不存在。');
    if (current.updatedAt !== record.updatedAt) throw new Error('批注已在其他页面更新，请重新打开后再编辑。');
    const checked = validateAnnotations([{ ...current, ...(record.term !== undefined ? { term: record.term.trim() } : {}), note: text.trim(), updatedAt: new Date().toISOString() }], [article]);
    await db.annotations.put(checked[0]);
    if (checked[0].term) {
      const sources = await db.occurrences.where('annotationId').equals(current.id).toArray();
      for (const source of sources) await syncCollectedTerm(source, checked[0].term);
    }
  });
}

// Called inside the same transaction as the annotation edit, including meta for basket references.
export async function syncCollectedTerm(source: Occurrence, expression: string) {
  const previous = await db.knowledge.get(source.entryId);
  if (!previous || previous.expression === expression) return;
  const now = new Date().toISOString();
  let target = (await db.knowledge.toArray()).find(entry => entry.expression === expression);
  if (!target && await db.occurrences.where('entryId').equals(previous.id).count() === 1) {
    await db.knowledge.update(previous.id, { expression, updatedAt: now });
    return;
  }
  if (!target) {
    target = { ...previous, id: crypto.randomUUID(), expression, meaning: source.meaning || previous.meaning, createdAt: now, updatedAt: now };
    await db.knowledge.add(target);
  } else await db.knowledge.update(target.id, { updatedAt: now });
  await db.occurrences.update(source.id, { entryId: target.id });
  const retainsPrevious = !!await db.occurrences.where('entryId').equals(previous.id).count();
  if (!retainsPrevious) await db.knowledge.delete(previous.id);
  const saved = await db.meta.get(basketsKey);
  if (saved) {
    const targetId = target.id;
    const baskets = validateBaskets(JSON.parse(saved.value)).map(basket => ({ ...basket,
      entryIds: [...new Set(basket.entryIds.flatMap(id => id === previous.id ? retainsPrevious ? [id, targetId] : [targetId] : [id]))],
    }));
    await db.meta.put({ key: basketsKey, value: JSON.stringify(baskets) });
  }
}
