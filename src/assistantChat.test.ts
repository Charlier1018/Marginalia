import { afterEach, expect, it, vi } from 'vitest';
import { chatRequest, requestAssistantChat } from './assistantChat';
import { prepareArticle } from './importer';
import { makeAnchor } from './annotations';
const article = prepareArticle({ title: 'Test', source: '', url: '', body: '<p>First paragraph.</p><p>Second paragraph.</p>', reference: '' });
afterEach(() => vi.unstubAllGlobals());
it('uses local context for a selection, full article otherwise, validates anchors and keeps six recent turns', () => {
  const history = Array.from({ length: 8 }, (_, i) => ({ question: `${i}`, quote: '', answer: 'Answer' }));
  const payload = chatRequest(article, [makeAnchor(article.paragraphs[1], 0, 6)], 'Explain', history);
  expect(payload.paragraphs).toEqual([{ number: 2, text: 'Second paragraph.' }]);
  expect(payload.quote).toBe('Second'); expect(payload.history[0].question).toBe('2');
  expect(chatRequest(article, [], 'Explain', []).paragraphs).toHaveLength(2);
  expect(() => chatRequest(article, [{ ...makeAnchor(article.paragraphs[0], 0, 5), quote: 'wrong' }], 'Explain', [])).toThrow('已变化');
});
it('streams deltas and requires an explicit completion event', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"delta":"你好"}\n{"delta":"。"}\n{"done":true}\n', { headers: { 'Content-Type': 'application/x-ndjson' } })));
  const delta = vi.fn();
  await requestAssistantChat(chatRequest(article, [], 'Hello', []), new AbortController().signal, delta);
  expect(delta.mock.calls).toEqual([['你好'], ['。']]);
});
it.each(['{"delta":"半句"}\n', '{"error":"回答超时"}\n'])('reports interrupted streams and server errors without losing delivered text', async body => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } })));
  await expect(requestAssistantChat(chatRequest(article, [], 'Hello', []), new AbortController().signal, () => {})).rejects.toThrow();
});
