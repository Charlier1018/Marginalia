import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, deleteArticleData, exportData, loadArticles, restoreArticles, saveAnnotations } from './db';
import { sampleArticle } from './sample';
import Dexie from 'dexie';
import { makeAnchor, newAnnotation } from './annotations';
import { readBackup } from './backup';

beforeEach(async () => { await db.open(); });
afterEach(async () => { await db.delete(); });

describe('local article storage', () => {
  it('seeds once, survives database reopening and does not resurrect deleted articles', async () => {
    expect(await loadArticles()).toHaveLength(1);
    db.close();
    await db.open();
    expect((await loadArticles())[0].paragraphs).toEqual(sampleArticle.paragraphs);
    await db.articles.delete(sampleArticle.id);
    expect(await loadArticles()).toHaveLength(0);
  });
  it('replaces records atomically and rolls back if restoring fails', async () => {
    await loadArticles();
    const other = { ...sampleArticle, id: 'other', title: 'Restored article' };
    await expect(restoreArticles([other, other])).rejects.toThrow();
    expect((await loadArticles())[0].id).toBe(sampleArticle.id);
    await restoreArticles([other]);
    expect((await loadArticles()).map(a => a.id)).toEqual(['other']);
  });
});

describe('annotation persistence and database compatibility', () => {
  it('upgrades v1 storage without replacing existing articles', async () => {
    await db.delete();
    const legacy = new Dexie('marginalia');
    legacy.version(1).stores({ articles: 'id, createdAt', meta: 'key' });
    await legacy.table('articles').add({ ...sampleArticle, title: 'My existing article' });
    await legacy.table('meta').put({ key: 'initialized', value: 'true' });
    legacy.close();
    await db.open();
    expect((await loadArticles())[0].title).toBe('My existing article');
    expect(await db.annotations.count()).toBe(0);
  });
  it('persists mark and note locations across close/reopen, export and restore', async () => {
    await loadArticles();
    const anchors = [makeAnchor(sampleArticle.paragraphs[0], 0, 5)];
    const records = [newAnnotation(sampleArticle.id, 'highlight', anchors), newAnnotation(sampleArticle.id, 'note', anchors, 'First thought')];
    await saveAnnotations(sampleArticle.id, records);
    db.close(); await db.open();
    expect(await db.annotations.count()).toBe(2);
    const backup = readBackup(JSON.parse(JSON.stringify(await exportData())));
    await restoreArticles([], []);
    await restoreArticles(backup.articles, backup.annotations);
    expect(await db.annotations.get(records[1].id)).toEqual(records[1]);
    const edited = { ...records[1], note: 'Updated thought' };
    await saveAnnotations(sampleArticle.id, [records[0], edited]);
    expect((await db.annotations.get(edited.id))?.note).toBe('Updated thought');
  });
  it('keeps existing data intact if annotation restore is invalid and clears marks on legacy restore', async () => {
    await loadArticles();
    const record = newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)], 'Keep');
    await saveAnnotations(sampleArticle.id, [record]);
    await expect(restoreArticles([sampleArticle], [{ ...record, articleId: 'missing' }])).rejects.toThrow();
    expect(await db.annotations.get(record.id)).toEqual(record);
    await restoreArticles([sampleArticle]);
    expect(await db.annotations.count()).toBe(0);
  });
  it('deletes only the target article and its associated annotations', async () => {
    await loadArticles();
    const other = { ...sampleArticle, id: 'other' }; await db.articles.add(other);
    const one = newAnnotation(sampleArticle.id, 'bold', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)]);
    const two = newAnnotation(other.id, 'underline', [makeAnchor(other.paragraphs[0], 0, 5)]);
    await saveAnnotations(sampleArticle.id, [one]); await saveAnnotations(other.id, [two]);
    await deleteArticleData(sampleArticle.id);
    expect(await db.articles.get(sampleArticle.id)).toBeUndefined();
    expect(await db.annotations.get(one.id)).toBeUndefined();
    expect(await db.annotations.get(two.id)).toEqual(two);
  });
});
