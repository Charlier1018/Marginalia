import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import quotes from './quotes.json';
import Home from './Home';
import { db, loadArticles } from './db';
import { sampleArticle } from './sample';
import { CLIP_STORAGE_KEY } from './clipImport';

let root: Root, host: HTMLDivElement;
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  window.history.replaceState(null, '', '/'); localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ hitokoto: '这一句只在学习历程标题旁。', from: '测试' }) }));
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  await db.open();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await db.delete(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function until(check: () => boolean) {
  for (let n = 0; n < 60; n++) { await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); }); if (check()) return; }
  expect(check()).toBe(true);
}

it('opens a received clip in the import dialog without making AI requests or saving the article', async () => {
  HTMLDialogElement.prototype.showModal = vi.fn();
  const payload = { title: '剪藏测试文章', source: '测试来源', url: 'https://example.com/article', text: 'A visible source paragraph.\n这是已有译文。\n词汇讲解也保留。' };
  sessionStorage.setItem(CLIP_STORAGE_KEY, JSON.stringify(payload));
  await act(async () => root.render(<App />));
  await until(() => !!host.querySelector('#import-material'));
  const input = host.querySelector<HTMLTextAreaElement>('#import-material')!;
  expect(input.value).toContain('标题：剪藏测试文章');
  expect(input.value).toContain('词汇讲解也保留。');
  expect(host.textContent).toContain('已接收浏览器剪藏');
  expect(sessionStorage.getItem(CLIP_STORAGE_KEY)).toBeNull();
  expect(await db.articles.filter(a => a.title === payload.title).count()).toBe(0);
  expect(vi.mocked(fetch).mock.calls.some(call => String(call[0]).includes('/api/'))).toBe(false);
});

it('opens home, limits recent titles to three, retains backup controls and isolates the quote to the journey header', async () => {
  await loadArticles();
  await db.articles.bulkPut(Array.from({ length: 5 }, (_, index) => ({ ...sampleArticle, id: `article-${index}`, title: `Long title ${index} `.repeat(12), createdAt: `2026-10-${22 - index}T00:00:00Z` })));
  await act(async () => root.render(<App />));
  await until(() => !!host.querySelector('.home-page'));
  expect(host.querySelector('.nav-item.selected')?.textContent).toBe('阅读角');
  expect(host.querySelector('.home-welcome .eyebrow')?.textContent).toBe('MY READING NOOK');
  expect(host.querySelector('time')?.textContent).toMatch(/Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/);
  expect(host.querySelector('time')?.textContent).not.toMatch(/星期|月|日/);
  expect(host.querySelectorAll('.recent-article')).toHaveLength(3);
  expect(host.querySelector('.sidebar-bottom .ai-login summary')).not.toBeNull();
  expect(host.querySelector('.sidebar-bottom .backup-trigger')).toBeNull();
  expect(host.querySelector('.sidebar-quote')).toBeNull();
  expect(host.textContent).not.toContain('这一句只在学习历程标题旁。');
  const sidebarJourney = Array.from(host.querySelectorAll<HTMLButtonElement>('.nav-item')).find(button => button.textContent === '学习历程')!;
  await act(async () => sidebarJourney.click());
  await until(() => !!host.querySelector('.lj-page'));
  expect(quotes.some(quote => host.querySelector('.lj-title-line')?.textContent?.includes(quote.text))).toBe(true);
  expect(host.querySelector('.lj-overview')?.textContent).not.toContain('这一句只在学习历程标题旁。');
  expect(host.textContent).not.toContain('记录方式与统计口径');
  expect(fetch).not.toHaveBeenCalled();
  const library = Array.from(host.querySelectorAll<HTMLButtonElement>('.nav-item')).find(button => button.textContent?.startsWith('文章库'))!;
  await act(async () => library.click());
  expect(window.location.hash).toBe('#/library'); expect(host.querySelector('.library-page')).not.toBeNull();
});

it('provides a useful empty home without inventing a continue-reading entry', async () => {
  const onImport = vi.fn();
  await act(async () => root.render(<Home articles={[]} knowledgeCount={0} lastReadId={null} journey={{ intervals: [], config: undefined, error: '', tracking: false }} onRead={vi.fn()} onImport={onImport} onLibrary={vi.fn()} onKnowledge={vi.fn()} onJourney={vi.fn()} />));
  expect(host.textContent).not.toContain('继续阅读');
  await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('导入第一篇文章'))!.click());
  expect(onImport).toHaveBeenCalledTimes(1);
});

it('continues an actual previously opened article rather than claiming the newest article was read', async () => {
  const onRead = vi.fn();
  await act(async () => root.render(<Home articles={[sampleArticle]} knowledgeCount={2} lastReadId={sampleArticle.id} journey={{ intervals: [], config: undefined, error: '', tracking: false }} onRead={onRead} onImport={vi.fn()} onLibrary={vi.fn()} onKnowledge={vi.fn()} onJourney={vi.fn()} />));
  await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('继续阅读'))!.click());
  expect(onRead).toHaveBeenCalledWith(sampleArticle.id);
  expect(host.textContent).toContain('2 条收藏');
});
