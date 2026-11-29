import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { db, exportData, loadArticles, restoreArticles, saveAnnotations } from './db';
import { makeAnchor, newAnnotation } from './annotations';
import { collectAnnotation } from './knowledge';
import { sampleArticle } from './sample';
import { basketsKey, collectionMarkdown, randomEntries, searchCollection } from './collection';
import { readBackup } from './backup';

beforeEach(async () => { await db.open(); await loadArticles(); });
afterEach(async () => { await db.delete(); });
it('searches non-primary meanings and notes, and exports paired source contexts without article titles', async () => {
  const records = [newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)], '第一处用法'), newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[1], 0, 5)], '另一种用法')];
  await saveAnnotations(sampleArticle.id, records);
  await collectAnnotation(records[0], 'keep *going*', '继续');
  await collectAnnotation(records[1], 'keep *going*', '坚持');
  const data = { entries: await db.knowledge.toArray(), sources: await db.occurrences.toArray(), notes: await db.annotations.toArray(), articles: [sampleArticle] };
  expect(searchCollection(data.entries, '坚持 另一种', data)).toHaveLength(1);
  expect(searchCollection(data.entries, '坚持 不存在', data)).toHaveLength(0);
  const { text } = collectionMarkdown(data.entries, data);
  expect(text.match(/^### /gm)).toHaveLength(1);
  expect(text).toContain('继续'); expect(text).toContain('坚持');
  expect(text).toContain('keep \\*going\\*');
  expect(text).not.toContain(sampleArticle.title);
  expect(randomEntries([...data.entries, { ...data.entries[0], id: 'second' }])).toHaveLength(2);
});
it('backs up multiple baskets referencing the same entry and restores them on reopen', async () => {
  const record = newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)], '用法');
  await saveAnnotations(sampleArticle.id, [record]); await collectAnnotation(record, 'keep', '保留');
  const id = (await db.knowledge.toArray())[0].id;
  const baskets = [{ id: 'one', name: '写作', entryIds: [id], color: 'rose' }, { id: 'two', name: '阅读', entryIds: [id] }];
  await db.meta.put({ key: basketsKey, value: JSON.stringify(baskets) });
  const backup = readBackup(await exportData());
  await restoreArticles([], []);
  await restoreArticles(backup.articles, backup.annotations, backup.knowledge, backup.occurrences, backup.baskets);
  db.close(); await db.open();
  expect(JSON.parse((await db.meta.get(basketsKey))!.value)).toEqual(baskets);
  expect(backup.occurrences[0].meaning).toBe('保留');
});
