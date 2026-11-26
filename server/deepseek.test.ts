// @vitest-environment node
import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { importMiddleware, organizeWithDeepSeek } from './deepseek';

const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'English sentence.', translation: '', notes: [], vocabulary: [] }], unmatched: [] };
const completion = (content = JSON.stringify(plan), finish_reason = 'stop') => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content } }] }));
afterEach(() => vi.unstubAllGlobals());

it.each([true, false])('sends an initial status before DeepSeek finishes and preserves final result/error (%s)', async success => {
  const networkFetch = fetch;
  let complete!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; })));
  const handler = importMiddleware(() => 'test-key');
  const server = createServer((req, res) => { void handler(req, res, () => res.end()); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing address');
  try {
    const response = await networkFetch(`http://127.0.0.1:${address.port}/api/import-article`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify({ text: 'English sentence.' }) });
    expect(response.headers.get('content-type')).toContain('ndjson');
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('processing');
    complete(success ? completion() : new Response('private upstream', { status: 402 }));
    let remaining = '';
    while (true) { const { done, value } = await reader.read(); if (done) break; remaining += new TextDecoder().decode(value); }
    expect(JSON.parse(remaining)).toEqual(success ? { plan } : { error: 'DeepSeek 余额不足，请检查账户余额。' });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
it('uses the server key, JSON mode and numbered lines to classify the source', async () => {
  const request = vi.fn().mockResolvedValue(completion());
  expect(await organizeWithDeepSeek('English sentence.', 'test-only-key', request)).toEqual(plan);
  const [url, options] = request.mock.calls[0];
  expect(url).toBe('https://api.deepseek.com/chat/completions');
  expect(options.headers.Authorization).toBe('Bearer test-only-key');
  const body = JSON.parse(options.body);
  expect(body.response_format.type).toBe('json_object');
  expect(body.thinking.type).toBe('disabled');
  expect(JSON.parse(body.messages[1].content)).toEqual([{ line: 0, text: 'English sentence.' }]);
});
it.each([[401, '密钥无效'], [402, '余额不足'], [429, '请求频繁'], [500, '暂时不可用']])('reports upstream status %s without exposing its body', async (status, message) => {
  await expect(organizeWithDeepSeek('English.', 'test-only-key', vi.fn().mockResolvedValue(new Response('private upstream body', { status: Number(status) })))).rejects.toThrow(String(message));
});
it.each([completion(' '), completion('{}', 'length'), completion('not json'), completion(JSON.stringify({ ...plan, paragraphs: [{ english: [999], translation: [], notes: [] }] }))])('rejects blank, truncated or invalid output', async response => {
  await expect(organizeWithDeepSeek('English.', 'test-only-key', vi.fn().mockResolvedValue(response))).rejects.toThrow();
});
it('distinguishes malformed output from output-length limits without echoing raw content', async () => {
  await expect(organizeWithDeepSeek('English.', 'test-only-key', vi.fn().mockResolvedValue(completion('private malformed text')))).rejects.toThrow('输出格式损坏');
  await expect(organizeWithDeepSeek('English.', 'test-only-key', vi.fn().mockResolvedValue(completion('{}', 'length')))).rejects.toThrow('超过单次输出长度');
});
it('serves actionable missing-key errors locally and rejects cross-origin or malformed requests', async () => {
  const handler = importMiddleware(() => '');
  const server = createServer((req, res) => { void handler(req, res, () => { res.statusCode = 404; res.end(); }); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing server address');
  const url = `http://127.0.0.1:${address.port}/api/import-article`;
  try {
    const post = (body: string, origin = 'http://127.0.0.1:5173') => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body });
    const missing = await post(JSON.stringify({ text: 'English.' }));
    expect(missing.status).toBe(503);
    expect((await missing.json()).error).toContain('.env.local');
    expect((await post('{}')).status).toBe(400);
    expect((await post(JSON.stringify({ text: 'English.' }), 'https://other.example')).status).toBe(403);
    expect((await fetch(url)).status).toBe(405);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
