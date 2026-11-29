import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import KnowledgeCollection from './KnowledgeCollection';
import { db } from './db';
import { basketsKey, type CollectionData, type ThemeBasket } from './collection';
let root: Root, host: HTMLDivElement;
const data: CollectionData = { entries: [{ id: 'one', expression: 'keep going', meaning: '继续', familiarity: 'unfamiliar', createdAt: '2026-10-27', updatedAt: '2026-10-27' }], sources: [], notes: [], articles: [] };
const pause = () => new Promise(resolve => setTimeout(resolve, 40));
async function click(text: string) { await act(async () => { Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.includes(text))!.click(); await pause(); }); }
async function render() { await act(async () => { root.render(<KnowledgeCollection data={data} onLibrary={vi.fn()} renderSources={() => <p>原文详情</p>} />); await pause(); }); for (let i = 0; i < 20 && !host.querySelector('.kb-keep:not(:disabled)'); i++) await act(async () => { await pause(); }); }
async function baskets(): Promise<ThemeBasket[]> { return JSON.parse((await db.meta.get(basketsKey))!.value); }
it('persists a chosen basket color through reopening and renaming', async () => {
  await render(); await click('主题篮子'); await click('新建主题'); await click('雾蓝');
  await act(async () => {
    const field = host.querySelector<HTMLInputElement>('input[maxlength="60"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '蓝色主题');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await pause(); });
  expect((await baskets()).find(b => b.name === '蓝色主题')?.color).toBe('blue');
  expect(host.querySelector('.kb-folder[data-color=blue]')?.textContent).toContain('蓝色主题');
  await click('蓝色主题');
  await act(async () => { host.querySelector<HTMLButtonElement>('[aria-label="编辑主题篮子"]')!.click(); });
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await pause(); });
  expect((await baskets()).find(b => b.name === '蓝色主题')?.color).toBe('blue');
});
it('edits a basket color, restores the selection on reopen, and can reset to default', async () => {
  await render(); await click('主题篮子'); await click('写作');
  async function edit() { await act(async () => { host.querySelector<HTMLButtonElement>('[aria-label="编辑主题篮子"]')!.click(); }); }
  async function save() { await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await pause(); }); }
  await edit(); await click('藕粉'); await save();
  expect((await baskets())[0]).toMatchObject({ name: '写作', color: 'rose', entryIds: [] });
  await edit();
  expect(host.querySelector('[data-color=rose][aria-pressed=true]')).not.toBeNull();
  await click('雾蓝'); await click('取消');
  expect((await baskets())[0].color).toBe('rose');
  await edit(); await click('默认'); await save();
  expect((await baskets())[0].color).toBeUndefined();
});
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  await db.open(); await db.meta.put({ key: basketsKey, value: JSON.stringify([{ id: 'a', name: '写作', entryIds: [] }, { id: 'b', name: '阅读', entryIds: [] }]) });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await db.delete(); });
it('assigns an expression to multiple persisted baskets, and removal only changes the selected basket', async () => {
  await render(); await click('收进篮子');
  for (let index = 0; index < 2; index++) await act(async () => { host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[index].click(); await pause(); });
  expect((await baskets()).map(b => b.entryIds)).toEqual([['one'], ['one']]);
  await click('完成'); await click('主题篮子'); await click('写作');
  expect(host.textContent).not.toContain('继续');
  await click('移出此篮子');
  expect((await baskets()).map(b => b.entryIds)).toEqual([[], ['one']]);
  expect(data.entries).toHaveLength(1);
  await click('全部收藏'); expect(host.textContent).toContain('继续');
});
it('provides selectable Markdown when clipboard writing fails and keeps the basket', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('unavailable')) } });
  await db.meta.put({ key: basketsKey, value: JSON.stringify([{ id: 'a', name: '写作', entryIds: ['one'] }]) });
  await render(); await click('主题篮子'); await click('写作'); await click('复制全部');
  const output = host.querySelector<HTMLTextAreaElement>('textarea');
  expect(output?.value).toContain('### keep going'); expect(output?.value).toContain('暂无真实原文例句');
  expect((await baskets())[0].entryIds).toEqual(['one']);
});
it('paginates eight expressions at a time and resets to the first page for a new search', async () => {
  const many = { ...data, entries: Array.from({ length: 17 }, (_, i) => ({ ...data.entries[0], id: `entry-${i}`, expression: `expression ${i}` })) };
  await act(async () => { root.render(<KnowledgeCollection data={many} onLibrary={vi.fn()} renderSources={() => null} />); });
  await act(async () => { await pause(); });
  expect(host.querySelectorAll('.kb-entry')).toHaveLength(8);
  await click('下一页'); expect(host.querySelector('.kb-entry h3')?.textContent).toBe('expression 8');
  await click('下一页'); expect(host.querySelectorAll('.kb-entry')).toHaveLength(1);
  expect(Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.includes('下一页'))?.disabled).toBe(true);
  await act(async () => { const field = host.querySelector<HTMLInputElement>('input[aria-label="搜索知识库"]')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'expression 0'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(host.querySelectorAll('.kb-entry')).toHaveLength(2);
  expect(host.querySelector('.kb-entry h3')?.textContent).toBe('expression 0');
  expect(host.querySelector('.kb-pagination')).toBeNull();
});
it('shows four unique rediscovery cards without collection pagination', async () => {
  const many = { ...data, entries: Array.from({ length: 12 }, (_, i) => ({ ...data.entries[0], id: `entry-${i}`, expression: `term ${i}` })) };
  await act(async () => { root.render(<KnowledgeCollection data={many} onLibrary={vi.fn()} renderSources={() => null} />); });
  await click('随机重遇');
  expect(host.querySelectorAll('.kb-entry')).toHaveLength(4);
  expect(new Set(Array.from(host.querySelectorAll('.kb-entry h3')).map(el => el.textContent)).size).toBe(4);
  expect(host.querySelector('.kb-pagination')).toBeNull();
});
