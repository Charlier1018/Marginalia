import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import AnnotatedReader from './AnnotatedReader';
import { prepareArticle } from './importer';
const storage = vi.hoisted(() => ({ save: vi.fn(), load: vi.fn() }));
vi.mock('./db', () => ({ db: { annotations: { where: () => ({ equals: () => ({ toArray: storage.load }) }) } }, saveAnnotations: storage.save }));
let root: Root;
let container: HTMLDivElement;
const article = prepareArticle({ title: 'Match', source: '', url: '', body: '<p>They swept T1 in the semifinals.</p><p>Other paragraph not sent.</p>', reference: '' });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  storage.load.mockResolvedValue([]); storage.save.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ translation: '他们横扫了 T1。' }), { headers: { 'Content-Type': 'application/json' } })));
});
afterEach(async () => { await act(async () => root.unmount()); window.getSelection()?.removeAllRanges(); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function translate() {
  await act(async () => root.render(<AnnotatedReader article={article} drawer={false} setDrawer={() => {}} panelHost={null} onSaveStateChange={() => {}} />));
  const el = container.querySelector('[data-paragraph-id]')!;
  const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
  const range = document.createRange(); range.setStart(node, 0); range.setEnd(node, 13);
  const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
  Object.defineProperty(range, 'getBoundingClientRect', { value: () => new DOMRect(20, 200, 120, 20) });
  await act(async () => el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="AI 翻译选中文本"]')!.click());
}
it('translates selection with only its paragraph context and saves only after explicit note confirmation', async () => {
  await translate();
  const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
  expect(body.text).toBe('They swept T1');
  expect(body.context).toBe('They swept T1 in the semifinals.');
  expect(container.textContent).toContain('他们横扫了 T1。');
  expect(storage.save).not.toHaveBeenCalled();
  const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;
  await act(async () => button('加入批注').click());
  expect(container.querySelector('textarea')?.value).toContain('AI 译文：');
  expect(storage.save).not.toHaveBeenCalled();
  await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(storage.save).toHaveBeenCalledTimes(1);
  const note = storage.save.mock.calls[0][1][0];
  expect(note.anchors[0].quote).toBe('They swept T1');
  expect(note.note).toContain('AI 译文：');
});
it('shows service errors and retries without storing annotations', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: 'DeepSeek 余额不足。' }), { status: 402, headers: { 'Content-Type': 'application/json' } }));
  await translate();
  expect(container.textContent).toContain('余额不足');
  await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === '重试翻译')!.click());
  expect(container.textContent).toContain('他们横扫了 T1。');
  expect(storage.save).not.toHaveBeenCalled();
});
