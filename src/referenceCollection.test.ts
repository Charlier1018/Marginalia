import 'fake-indexeddb/auto';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { db, loadArticles, exportData, restoreArticles, saveAnnotations, deleteArticleData } from './db';
import { sampleArticle } from './sample';
import { articleVocabulary, resolveKnowledgeSource } from './vocabulary';
import { collectAnnotation, uncollectAnnotation } from './knowledge';
import { saveVocabularyEdit } from './vocabularyStore';
import { readBackup } from './backup';
import { makeAnchor, newAnnotation } from './annotations';

beforeEach(async () => { await db.open(); await loadArticles(); });
afterEach(async () => { await db.delete(); });
const first = () => {
  const vocabulary = articleVocabulary(sampleArticle);
  const record = vocabulary.annotations[0], original = vocabulary.entries.get(record.anchors[0].paragraphId)![0].originalExplanation;
  return { record, reference: { original, previousText: record.note } };
};

it('collects automatic notes atomically, and preserves them through reader mark saves, reopen and backup', async () => {
  const { record, reference } = first();
  await expect(collectAnnotation({ ...record, note: '未保存草稿' }, 'ditch', '', undefined, undefined, reference)).rejects.toThrow('核心释义');
  expect((await db.articles.get(sampleArticle.id))?.paragraphs[0].vocabularyEdits).toBeUndefined();
  await collectAnnotation(record, 'ditch', '放弃', undefined, undefined, reference);
  expect(await db.annotations.count()).toBe(0);
  await saveAnnotations(sampleArticle.id, []);
  expect(await db.occurrences.count()).toBe(1);
  await saveVocabularyEdit({ ...record, note: '修订词汇讲解' }, reference.original, record.note);
  expect((await db.knowledge.toArray())[0].meaning).toBe('放弃');
  db.close(); await db.open();
  const source = (await db.occurrences.toArray())[0];
  expect(resolveKnowledgeSource(source, await db.articles.toArray(), [])?.note).toBe('修订词汇讲解');
  const backup = readBackup(JSON.parse(JSON.stringify(await exportData())));
  await restoreArticles([], []);
  await restoreArticles(backup.articles, backup.annotations, backup.knowledge, backup.occurrences);
  expect(resolveKnowledgeSource((await db.occurrences.toArray())[0], await db.articles.toArray(), [])?.note).toBe('修订词汇讲解');
  const broken = JSON.parse(JSON.stringify(await exportData())); broken.occurrences[0].reference.annotation.articleId = 'missing';
  expect(() => readBackup(broken)).toThrow();
  await uncollectAnnotation(source.annotationId);
  expect(await db.knowledge.count()).toBe(0);
  expect(articleVocabulary((await db.articles.get(sampleArticle.id))!).annotations).toHaveLength(21);
});

it('merges automatic and personal sources without losing meaning or deleting unrelated sources', async () => {
  const { record, reference } = first();
  await collectAnnotation(record, 'ditch', '原释义', undefined, undefined, reference);
  const entry = (await db.knowledge.toArray())[0];
  const other = { ...sampleArticle, id: 'other' }; await db.articles.put(other);
  const own = newAnnotation(other.id, 'note', [makeAnchor(other.paragraphs[0], 0, 5)], '个人理解'); await saveAnnotations(other.id, [own]);
  await collectAnnotation(own, 'ditch', '', 'merge', entry.id);
  expect(await db.occurrences.count()).toBe(2);
  await deleteArticleData(sampleArticle.id); expect(await db.knowledge.count()).toBe(1); expect(await db.occurrences.count()).toBe(1);
  expect((await db.knowledge.get(entry.id))?.meaning).toBe('原释义');
  await deleteArticleData(other.id); expect(await db.knowledge.count()).toBe(0);
});

it('keeps links when reference entries reorder and preserves saved source text if references are removed', async () => {
  const { record, reference } = first(); await collectAnnotation(record, 'ditch', '放弃', undefined, undefined, reference);
  const article = (await db.articles.get(sampleArticle.id))!;
  const entries = articleVocabulary(article).entries.get(article.paragraphs[0].id)!;
  article.paragraphs[0].notes = [...entries].reverse().map(e => e.originalExplanation).join('\n\n'); await db.articles.put(article);
  const current = articleVocabulary(article).annotations.find(a => a.note === record.note)!;
  await expect(collectAnnotation(current, 'ditch', '重复', undefined, undefined, reference)).rejects.toThrow('已经收藏');
  expect(resolveKnowledgeSource((await db.occurrences.toArray())[0], [article], [])?.id).toBe(current.id);
  const another = articleVocabulary(article).annotations.find(a => a.note !== record.note)!;
  const raw = articleVocabulary(article).entries.get(article.paragraphs[0].id)!.find(e => e.id === another.id)!;
  await collectAnnotation(another, raw.term, '另一个词', undefined, undefined, { original: raw.originalExplanation, previousText: another.note });
  expect(await db.occurrences.count()).toBe(2);
  article.paragraphs[0].notes = ''; await db.articles.put(article);
  const source = (await db.occurrences.toArray()).find(s => s.reference?.original === reference.original)!;
  expect(resolveKnowledgeSource(source, [article], [])?.note).toBe(record.note);
  expect(() => readBackup(JSON.parse(JSON.stringify({ version: 3, articles: [article], annotations: [], knowledge: [], occurrences: [] })))).not.toThrow();
  expect(readBackup(JSON.parse(JSON.stringify(await exportData()))).occurrences).toHaveLength(2);
});
