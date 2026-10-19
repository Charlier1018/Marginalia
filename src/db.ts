import Dexie, { type Table } from 'dexie';
import type { Article } from './model';
import { sampleArticle } from './sample';

class MarginaliaDB extends Dexie {
  articles!: Table<Article, string>;
  meta!: Table<{ key: string; value: string }, string>;
  constructor() {
    super('marginalia');
    this.version(1).stores({ articles: 'id, createdAt', meta: 'key' });
  }
}
export const db = new MarginaliaDB();

export async function loadArticles(): Promise<Article[]> {
  await db.transaction('rw', db.articles, db.meta, async () => {
    if (!await db.meta.get('initialized')) {
      if (!await db.articles.count()) await db.articles.add(sampleArticle);
      await db.meta.put({ key: 'initialized', value: 'true' });
    }
  });
  return db.articles.orderBy('createdAt').reverse().toArray();
}

export async function restoreArticles(articles: Article[]) {
  await db.transaction('rw', db.articles, db.meta, async () => {
    await db.articles.clear();
    await db.articles.bulkAdd(articles);
    await db.meta.put({ key: 'initialized', value: 'true' });
  });
}
