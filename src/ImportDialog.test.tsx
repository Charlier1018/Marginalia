import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ImportDialog from './ImportDialog';
import { pasteSamples } from './pasteSamples';
const analytics = vi.hoisted(() => vi.fn());
vi.mock('./productAnalytics', () => ({ trackProductEvent: analytics }));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  analytics.mockReset();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
function click(text: string) {
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes(text));
  expect(button).toBeTruthy();
  act(() => button!.click());
}
function fill(element: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('keeps paste and manual drafts, preview edits and raw material through failed save and retry', async () => {
  const onSave = vi.fn().mockRejectedValueOnce(new Error('storage failure')).mockResolvedValueOnce(undefined);
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={onSave} />));
  fill(container.querySelector('#import-material')!, pasteSamples[2].text);
  click('手动导入');
  fill(container.querySelector('input')!, 'Manual draft');
  click('整篇粘贴');
  expect(container.querySelector<HTMLTextAreaElement>('#import-material')!.value).toBe(pasteSamples[2].text);
  click('基础整理并预览');
  fill(container.querySelector('.import-preview input')!, 'Edited title');
  click('返回调整');
  click('手动导入');
  expect(container.querySelector<HTMLInputElement>('input')!.value).toBe('Manual draft');
  click('整篇粘贴');
  click('基础整理并预览');
  expect(container.querySelector<HTMLInputElement>('.import-preview input')!.value).toBe('Edited title');
  await act(async () => click('保存并开始阅读'));
  expect(container.textContent).toContain('保存失败');
  expect(analytics.mock.calls.filter(call => call[0] === 'import_started')).toHaveLength(1);
  expect(analytics.mock.calls.filter(call => call[0] === 'import_saved')).toHaveLength(0);
  expect(container.querySelector('pre')!.textContent).toBe(pasteSamples[2].text);
  await act(async () => click('保存并开始阅读'));
  expect(onSave).toHaveBeenCalledTimes(2);
  const started = analytics.mock.calls.find(call => call[0] === 'import_started')!;
  const saved = analytics.mock.calls.filter(call => call[0] === 'import_saved');
  expect(saved).toHaveLength(1);
  expect(saved[0][1].import_id).toBe(started[1].import_id);
  expect(onSave.mock.calls[1][0].title).toBe('Edited title');
  expect(onSave.mock.calls[1][0].importData.rawText).toBe(pasteSamples[2].text);
});

it('retains unrecognized input and keeps manual import usable', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={onSave} />));
  fill(container.querySelector('#import-material')!, '只有中文');
  click('基础整理并预览');
  expect(container.textContent).toContain('未找到明确的英文正文');
  expect(container.querySelector<HTMLTextAreaElement>('#import-material')!.value).toBe('只有中文');
  click('手动导入');
  fill(container.querySelector('input')!, 'Manual article');
  const body = container.querySelector<HTMLElement>('.rich-input')!;
  act(() => { body.innerHTML = '<p>English body.</p>'; body.dispatchEvent(new Event('input', { bubbles: true })); });
  click('预览文章');
  expect(container.textContent).toContain('English body.');
  await act(async () => click('保存并开始阅读'));
  expect(onSave.mock.calls[0][0].title).toBe('Manual article');
});

it('previews AI classification, reuses edited preview, and retains input on API failure', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: '尚未配置 DeepSeek 密钥' }), { status: 503, headers: { 'Content-Type': 'application/json' } })).mockResolvedValueOnce(new Response(JSON.stringify({ plan: { title: null, source: null, url: null, paragraphs: [{ english: [0], translation: [1], notes: [] }] } }), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', request);
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={async () => {}} />));
  fill(container.querySelector('#import-material')!, 'English sentence.\n已有译文。');
  await act(async () => click('AI 整理并预览'));
  expect(container.textContent).toContain('尚未配置');
  expect(container.querySelector<HTMLTextAreaElement>('#import-material')!.value).toContain('已有译文。');
  await act(async () => click('AI 整理并预览'));
  expect(container.textContent).toContain('DeepSeek 辅助归段');
  expect(container.querySelector<HTMLTextAreaElement>('.preview-paragraph textarea')!.value).toBe('已有译文。');
  fill(container.querySelector('.import-preview input')!, 'Edited AI title');
  click('返回调整');
  await act(async () => click('AI 整理并预览'));
  expect(container.querySelector<HTMLInputElement>('.import-preview input')!.value).toBe('Edited AI title');
  expect(request).toHaveBeenCalledTimes(2);
});

it('cancels pending classification without losing material and can still use local rules', async () => {
  vi.stubGlobal('fetch', vi.fn((_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))));
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={async () => {}} />));
  fill(container.querySelector('#import-material')!, 'English sentence.');
  click('AI 整理并预览');
  expect(container.textContent).toContain('正在整理');
  await act(async () => click('取消整理'));
  expect(container.querySelector<HTMLTextAreaElement>('#import-material')!.value).toBe('English sentence.');
  click('基础整理并预览');
  expect(container.textContent).toContain('基础规则整理');
});

it('previews and edits semantic vocabulary and refuses a source expression absent from the paragraph', async () => {
  const text = 'They claimed the prize. 他们赢得了奖项。这里的 claim 是赢得的意思。';
  const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'They claimed the prize.', translation: '他们赢得了奖项。', notes: [], vocabulary: [{ term: 'claim', expressionInText: 'claimed', explanation: '这里的 claim 是赢得的意思。' }] }], unmatched: [] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ plan }), { headers: { 'Content-Type': 'application/json' } })));
  const onSave = vi.fn().mockResolvedValue(undefined);
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={onSave} />));
  fill(container.querySelector('#import-material')!, text);
  await act(async () => click('AI 整理并预览'));
  const expression = Array.from(container.querySelectorAll('label')).find(l => l.textContent === '正文中的表达')!.querySelector('input')!;
  expect(expression.value).toBe('claimed');
  fill(expression, 'claim');
  await act(async () => click('保存并开始阅读'));
  expect(container.textContent).toContain('正文中的表达必须与该段原文一致');
  expect(onSave).not.toHaveBeenCalled();
  fill(expression, 'claimed');
  await act(async () => click('保存并开始阅读'));
  expect(onSave.mock.calls[0][0].paragraphs[0].structuredVocabulary[0].expressionInText).toBe('claimed');
});

it('keeps preview content after translation failure, then fills missing translations with provenance', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: '翻译服务暂时不可用' }), { status: 502, headers: { 'Content-Type': 'application/json' } })).mockImplementationOnce(async (_url, options) => {
    const input = JSON.parse(options.body);
    return new Response(JSON.stringify({ translations: input.paragraphs.filter((p: { translation: string }) => !p.translation).map((p: { id: string }) => ({ id: p.id, text: '第二段译文。' })) }), { headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', request);
  const onSave = vi.fn().mockResolvedValue(undefined);
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={onSave} />));
  fill(container.querySelector('#import-material')!, '原文：First paragraph.\n译文：已有译文。\n\n原文：Second paragraph.');
  click('基础整理并预览');
  await act(async () => click('补充 AI 翻译'));
  expect(container.textContent).toContain('英文和已有译文仍保留');
  expect(container.querySelector<HTMLTextAreaElement>('.preview-paragraph textarea')!.value).toBe('已有译文。');
  await act(async () => click('补充 AI 翻译'));
  expect(container.textContent).toContain('AI 译文');
  await act(async () => click('保存并开始阅读'));
  const saved = onSave.mock.calls[0][0];
  expect(saved.paragraphs[0].translation).toBe('已有译文。');
  expect(saved.paragraphs[1].translation).toBe('第二段译文。');
  expect(saved.paragraphs[1].translationOrigin).toBe('ai');
});

it('offers a downloadable extension with browser instructions and retains paste drafts when switching', () => {
  const onSave = vi.fn();
  act(() => root.render(<ImportDialog onClose={() => {}} onSave={onSave} />));
  fill(container.querySelector('#import-material')!, 'My article draft');
  click('网页剪藏');
  const download = container.querySelector<HTMLAnchorElement>('a[download]')!;
  expect(download.getAttribute('href')).toBe('/downloads/marginalia-clip.zip');
  expect(download.download).toMatch(/^marginalia-clip-.*\.zip$/);
  expect(container.textContent).toContain('chrome://extensions');
  expect(container.textContent).toContain('不能直接选择 ZIP');
  expect(container.textContent).not.toContain('AI 整理并预览');
  click('Edge'); expect(container.textContent).toContain('edge://extensions');
  click('改用整篇粘贴');
  expect(container.querySelector<HTMLTextAreaElement>('#import-material')!.value).toBe('My article draft');
  expect(onSave).not.toHaveBeenCalled();
});

it.each(['extension','manual'] as const)('attributes received clips to the actual %s path', method => {
  act(() => root.render(<ImportDialog initialMaterial="A little reading. Keep going." onClose={() => {}} onSave={vi.fn()} />));
  if (method === 'manual') {
    click('手动导入'); fill(container.querySelector('input')!, 'Manual article');
    const body=container.querySelector<HTMLElement>('.rich-input')!;
    act(()=>{body.innerHTML='<p>Read one page.</p>';body.dispatchEvent(new Event('input',{bubbles:true}));});
    click('预览文章');
  } else click('基础整理并预览');
  expect(analytics.mock.calls.find(call=>call[0]==='import_started')?.[1].method).toBe(method);
});
