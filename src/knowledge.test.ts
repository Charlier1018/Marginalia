import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, deleteArticleData, exportData, loadArticles, restoreArticles, saveAnnotations } from './db';
import { makeAnchor, newAnnotation } from './annotations';
import { sampleArticle } from './sample';
import { collectAnnotation, uncollectAnnotation, updatePersonalNote } from './knowledge';
import { readBackup } from './backup';

beforeEach(async () => { await db.open(); await loadArticles(); });
afterEach(async () => { await db.delete(); });
async function seed() {
  const first = newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)], '我的理解');
  const second = newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[1], 0, 5)], '另一处理解');
  await saveAnnotations(sampleArticle.id, [first, second]); return { first, second };
}
describe('knowledge lifecycle', () => {
  it('requires a meaning and commits edited notes, knowledge and source together', async () => {
    const { first } = await seed();
    await expect(collectAnnotation({ ...first, note: '不能保存的草稿' }, 'ditch', '')).rejects.toThrow('核心释义');
    expect(await db.knowledge.count()).toBe(0); expect((await db.annotations.get(first.id))?.note).toBe('我的理解');
    await collectAnnotation({ ...first, note: '收藏时的新理解' }, ' ditch ', '不再使用');
    expect((await db.knowledge.toArray())[0]).toMatchObject({ expression: 'ditch', meaning: '不再使用', familiarity: 'unfamiliar' });
    expect((await db.annotations.get(first.id))?.note).toBe('收藏时的新理解');
    db.close(); await db.open(); expect(await db.occurrences.count()).toBe(1);
    await expect(collectAnnotation((await db.annotations.get(first.id))!, 'ditch', '重复')).rejects.toThrow('已经收藏');
    expect(await db.occurrences.count()).toBe(1);
  });
  it('merges only on explicit confirmation and preserves meaning and all sources', async () => {
    const { first, second } = await seed(); await collectAnnotation(first, 'Ditch', '原释义');
    const entry = (await db.knowledge.toArray())[0];
    await expect(collectAnnotation(second, ' ditch ', '新释义')).rejects.toThrow('请选择');
    await collectAnnotation(second, ' ditch ', '不覆盖', 'merge', entry.id);
    expect(await db.knowledge.count()).toBe(1); expect(await db.occurrences.count()).toBe(2);
    expect((await db.knowledge.get(entry.id))?.meaning).toBe('原释义');
    await updatePersonalNote((await db.annotations.get(first.id))!, '随时修订');
    expect((await db.annotations.get(first.id))?.note).toBe('随时修订'); expect((await db.knowledge.get(entry.id))?.meaning).toBe('原释义');
    await uncollectAnnotation(first.id); expect(await db.knowledge.count()).toBe(1); expect(await db.occurrences.count()).toBe(1);
    await uncollectAnnotation(second.id); expect(await db.knowledge.count()).toBe(0); expect(await db.annotations.count()).toBe(2);
  });
  it('supports separate entries for matching expressions and rejects stale edits', async () => {
    const { first, second } = await seed(); await collectAnnotation(first, 'ditch', '第一种理解');
    await collectAnnotation(second, 'ditch', '另一种理解', 'separate'); expect(await db.knowledge.count()).toBe(2);
    await updatePersonalNote((await db.annotations.get(first.id))!, '更新');
    await expect(updatePersonalNote({ ...first, updatedAt: '2000-01-01T00:00:00Z' }, '过期修改')).rejects.toThrow('其他页面');
    expect((await db.annotations.get(first.id))?.note).toBe('更新');
  });
  it('cleans deleted annotation sources but retains other articles and sources', async () => {
    const { first } = await seed(); await collectAnnotation(first, 'ditch', '原释义');
    const other = { ...sampleArticle, id: 'other' }; await db.articles.add(other);
    const note = newAnnotation(other.id, 'note', [makeAnchor(other.paragraphs[0], 0, 5)], '另篇来源'); await saveAnnotations(other.id, [note]);
    const entry = (await db.knowledge.toArray())[0]; await collectAnnotation(note, 'ditch', '', 'merge', entry.id);
    await deleteArticleData(sampleArticle.id); expect(await db.knowledge.count()).toBe(1); expect(await db.occurrences.count()).toBe(1);
    await saveAnnotations(other.id, []); expect(await db.knowledge.count()).toBe(0); expect(await db.occurrences.count()).toBe(0);
  });
  it('exports and restores full knowledge, and rejects broken links without replacing data', async () => {
    const { first } = await seed(); await collectAnnotation(first, 'ditch', '原释义');
    const backup = readBackup(JSON.parse(JSON.stringify(await exportData())));
    expect(backup.knowledge).toHaveLength(1);
    await restoreArticles([], []); await restoreArticles(backup.articles, backup.annotations, backup.knowledge, backup.occurrences);
    expect(await db.knowledge.toArray()).toEqual(backup.knowledge); expect(await db.occurrences.toArray()).toEqual(backup.occurrences);
    const damaged = [{ ...backup.occurrences[0], annotationId: 'missing' }];
    await expect(restoreArticles(backup.articles, backup.annotations, backup.knowledge, damaged)).rejects.toThrow('来源');
    expect(await db.knowledge.count()).toBe(1);
    expect(() => readBackup({ version: 3, articles: backup.articles, annotations: backup.annotations, knowledge: backup.knowledge, occurrences: [...backup.occurrences, ...backup.occurrences] })).toThrow();
    const legacy = readBackup({ version: 2, articles: backup.articles, annotations: backup.annotations });
    await restoreArticles(legacy.articles, legacy.annotations, legacy.knowledge, legacy.occurrences); expect(await db.knowledge.count()).toBe(0); expect(await db.annotations.count()).toBe(2);
  });
  it('upgrades the existing v2 database with articles and annotations intact', async () => {
    const { first } = await seed(); await db.delete();
    const legacy = new Dexie('marginalia');
    legacy.version(1).stores({ articles: 'id, createdAt', meta: 'key' }); legacy.version(2).stores({ annotations: 'id, articleId, createdAt' });
    await legacy.table('articles').put(sampleArticle); await legacy.table('annotations').put(first); legacy.close();
    await db.open(); expect(await db.annotations.get(first.id)).toEqual(first); expect(await db.articles.get(sampleArticle.id)).toEqual(sampleArticle); expect(await db.knowledge.count()).toBe(0);
  });
});
