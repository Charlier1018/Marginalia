import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, loadArticles, restoreArticles } from './db';
import { sampleArticle } from './sample';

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
