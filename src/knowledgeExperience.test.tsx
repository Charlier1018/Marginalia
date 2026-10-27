import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import KnowledgeWorkspace from './KnowledgeWorkspace';
import { db, loadArticles, saveAnnotations } from './db';
import { makeAnchor, newAnnotation } from './annotations';
import { sampleArticle } from './sample';

let root: Root, host: HTMLDivElement;
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn() });
  await db.open(); await loadArticles(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await db.delete(); });
const pause = () => new Promise(resolve => setTimeout(resolve, 35));
async function until(check: () => boolean) {
  for (let i = 0; i < 60; i++) { await act(async () => { await pause(); }); if (check()) return; }
  expect(check()).toBe(true);
}
async function click(text: string) { await act(async () => { Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.includes(text))!.click(); await pause(); }); }
async function fill(selector: string, value: string) {
  await act(async () => { const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
}
it('organizes source explanations and personal notes without including plain highlights', async () => {
  const anchors = [makeAnchor(sampleArticle.paragraphs[0], 0, 5)];
  await saveAnnotations(sampleArticle.id, [newAnnotation(sampleArticle.id, 'note', anchors, '个人理解'), newAnnotation(sampleArticle.id, 'highlight', anchors)]);
  await act(async () => { root.render(<KnowledgeWorkspace article={sampleArticle} onRead={vi.fn()} onLibrary={vi.fn()} />); });
  await act(async () => { await pause(); });
  expect(host.querySelectorAll('.organized-note')).toHaveLength(22);
  expect(host.querySelector('.knowledge-list-meta')?.textContent).toContain('21 条原文讲解 · 1 条个人批注');
  await click('未收藏'); await click('确认收藏'); expect(host.querySelector('[role=alert]')?.textContent).toBe('请填写核心释义。');
  await act(async () => { const inputs = host.querySelectorAll<HTMLInputElement>('.collection-dialog input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inputs[1], '核心释义'); inputs[1].dispatchEvent(new Event('input', { bubbles: true })); });
  await click('确认收藏'); await until(() => host.querySelector('.collection-star')?.getAttribute('aria-pressed') === 'true'); expect(await db.knowledge.count()).toBe(1);
  await click('编辑批注'); await fill('textarea', '修订理解'); await click('保存批注'); await until(() => !host.querySelector('dialog') && host.textContent?.includes('修订理解') === true); expect((await db.knowledge.toArray())[0].meaning).toBe('核心释义');
  await click('已收藏'); await until(() => host.querySelector('.collection-star')?.getAttribute('aria-pressed') === 'false'); expect(await db.knowledge.count()).toBe(0); expect(await db.annotations.count()).toBe(2);
});

it('collects, edits and uncollects automatic entries without generating personal notes', async () => {
  await act(async () => root.render(<KnowledgeWorkspace article={sampleArticle} onRead={vi.fn()} onLibrary={vi.fn()} />));
  await act(async () => { await pause(); });
  expect(host.querySelectorAll('.organized-note')).toHaveLength(21);
  await click('未收藏'); await click('确认收藏');
  expect(host.querySelector('[role=alert]')?.textContent).toBe('请填写核心释义。');
  await fill('input[placeholder="用自己的话，留下一条简明释义"]', '抛弃；不再使用');
  await click('确认收藏');
  await until(() => host.querySelector('.collection-star')?.getAttribute('aria-pressed') === 'true');
  expect(host.querySelector('.collection-star')?.getAttribute('aria-pressed')).toBe('true');
  expect(await db.annotations.count()).toBe(0);
  expect((await db.occurrences.toArray())[0].reference).toBeDefined();
  await click('编辑讲解'); await fill('textarea', '从整理页修改的词条解释'); await click('保存讲解');
  await until(() => host.querySelector('.personal-note')?.textContent === '从整理页修改的词条解释');
  expect(host.querySelector('.personal-note')?.textContent).toBe('从整理页修改的词条解释');
  expect((await db.knowledge.toArray())[0].meaning).toBe('抛弃；不再使用');
  await act(async () => root.render(<KnowledgeWorkspace onRead={vi.fn()} onLibrary={vi.fn()} />));
  expect(host.textContent).toContain('从整理页修改的词条解释');
  await click('编辑讲解'); await fill('textarea', '从知识库修改的解释'); await click('保存讲解');
  await until(() => host.textContent?.includes('从知识库修改的解释') === true && !host.querySelector('dialog'));
  expect(host.textContent).toContain('从知识库修改的解释');
  expect((await db.knowledge.toArray())[0].meaning).toBe('抛弃；不再使用');
  await click('已收藏'); expect(await db.knowledge.count()).toBe(0); expect(await db.annotations.count()).toBe(0);
  await act(async () => root.render(<KnowledgeWorkspace article={sampleArticle} onRead={vi.fn()} onLibrary={vi.fn()} />));
  expect(host.querySelectorAll('.organized-note')).toHaveLength(21);
  expect(host.querySelector('.personal-note')?.textContent).toBe('从知识库修改的解释');
});
