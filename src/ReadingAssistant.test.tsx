import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import ReadingAssistant from './ReadingAssistant';
import { prepareArticle } from './importer';
const article = prepareArticle({ title: 'Test', source: '', url: '', body: '<p>They swept T1.</p>', reference: '' });
let container: HTMLDivElement; let root: Root;
const answer = (text = '意思是横扫对手。') => new Response(JSON.stringify({ delta: text }) + '\n{"done":true}\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => answer()));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const render = async (open = true, id = article.id) => { await act(async () => root.render(<ReadingAssistant key={id} article={{ ...article, id }} open={open} quote={[]} onOpen={() => {}} onClose={() => {}} onClearQuote={() => {}} />)); };
async function send(text: string) {
  const textarea = container.querySelector('textarea')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, text); textarea.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
}
it('answers and carries complete turns into follow-ups, preserving chat while closed and clearing on article change', async () => {
  await render(); await send('解释 swept');
  expect(container.textContent).toContain('横扫对手');
  await send('为什么这样翻译？');
  const payload = JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string);
  expect(payload.history).toEqual([{ question: '解释 swept', quote: '', answer: '意思是横扫对手。' }]);
  await render(false); await render(); expect(container.textContent).toContain('为什么这样翻译');
  await render(true, 'different'); expect(container.textContent).not.toContain('为什么这样翻译');
});
it('retries the same question without duplicating it after a failure', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{"error":"DeepSeek 余额不足。"}', { status: 402, headers: { 'Content-Type': 'application/json' } }));
  await render(); await send('解释 swept');
  expect(container.textContent).toContain('余额不足');
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === '重新回答')!.click());
  expect(container.querySelectorAll('.assistant-question')).toHaveLength(1);
  expect(container.textContent).toContain('横扫对手');
  expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string).history).toEqual([]);
});
it('stops a partial answer and excludes it from later conversation history', async () => {
  vi.mocked(fetch).mockImplementationOnce(async (_url, options) => new Response(new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode('{"delta":"未完成回答"}\n'));
    options!.signal!.addEventListener('abort', () => c.error(new DOMException('Stopped', 'AbortError')));
  } }), { headers: { 'Content-Type': 'application/x-ndjson' } }));
  await render(); await send('解释 swept');
  expect(container.textContent).toContain('未完成回答');
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="停止生成"]')!.click());
  expect(container.textContent).toContain('已停止生成');
  await send('重新解释');
  expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string).history).toEqual([]);
});
