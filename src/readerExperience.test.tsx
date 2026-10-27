import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { articleFromHash, initializeNavigation, useNavigation } from './navigation';
import { capturePosition, loadPosition, restorePosition } from './readingPosition';
import { referenceLossMessage } from './referenceChanges';
import { prepareArticle } from './importer';
import ImportDialog from './ImportDialog';
import AnnotatedReader from './AnnotatedReader';
import SaveStatus, { type SaveState } from './SaveStatus';
import { makeAnchor, newAnnotation } from './annotations';

const storage = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock('./db', () => ({ db: { annotations: { where: () => ({ equals: () => ({ toArray: storage.load }) }) } }, saveAnnotations: storage.save }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  window.history.replaceState(null, '', '/'); localStorage.clear();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  storage.load.mockReset().mockResolvedValue([]); storage.save.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => root.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.clearAllMocks();
});
const button = (text: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.includes(text))!;
const article = () => prepareArticle({ title: 'Article', source: 'Test', url: '', body: '<p>First paragraph.</p><p>Second paragraph.</p>', reference: '' });

describe('library navigation', () => {
  it('starts on home and browser back/forward navigates inside the app', async () => {
    function Harness() {
      const { articleId, navigate, page } = useNavigation();
      return <><p data-route>{articleId || page}</p><button onClick={() => navigate('sample')}>Open</button><button onClick={() => navigate(null)}>Library</button></>;
    }
    await act(async () => root.render(<Harness />));
    expect(container.querySelector('[data-route]')?.textContent).toBe('home');
    await act(async () => button('Open').click());
    expect(articleFromHash()).toBe('sample');
    await act(async () => {
      const moved = new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true }));
      window.history.back(); await moved;
    });
    expect(container.querySelector('[data-route]')?.textContent).toBe('home');
    await act(async () => {
      const moved = new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true }));
      window.history.forward(); await moved;
    });
    expect(container.querySelector('[data-route]')?.textContent).toBe('sample');
  });
  it('preserves an article URL on refresh without adding duplicate history entries', () => {
    window.history.replaceState(null, '', '/#/article/a%20b');
    initializeNavigation(); const length = window.history.length;
    expect(articleFromHash()).toBe('a b');
    expect(window.history.state.marginalia).toBe('article');
    initializeNavigation(); expect(window.history.length).toBe(length);
    expect(articleFromHash('#/article/%ZZ')).toBeNull();
  });
});

describe('reading position', () => {
  it('restores the visible paragraph offset and expanded references before positioning', () => {
    container.innerHTML = '<details data-reading-detail="translation" open><summary>Translation</summary>Text</details><div data-paragraph-id="p1">Paragraph</div>';
    const details = container.querySelector('details')!;
    const paragraph = container.querySelector<HTMLElement>('[data-paragraph-id]')!;
    container.getBoundingClientRect = () => new DOMRect(0, 60, 600, 500);
    paragraph.getBoundingClientRect = () => new DOMRect(0, 60 + (details.open ? 600 : 400) - container.scrollTop, 600, 200);
    container.scrollTop = 660;
    const position = capturePosition(container);
    expect(position.paragraphId).toBe('p1'); expect(position.offset).toBe(60);
    details.open = false; container.scrollTop = 0;
    restorePosition(container, position);
    expect(details.open).toBe(true); expect(container.scrollTop).toBe(660);
  });
  it('ignores corrupt saved positions and uses raw scroll offset if a paragraph is missing', () => {
    localStorage.setItem('marginalia:reading:test', '{broken'); expect(loadPosition('test')).toBeNull();
    restorePosition(container, { paragraphId: 'missing', offset: 20, scrollTop: 210, openDetails: [] });
    expect(container.scrollTop).toBe(210);
  });
});

describe('reference replacement protection', () => {
  it('counts translations and vocabulary separately and does not warn for retained content', () => {
    const a = article(); a.paragraphs.forEach(p => { p.translation = 'Original'; p.notes = 'Explanation'; });
    const next = { ...a, paragraphs: a.paragraphs.map(p => ({ ...p, translation: '', notes: '' })) };
    expect(referenceLossMessage(a, next)).toContain('2 段的译文');
    expect(referenceLossMessage(a, next)).toContain('2 段的词汇讲解');
    expect(referenceLossMessage(a, a)).toBeNull();
  });
  it('blocks the save of seven cleared translations until the user confirms', async () => {
    const a = prepareArticle({ title: 'Seven paragraphs', source: '', url: '', body: Array.from({ length: 7 }, (_, i) => `<p>Sentence ${i}.</p>`).join(''), reference: 'Unrelated English.\n无法匹配的参考。' });
    a.paragraphs.forEach(p => { p.translation = 'Saved translation'; p.notes = 'Saved explanation'; });
    const save = vi.fn().mockResolvedValue(undefined), confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () => root.render(<ImportDialog article={a} onClose={() => {}} onSave={save} />));
    await act(async () => button('重新识别并预览').click());
    expect(container.textContent).toContain('7 段的译文');
    await act(async () => button('保存参考内容').click());
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('7 段的译文')); expect(save).not.toHaveBeenCalled();
    expect(a.paragraphs.every(p => p.translation === 'Saved translation')).toBe(true);
    confirm.mockReturnValue(true);
    await act(async () => button('保存参考内容').click());
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('actual annotation save state', () => {
  it('shows saving until the database resolves, then saved', async () => {
    const a = article(); const record = newAnnotation(a.id, 'highlight', [makeAnchor(a.paragraphs[0], 0, 5)]);
    storage.load.mockResolvedValue([record]);
    let resolve!: () => void;
    storage.save.mockImplementation(() => new Promise<void>(done => { resolve = done; }));
    const host = document.createElement('div'); document.body.append(host);
    function Harness() {
      const [state, setState] = useState<SaveState>({ articleId: a.id, phase: 'loading' });
      return <><SaveStatus state={state} /><AnnotatedReader article={a} drawer setDrawer={() => {}} panelHost={host} onSaveStateChange={setState} /></>;
    }
    await act(async () => root.render(<Harness />));
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="删除此条高亮"]')!.click());
    expect(container.querySelector('[role="status"]')?.textContent).toContain('正在保存');
    expect(container.querySelector('[role="status"]')?.textContent).not.toContain('已保存');
    await act(async () => resolve());
    expect(container.querySelector('[role="status"]')?.textContent).toContain('已保存');
    expect(host.querySelectorAll('.annotation-card')).toHaveLength(0);
  });
  it('keeps a failed note edit open with its draft and the previously saved note intact', async () => {
    const a = article(); const record = newAnnotation(a.id, 'note', [makeAnchor(a.paragraphs[0], 0, 5)], 'Previously saved note');
    storage.load.mockResolvedValue([record]); storage.save.mockRejectedValueOnce(new Error('Storage full')).mockResolvedValueOnce(undefined);
    const host = document.createElement('div'); document.body.append(host);
    function Harness() {
      const [state, setState] = useState<SaveState>({ articleId: a.id, phase: 'loading' });
      return <><SaveStatus state={state} /><AnnotatedReader article={a} drawer setDrawer={() => {}} panelHost={host} onSaveStateChange={setState} /></>;
    }
    await act(async () => root.render(<Harness />));
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="编辑此条批注"]')!.click());
    const textarea = document.querySelector<HTMLTextAreaElement>('.note-dialog textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'Unsaved revision');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('保存批注').click());
    expect(container.textContent).toContain('保存失败');
    expect(document.querySelector<HTMLTextAreaElement>('.note-dialog textarea')?.value).toBe('Unsaved revision');
    expect(host.querySelector('.personal-note')?.textContent).toBe('Previously saved note');
    await act(async () => button('保存批注').click());
    expect(document.querySelector('.note-dialog')).toBeNull();
    expect(host.querySelector('.personal-note')?.textContent).toBe('Unsaved revision');
  });
  it('reports a failed write and retries the retained pending change without pretending it was saved', async () => {
    const a = article(); const record = newAnnotation(a.id, 'highlight', [makeAnchor(a.paragraphs[0], 0, 5)]);
    storage.load.mockResolvedValue([record]); storage.save.mockRejectedValueOnce(new Error('Storage full')).mockResolvedValueOnce(undefined);
    const host = document.createElement('div'); document.body.append(host);
    function Harness() {
      const [state, setState] = useState<SaveState>({ articleId: a.id, phase: 'loading' });
      return <><SaveStatus state={state} /><AnnotatedReader article={a} drawer setDrawer={() => {}} panelHost={host} onSaveStateChange={setState} /></>;
    }
    await act(async () => root.render(<Harness />));
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="删除此条高亮"]')!.click());
    expect(container.textContent).toContain('保存失败'); expect(container.textContent).not.toContain('已保存到此浏览器');
    expect(host.querySelectorAll('.annotation-card')).toHaveLength(1);
    await act(async () => button('重试保存').click());
    expect(storage.save).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('已保存到此浏览器');
    expect(host.querySelectorAll('.annotation-card')).toHaveLength(0);
  });
});
