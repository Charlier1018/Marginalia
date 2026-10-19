import Dexie, { type Table } from 'dexie';
import type { Annotation, Article } from './model';
import { sampleArticle } from './sample';
import { validateAnnotations } from './backup';

class MarginaliaDB extends Dexie {
  articles!: Table<Article, string>;
  annotations!: Table<Annotation, string>;
  meta!: Table<{ key: string; value: string }, string>;
  constructor() {
    super('marginalia');
    this.version(1).stores({ articles: 'id, createdAt', meta: 'key' });
    this.version(2).stores({ annotations: 'id, articleId, createdAt' });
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

export async function restoreArticles(articles: Article[], annotations: Annotation[] = []) {
  const checked = validateAnnotations(annotations, articles);
  await db.transaction('rw', db.articles, db.meta, db.annotations, async () => {
    await db.annotations.clear();
    await db.articles.clear();
    await db.articles.bulkAdd(articles);
    await db.annotations.bulkAdd(checked);
    await db.meta.put({ key: 'initialized', value: 'true' });
  });
}

export async function saveAnnotations(articleId: string, annotations: Annotation[]) {
  await db.transaction('rw', db.articles, db.annotations, async () => {
    const article = await db.articles.get(articleId);
    if (!article) throw new Error('文章已不存在，未保存标记。');
    const checked = validateAnnotations(annotations, [article]);
    await db.annotations.where('articleId').equals(articleId).delete();
    await db.annotations.bulkAdd(checked);
  });
}

export async function deleteArticleData(articleId: string) {
  await db.transaction('rw', db.articles, db.annotations, async () => {
    await db.annotations.where('articleId').equals(articleId).delete();
    await db.articles.delete(articleId);
  });
}

export async function exportData() {
  return db.transaction('r', db.articles, db.annotations, async () => ({
    version: 2, exportedAt: new Date().toISOString(),
    articles: await db.articles.toArray(), annotations: await db.annotations.toArray(),
  }));
}
