import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import AnnotatedReader from './AnnotatedReader';
import { sampleArticle } from './sample';
import { makeAnchor, newAnnotation } from './annotations';
import type { Article } from './model';
import type { SaveState } from './SaveStatus';

const storage = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), reference: vi.fn() }));
vi.mock('./db', () => ({ db: { annotations: { where: () => ({ equals: () => ({ toArray: storage.load }) }) } }, saveAnnotations: storage.save }));
vi.mock('./vocabularyStore', () => ({ saveVocabularyEdit: storage.reference }));
let host: HTMLDivElement, panel: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('CSS', { escape: (text: string) => text });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  storage.load.mockReset().mockResolvedValue([]); storage.save.mockReset().mockResolvedValue(undefined); storage.reference.mockReset();
  host = document.createElement('div'); panel = document.createElement('div'); document.body.append(host, panel); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); panel.remove(); vi.unstubAllGlobals(); });
async function render(article: Article, open = true) {
  function Harness() {
    const [drawer, setDrawer] = useState(open), [, setState] = useState<SaveState>({ articleId: article.id, phase: 'loading' });
    return <AnnotatedReader article={article} drawer={drawer} setDrawer={setDrawer} panelHost={panel} onSaveStateChange={setState} />;
  }
  await act(async () => root.render(<Harness />));
}
const article = (): Article => ({ ...sampleArticle, paragraphs: [sampleArticle.paragraphs[0]] });
async function filter(label: string) { await act(async () => Array.from(panel.querySelectorAll<HTMLButtonElement>('.annotation-filters button')).find(b => b.textContent?.startsWith(label))!.click()); }

it('keeps translation controls while moving all vocabulary explanations out of the prose', async () => {
  await render(article(), false);
  const details = host.querySelectorAll('.article-body details');
  expect(details).toHaveLength(1); expect(details[0].textContent).toContain('查看译文');
  expect(host.querySelector('.article-body')?.textContent).not.toContain('词汇讲解');
  expect(host.querySelector('.article-body')?.textContent).not.toContain('She ditched her boyfriend.');
  await act(async () => host.querySelector('.reference-word')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(panel.querySelector('.annotation-filters [aria-pressed=true]')?.textContent).toContain('原文讲解');
  expect(panel.querySelectorAll('.annotation-disclosure[open]')).toHaveLength(1);
  const card = panel.querySelector('.annotation-card.focused')!;
  expect(card.querySelector('.annotation-card-heading [aria-label="编辑原文讲解"]')).not.toBeNull();
  expect(card.querySelector('footer [aria-label="编辑原文讲解"]')).toBeNull();
  expect(Array.from(card.querySelectorAll('footer button')).map(b => b.textContent)).toEqual(['回到原文 ↑', '添加个人批注']);
});

it('filters personal notes separately from imported explanations and visual marks', async () => {
  const a = article(), anchor = [makeAnchor(a.paragraphs[0], 0, 5)];
  storage.load.mockResolvedValue([newAnnotation(a.id, 'note', anchor, '自己的理解'), newAnnotation(a.id, 'highlight', anchor)]);
  await render(a); expect(panel.querySelectorAll('.annotation-card')).toHaveLength(5);
  expect(panel.querySelectorAll('.annotation-disclosure[open]')).toHaveLength(0);
  await filter('个人批注'); expect(panel.querySelectorAll('.annotation-card')).toHaveLength(1); expect(panel.textContent).toContain('自己的理解');
  await filter('原文讲解'); expect(panel.querySelectorAll('.annotation-card')).toHaveLength(3); expect(panel.textContent).not.toContain('自己的理解');
  await filter('全部'); expect(panel.querySelectorAll('.annotation-card')).toHaveLength(5);
});

it('expands only the selected word and lets the reader collapse it again', async () => {
  await render(article());
  const words = host.querySelectorAll('.reference-word');
  await act(async () => words[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  const first = panel.querySelector<HTMLDetailsElement>('.annotation-disclosure[open]')!;
  await act(async () => first.querySelector('summary')!.click()); expect(first.open).toBe(false);
  await act(async () => words[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(panel.querySelectorAll('.annotation-disclosure[open]')).toHaveLength(1);
  expect(panel.querySelector('.annotation-disclosure[open]>summary')?.textContent).toContain('beverages');
});

it('preserves unmatched terms and unstructured notes in the sidebar and can edit unmatched terms', async () => {
  const a: Article = { ...sampleArticle, paragraphs: [{ id: 'unmatched', html: '<p>Known sentence.</p>', translation: '译文', notes: '补充提醒需要保留\nunknown\nunknown /ʌn/ 表示“未知”。' }] };
  await render(a);
  expect(panel.querySelector('[aria-label="未定位词条与补充讲解"]')?.textContent).toContain('补充提醒需要保留');
  expect(panel.textContent).toContain('unknown /ʌn/');
  storage.reference.mockImplementationOnce(async (record, original, _previous, paragraphId) => ({ ...a, paragraphs: a.paragraphs.map(p => p.id === paragraphId ? { ...p, vocabularyEdits: [{ original, text: record.note }] } : p) }));
  await act(async () => panel.querySelector<HTMLButtonElement>('[aria-label="编辑未定位词条 unknown"]')!.click());
  await act(async () => { const field = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '新讲解'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(storage.reference.mock.calls[0][3]).toBe('unmatched');
  expect(panel.textContent).toContain('新讲解'); expect(storage.save).not.toHaveBeenCalled();
  await filter('个人批注'); expect(panel.querySelector('.unlocated-references')).toBeNull(); expect(panel.textContent).toContain('还没有个人批注');
});
