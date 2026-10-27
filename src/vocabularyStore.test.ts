import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { db, exportData, loadArticles, restoreArticles } from './db';
import { articleVocabulary } from './vocabulary';
import { saveVocabularyEdit } from './vocabularyStore';
import { sampleArticle } from './sample';
import { readBackup } from './backup';

beforeEach(async () => { await db.open(); await loadArticles(); });
afterEach(async () => { await db.delete(); });

it('persists arbitrary edited explanations across reopen, backup and restore while keeping original text', async () => {
  const vocabulary = articleVocabulary(sampleArticle), record = vocabulary.annotations[0];
  const entry = vocabulary.entries.get(record.anchors[0].paragraphId)![0];
  const updated = await saveVocabularyEdit({ ...record, note: '自己的解释，不再包含音标或词条标题。' }, entry.originalExplanation, record.note);
  expect(updated.paragraphs[0].notes).toBe(sampleArticle.paragraphs[0].notes);
  expect(await db.annotations.count()).toBe(0);
  db.close(); await db.open();
  const loaded = (await db.articles.get(sampleArticle.id))!;
  expect(articleVocabulary(loaded).annotations[0].note).toBe('自己的解释，不再包含音标或词条标题。');
  expect(articleVocabulary(loaded).annotations).toHaveLength(21);
  const backup = readBackup(JSON.parse(JSON.stringify(await exportData())));
  await restoreArticles(backup.articles, backup.annotations, backup.knowledge, backup.occurrences);
  expect(articleVocabulary((await db.articles.get(sampleArticle.id))!).annotations[0].note).toBe('自己的解释，不再包含音标或词条标题。');
});

it('rejects blank, stale and mismatched edits without overwriting saved explanations', async () => {
  const vocabulary = articleVocabulary(sampleArticle), record = vocabulary.annotations[0];
  const original = vocabulary.entries.get(record.anchors[0].paragraphId)![0].originalExplanation;
  await expect(saveVocabularyEdit({ ...record, note: ' ' }, original, record.note)).rejects.toThrow('填写');
  await expect(saveVocabularyEdit({ ...record, note: '不能写入' }, '已变化的原始讲解', record.note)).rejects.toThrow('原始讲解已变化');
  await saveVocabularyEdit({ ...record, note: '保存的新解释' }, original, record.note);
  await expect(saveVocabularyEdit({ ...record, note: '过期草稿' }, original, record.note)).rejects.toThrow('其他页面');
  expect(articleVocabulary((await db.articles.get(sampleArticle.id))!).annotations[0].note).toBe('保存的新解释');
});

it('rejects damaged edited-explanation backup fields', () => {
  const broken = { ...sampleArticle, paragraphs: [{ ...sampleArticle.paragraphs[0], vocabularyEdits: [{ original: 'source', text: '' }] }] };
  expect(() => readBackup({ version: 1, articles: [broken] })).toThrow('词条编辑');
});

it('saves an unmatched term without inventing a body location, including in backups', async () => {
  const article = { ...sampleArticle, paragraphs: [{ id: 'unmatched', html: '<p>Known text.</p>', notes: 'unknown\nunknown /ʌn/ 表示“未知”。', translation: '' }] };
  await db.articles.put(article);
  const entry = articleVocabulary(article).entries.get('unmatched')![0];
  expect(entry.anchors).toHaveLength(0);
  await saveVocabularyEdit({ id: entry.id, articleId: article.id, kind: 'note', anchors: [], note: '修改后的解释', createdAt: article.createdAt, updatedAt: article.createdAt }, entry.originalExplanation, entry.explanation, 'unmatched');
  expect(articleVocabulary((await db.articles.get(article.id))!).entries.get('unmatched')![0].explanation).toBe('修改后的解释');
  expect(await db.annotations.count()).toBe(0);
  const backup = readBackup(JSON.parse(JSON.stringify(await exportData())));
  expect(articleVocabulary(backup.articles[0]).entries.get('unmatched')![0].explanation).toBe('修改后的解释');
});
