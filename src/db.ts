import { basketsKey, validateBaskets, type ThemeBasket } from './collection';
import Dexie, { type Table } from 'dexie';
import type { Annotation, Article, KnowledgeEntry, Occurrence } from './model';
import { sampleArticle } from './sample';
import { validateAnnotations, validateKnowledge } from './backup';
import { removeSources, syncCollectedTerm } from './knowledge';
import type { ActivityInterval } from './journey';

class MarginaliaDB extends Dexie {
  articles!: Table<Article, string>;
  annotations!: Table<Annotation, string>;
  knowledge!: Table<KnowledgeEntry, string>;
  occurrences!: Table<Occurrence, string>;
  meta!: Table<{ key: string; value: string }, string>;
  activity!: Table<ActivityInterval, string>;
  constructor() {
    super('marginalia');
    this.version(1).stores({ articles: 'id, createdAt', meta: 'key' });
    this.version(2).stores({ annotations: 'id, articleId, createdAt' });
    this.version(3).stores({ knowledge: 'id, createdAt', occurrences: 'id, entryId, &annotationId, articleId' });
    this.version(4).stores({ activity: 'id, start, end' });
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

export async function restoreArticles(articles: Article[], annotations: Annotation[] = [], knowledge: KnowledgeEntry[] = [], occurrences: Occurrence[] = [], baskets: ThemeBasket[] = []) {
  const checked = validateAnnotations(annotations, articles);
  const checkedBaskets = validateBaskets(baskets);
  const collections = validateKnowledge(knowledge, occurrences, checked, articles);
  await db.transaction('rw', [db.articles, db.meta, db.annotations, db.knowledge, db.occurrences], async () => {
    await db.occurrences.clear();
    await db.knowledge.clear();
    await db.annotations.clear();
    await db.articles.clear();
    await db.articles.bulkAdd(articles);
    await db.annotations.bulkAdd(checked);
    await db.knowledge.bulkAdd(collections.knowledge);
    await db.occurrences.bulkAdd(collections.occurrences);
    await db.meta.put({ key: 'initialized', value: 'true' });
    await db.meta.put({ key: basketsKey, value: JSON.stringify(checkedBaskets) });
  });
}

export async function saveAnnotations(articleId: string, annotations: Annotation[]) {
  await db.transaction('rw', [db.articles, db.annotations, db.knowledge, db.occurrences, db.meta], async () => {
    const article = await db.articles.get(articleId);
    if (!article) throw new Error('文章已不存在，未保存标记。');
    const checked = validateAnnotations(annotations, [article]);
    const keptNotes = new Set(checked.filter(r => r.kind === 'note').map(r => r.id));
    const previous = await db.annotations.where('articleId').equals(articleId).toArray();
    await removeSources(previous.filter(r => !keptNotes.has(r.id)).map(r => r.id));
    await db.annotations.where('articleId').equals(articleId).delete();
    await db.annotations.bulkAdd(checked);
    for (const record of checked.filter(r => r.kind === 'note' && r.term && r.term !== previous.find(p => p.id === r.id)?.term)) {
      const sources = await db.occurrences.where('annotationId').equals(record.id).toArray();
      for (const source of sources) await syncCollectedTerm(source, record.term!);
    }
  });
}

export async function deleteArticleData(articleId: string) {
  await db.transaction('rw', db.articles, db.annotations, db.knowledge, db.occurrences, async () => {
    const records = await db.annotations.where('articleId').equals(articleId).toArray();
    const sources = await db.occurrences.where('articleId').equals(articleId).toArray();
    await removeSources([...records.map(r => r.id), ...sources.map(s => s.annotationId)]);
    await db.annotations.where('articleId').equals(articleId).delete();
    await db.articles.delete(articleId);
  });
}

export async function exportData() {
  return db.transaction('r', [db.articles, db.annotations, db.knowledge, db.occurrences, db.meta], async () => ({
    baskets: validateBaskets(JSON.parse((await db.meta.get(basketsKey))?.value || '[]')),
    version: 3, exportedAt: new Date().toISOString(),
    articles: await db.articles.toArray(), annotations: await db.annotations.toArray(),
    knowledge: await db.knowledge.toArray(), occurrences: await db.occurrences.toArray(),
  }));
}
