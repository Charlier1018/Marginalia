import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import AnnotatedReader from './AnnotatedReader';
import type { SaveState } from './SaveStatus';
import { sampleArticle } from './sample';

const storage = vi.hoisted(() => ({ load: vi.fn().mockResolvedValue([]), save: vi.fn().mockResolvedValue(undefined), reference: vi.fn() }));
vi.mock('./db', () => ({ db: { annotations: { where: () => ({ equals: () => ({ toArray: storage.load }) }) } }, saveAnnotations: storage.save }));
vi.mock('./vocabularyStore', () => ({ saveVocabularyEdit: storage.reference }));

it('opens generated source annotations and saves personal notes without persisting generated copies', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  const host = document.createElement('div'), panel = document.createElement('div'); document.body.append(host, panel);
  const root = createRoot(host);
  const article = { ...sampleArticle, paragraphs: [sampleArticle.paragraphs[0]] };
  function Harness() {
    const [drawer, setDrawer] = useState(false); const [, setState] = useState<SaveState>({ articleId: article.id, phase: 'loading' });
    return <AnnotatedReader article={article} drawer={drawer} setDrawer={setDrawer} panelHost={panel} onSaveStateChange={setState} />;
  }
  try {
    await act(async () => root.render(<Harness />));
    expect(host.querySelectorAll('.reference-word')).toHaveLength(3);
    expect(storage.save).not.toHaveBeenCalled();
    await act(async () => host.querySelector('.reference-word')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(panel.querySelectorAll('.annotation-card')).toHaveLength(3);
    expect(panel.textContent).toContain('原文讲解 · 自动关联');
    expect(panel.querySelector('[aria-label="编辑此条批注"]')).toBeNull();
    storage.reference.mockRejectedValueOnce(new Error('Storage full')).mockImplementationOnce(async (record, original) => ({ ...article, paragraphs: [{ ...article.paragraphs[0], vocabularyEdits: [{ original, text: record.note, term: record.term }] }] }));
    await act(async () => panel.querySelector<HTMLButtonElement>('[aria-label="编辑原文讲解"]')!.click());
    expect(host.querySelector('h2')?.textContent).toBe('编辑原文讲解');
    await act(async () => { const field = host.querySelector<HTMLInputElement>('input[aria-label="词条名称"]')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'discard'); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { const field = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '修订后的词汇讲解'); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(host.querySelector('textarea')?.value).toBe('修订后的词汇讲解');
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Storage full');
    await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(host.querySelector('.note-dialog')).toBeNull();
    expect(panel.querySelector('.personal-note')?.textContent).toBe('修订后的词汇讲解');
    expect(panel.querySelector('.annotation-disclosure>summary')?.textContent).toContain('discard');
    expect(host.querySelector('.reference-word')?.textContent).toBe('ditch');
    expect(host.querySelector('.article-body .vocabulary-explanation')).toBeNull();
    expect(panel.querySelectorAll('.personal-note')).toHaveLength(3);
    expect(storage.save).not.toHaveBeenCalled();
    expect(panel.querySelectorAll('.annotation-card')).toHaveLength(3);
    await act(async () => Array.from(panel.querySelectorAll('button')).find(b => b.textContent === '添加个人批注')!.click());
    await act(async () => { const field = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '自己的理解'); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(storage.save).toHaveBeenCalledOnce();
    expect(storage.save.mock.calls[0][1]).toHaveLength(1);
    expect(storage.save.mock.calls[0][1][0].note).toBe('自己的理解');
    expect(storage.save.mock.calls[0][1][0].id.startsWith('reference-')).toBe(false);
    expect(panel.querySelectorAll('.annotation-card')).toHaveLength(1);
    expect(panel.querySelector('.personal-note')?.textContent).toBe('自己的理解');
    await act(async () => panel.querySelector<HTMLButtonElement>('.annotation-filters button')!.click());
    expect(panel.querySelectorAll('.annotation-card')).toHaveLength(4);
  } finally { await act(async () => root.unmount()); host.remove(); panel.remove(); vi.unstubAllGlobals(); }
});
