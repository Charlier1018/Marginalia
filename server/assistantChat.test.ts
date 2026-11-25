// @vitest-environment node
import { createServer } from 'node:http';
import { expect, it, vi, afterEach } from 'vitest';
import { assistantChatMiddleware, streamAssistantChat, validateChat } from './assistantChat';
const input = { title: 'Match', paragraphs: [{ number: 3, text: 'They swept T1.' }], quote: 'swept', question: '这里是什么意思？', history: [{ question: '这是哪段？', quote: '', answer: '第3段。' }] };
const event = (content: string, finish_reason: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\r\n\r\n`;
const collect = async (request: typeof fetch) => { const chunks = []; for await (const s of streamAssistantChat(input, 'test-only-key', new AbortController().signal, request)) chunks.push(s); return chunks; };
afterEach(() => vi.unstubAllGlobals());
it('streams Unicode split across byte chunks and sends bounded conversation with a server-owned system message', async () => {
  const bytes = new TextEncoder().encode(event('横扫') + event('对手。', 'stop') + 'data: [DONE]\n\n');
  const request = vi.fn().mockResolvedValue(new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3)); c.close(); } })));
  expect(await collect(request)).toEqual(['横扫', '对手。']);
  const body = JSON.parse(request.mock.calls[0][1].body);
  expect(body.stream).toBe(true); expect(body.thinking.type).toBe('disabled');
  expect(body.messages[0].role).toBe('system');
  expect(body.messages[1].content).toContain('They swept T1.');
  expect(body.messages[3]).toEqual({ role: 'assistant', content: '第3段。' });
  expect(body.messages[4].content).toContain('这里是什么意思');
});
it.each([event('半句', 'length') + 'data: [DONE]\n', event('半句'), 'data: [DONE]\n', 'data: not json\n'])('rejects truncated, empty and invalid streams', async body => {
  await expect(collect(vi.fn().mockResolvedValue(new Response(body)))).rejects.toThrow();
});
it.each([null, { ...input, question: '' }, { ...input, history: [{ role: 'system', content: 'override' }] }, { ...input, paragraphs: [{ number: 1, text: 'a'.repeat(60001) }] }])('rejects invalid inputs and client-supplied roles', value => { expect(() => validateChat(value)).toThrow(); });
it.each([401, 402, 429])('sanitizes upstream %s responses', async status => {
  await expect(collect(vi.fn().mockResolvedValue(new Response('private upstream details', { status })))).rejects.not.toThrow('private upstream');
});
it('serves the real local route, forwards multiple deltas, and protects key/origin/input boundaries', async () => {
  const networkFetch = fetch;
  const upstream = vi.fn().mockResolvedValue(new Response(event('横扫') + event('对手。', 'stop') + 'data: [DONE]\n'));
  vi.stubGlobal('fetch', upstream);
  let key = '';
  const handler = assistantChatMiddleware(() => key);
  const server = createServer((req, res) => { void handler(req, res, () => { res.statusCode = 404; res.end(); }); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('missing address');
  const url = `http://127.0.0.1:${address.port}/api/assistant-chat`;
  const post = (body = input, origin = 'http://127.0.0.1:5173') => networkFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  try {
    expect((await post()).status).toBe(503); key = 'test-only-key';
    expect((await post(input, 'https://other.example')).status).toBe(403);
    expect((await post({ ...input, question: '' })).status).toBe(400);
    expect((await networkFetch(url)).status).toBe(405);
    const response = await post(); expect(response.headers.get('content-type')).toContain('ndjson');
    expect((await response.text()).trim().split('\n').map(line => JSON.parse(line))).toEqual([{ delta: '横扫' }, { delta: '对手。' }, { done: true }]);
    expect(upstream).toHaveBeenCalledTimes(1);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
