import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import LearningJourney from './LearningJourney';
import { db, exportData, loadArticles, restoreArticles, saveAnnotations } from './db';
import { makeAnchor, newAnnotation } from './annotations';
import { collectAnnotation } from './knowledge';
import { sampleArticle } from './sample';
import { useNavigation } from './navigation';

let root: Root, host: HTMLDivElement;
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  window.history.replaceState(null, '', '/'); await db.open();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await db.delete(); vi.restoreAllMocks(); });
const click = async (text: string) => act(async () => { Array.from(host.querySelectorAll('button')).find(b => b.textContent === text)!.click(); });

it('upgrades v3 in place, preserving articles, notes, knowledge, sources and existing backup behavior', async () => {
  await loadArticles();
  const note = newAnnotation(sampleArticle.id, 'note', [makeAnchor(sampleArticle.paragraphs[0], 0, 5)], '保留我的批注');
  await saveAnnotations(sampleArticle.id, [note]); await collectAnnotation(note, 'ditch', '保留我的释义');
  const saved = await exportData(); await db.delete();
  const legacy = new Dexie('marginalia');
  legacy.version(3).stores({ articles: 'id, createdAt', meta: 'key', annotations: 'id, articleId, createdAt', knowledge: 'id, createdAt', occurrences: 'id, entryId, &annotationId, articleId' });
  await legacy.table('articles').bulkAdd(saved.articles); await legacy.table('annotations').bulkAdd(saved.annotations);
  await legacy.table('knowledge').bulkAdd(saved.knowledge); await legacy.table('occurrences').bulkAdd(saved.occurrences);
  await legacy.table('meta').put({ key: 'initialized', value: 'true' }); legacy.close();
  await db.open();
  const upgraded = await exportData();
  for (const key of ['articles', 'annotations', 'knowledge', 'occurrences'] as const) expect(upgraded[key]).toEqual(saved[key]);
  expect(upgraded.version).toBe(3); expect(await db.activity.count()).toBe(0);
  const interval = { id: 'activity-1', start: 1000, end: 16000 }; await db.activity.add(interval);
  await restoreArticles(saved.articles, saved.annotations, saved.knowledge, saved.occurrences);
  db.close(); await db.open(); expect(await db.activity.get(interval.id)).toEqual(interval);
});

it('keeps cumulative and current streak metrics independent of week/month selection', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-21T12:00:00+08:00'));
  const intervals = ['2026-09-01', '2026-10-20', '2026-10-21'].map(date => ({ id: date, start: Date.parse(`${date}T10:00:00+08:00`), end: Date.parse(`${date}T10:10:00+08:00`) }));
  await act(async () => root.render(<LearningJourney config={{ startedAt: Date.parse('2026-09-01T00:00:00+08:00'), timeZone: 'Asia/Shanghai', version: 1 }} intervals={intervals} error="" tracking={false} quote={{ text: "One page at a time.", zh: "一页一页地读。", author: "Demo Author", work: "Reading Notes" }} />));
  const stats = () => Array.from(host.querySelectorAll('.lj-stat strong')).map(el => el.textContent);
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('One page at a time. — Demo Author · Reading Notes 译');
  await click('译');
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('一页一页地读。 — Demo Author · Reading Notes 原');
  expect(host.querySelector('[aria-label="查看英文原句"]')).not.toBeNull();
  expect(stats()).toEqual(['20.0', '3', '2']); await click('月'); expect(stats()).toEqual(['20.0', '3', '2']);
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('一页一页地读。 — Demo Author · Reading Notes 原');
  await click('原');
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('One page at a time. — Demo Author · Reading Notes 译');
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="上一周期"]')!.click());
  expect(stats()).toEqual(['10.0', '3', '2']);
  const periodText = host.querySelector('.lj-period')!.textContent;
  await act(async () => host.querySelector<HTMLButtonElement>('.lj-cell')!.click());
  expect(host.querySelector('.lj-period')!.textContent).toBe(periodText);
  expect(host.querySelector('[aria-label="当日统计"]')!.textContent).toContain('尚未开始记录');
  expect(host.querySelector('[aria-label="当日统计"]')!.querySelector('a')).toBeNull();
});

it('adds journey navigation without changing article and knowledge routes', async () => {
  function Harness() { const nav = useNavigation(); return <><p>{nav.page}:{nav.articleId}</p><button onClick={nav.openJourney}>Journey</button><button onClick={nav.openKnowledge}>Knowledge</button><button onClick={() => nav.navigate('sample')}>Read</button></>; }
  await act(async () => root.render(<Harness />));
  await click('Journey'); expect(window.location.hash).toBe('#/journey'); expect(host.querySelector('p')!.textContent).toBe('journey:');
  await click('Knowledge'); expect(window.location.hash).toBe('#/knowledge');
  await click('Read'); expect(window.location.hash).toBe('#/article/sample');
});

it('shows themed date tooltips on keyboard focus, dismisses with Escape and avoids native title tooltips', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-22T12:00:00+08:00'));
  await act(async () => root.render(<LearningJourney config={{ startedAt: Date.parse('2026-10-21T00:00:00+08:00'), timeZone: 'Asia/Shanghai', version: 1 }} intervals={[]} error="" tracking={false} quote={{ text: "Read.", zh: "阅读。", author: "Demo Author", work: "Commonly attributed" }} />));
  const cells = host.querySelectorAll<HTMLButtonElement>('.lj-cell');
  expect(host.querySelector('.lj-quote-source')).toBeNull();
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('Read. 译');
  await click('译');
  expect(host.querySelector('.lj-title-quote')!.textContent).toBe('阅读。 原');
  expect(host.querySelector('.lj-quote-source')).toBeNull();
  const today = cells[cells.length - 1];
  expect(today.hasAttribute('title')).toBe(false);
  await act(async () => today.focus());
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('2026.10.22');
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('0.0');
  await act(async () => today.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  expect(document.activeElement).toBe(cells[cells.length - 8]);
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  await act(async () => today.click());
  expect(host.querySelector('[aria-label="当日统计"]')).not.toBeNull();
});
