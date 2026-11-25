// @vitest-environment node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import importArticle from '../api/import-article';
import translateArticle from '../api/translate-article';
import translateSelection from '../api/translate-selection';
import assistantChat from '../api/assistant-chat';

// Identity enforcement is tested separately; this suite checks AI payload contracts.
vi.mock('../server/auth', () => ({ protectAI: (handler: unknown) => handler }));
const networkFetch = fetch;
const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'Hello.', translation: '', notes: [], vocabulary: [] }], unmatched: [] };
const routes = [
  { path: '/api/import-article', handler: importArticle, body: { text: 'Hello.' }, upstream: plan, result: { plan } },
  { path: '/api/translate-article', handler: translateArticle, body: { title: 'Hello', paragraphs: [{ id: 'p1', english: 'Hello.', translation: '' }] }, upstream: { translations: [{ id: 'p1', text: '你好。' }] }, result: { translations: [{ id: 'p1', text: '你好。' }] } },
  { path: '/api/translate-selection', handler: translateSelection, body: { title: 'Hello', text: 'Hello.', context: 'Hello.' }, upstream: { translation: '你好。' }, result: { translation: '你好。' } },
  { path: '/api/assistant-chat', handler: assistantChat, body: { title: 'Hello', paragraphs: [{ number: 1, text: 'Hello.' }], quote: '', question: '什么意思？', history: [] } },
];
const chatResponse = 'data: {"choices":[{"delta":{"content":"你好。"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';

async function serve(handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>, run: (url: string) => Promise<void>) {
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing server address');
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([false, true])('serves all four function entries with parsed body = %s, preserving response contracts', async parsed => {
  vi.stubEnv('DEEPSEEK_API_KEY', 'server-only-test-key');
  vi.stubEnv('APP_ALLOWED_ORIGINS', 'https://reader.example');
  const upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);
  for (const route of routes) {
    upstream.mockResolvedValueOnce(new Response(route.upstream ? JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(route.upstream) } }] }) : chatResponse));
    await serve(async (req, res) => {
      if (parsed) {
        let body = '';
        for await (const chunk of req) body += chunk;
        Object.assign(req, { body: JSON.parse(body) });
      }
      await route.handler(req, res);
    }, async base => {
      const response = await networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://reader.example' }, body: JSON.stringify(route.body) });
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      if (route.result) expect(await response.json()).toEqual(route.result);
      else {
        expect(response.headers.get('content-type')).toContain('ndjson');
        expect((await response.text()).trim().split('\n').map(line => JSON.parse(line))).toEqual([{ delta: '你好。' }, { done: true }]);
      }
    });
  }
  expect(upstream).toHaveBeenCalledTimes(4);
  for (const [, options] of upstream.mock.calls) expect(options.headers.Authorization).toBe('Bearer server-only-test-key');
});

it('all function entries reject missing keys, wrong methods and foreign origins without contacting DeepSeek', async () => {
  vi.stubEnv('DEEPSEEK_API_KEY', '');
  const upstream = vi.fn(); vi.stubGlobal('fetch', upstream);
  for (const route of routes) await serve(route.handler, async base => {
    const post = (origin = 'http://127.0.0.1:5173') => networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(route.body) });
    const response = await post();
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain('线上');
    expect((await networkFetch(base + route.path)).status).toBe(405);
    expect((await post('https://other.example')).status).toBe(403);
  });
  expect(upstream).not.toHaveBeenCalled();
});

it('keeps body limits and malformed JSON handling for parsed requests', async () => {
  for (const route of routes) {
    await serve(async (req, res) => { Object.assign(req, { body: { text: 'a'.repeat(400000) } }); await route.handler(req, res); }, async base => {
      expect((await networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, body: '{}' })).status).toBe(413);
    });
    await serve(async (req, res) => { Object.defineProperty(req, 'body', { get() { throw new SyntaxError('Invalid JSON'); } }); await route.handler(req, res); }, async base => {
      expect((await networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' }, body: '{' })).status).toBe(400);
    });
  }
});

it('all four entries reject missing, null, HTTP and lookalike origins even with spoofed host headers', async () => {
  vi.stubEnv('APP_ALLOWED_ORIGINS', 'https://reader.example');
  vi.stubEnv('DEEPSEEK_API_KEY', 'server-only-test-key');
  const upstream = vi.fn(); vi.stubGlobal('fetch', upstream);
  for (const route of routes) await serve(route.handler, async base => {
    for (const origin of [undefined, 'null', 'http://reader.example', 'https://reader.example.evil.test', 'https://reader.example:8443', 'https://preview.example']) {
      const response = await networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Host: 'reader.example', 'X-Forwarded-Host': 'reader.example', 'X-Forwarded-Proto': 'https', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(route.body) });
      expect(response.status).toBe(403);
    }
    vi.stubEnv('APP_ALLOWED_ORIGINS', '');
    expect((await networkFetch(base + route.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://reader.example' }, body: JSON.stringify(route.body) })).status).toBe(403);
    vi.stubEnv('APP_ALLOWED_ORIGINS', 'https://reader.example');
  });
  expect(upstream).not.toHaveBeenCalled();
});
