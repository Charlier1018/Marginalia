// @vitest-environment node
import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import importArticle from '../api/import-article';
import translateArticle from '../api/translate-article';
import translateSelection from '../api/translate-selection';
import assistantChat from '../api/assistant-chat';

const networkFetch = fetch;
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['/api/import-article', importArticle], ['/api/translate-article', translateArticle],
  ['/api/translate-selection', translateSelection], ['/api/assistant-chat', assistantChat],
] as const)('checks shared quotas before dispatching %s', async (path, handler) => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://auth.example');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key');
  vi.stubEnv('AI_ALLOWED_USER_ID', 'owner');
  const upstream = vi.fn(); vi.stubGlobal('fetch', upstream);
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing address');
  const post = () => networkFetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' }, body: '{}' });
  try {
    for (const [quota, status, retry] of [
      [{ allowed: false, limit: 'minute', retry_after: 35 }, 429, '35'],
      [{ allowed: false, limit: 'day', retry_after: 3600 }, 429, '3600'],
      [null, 503, null], [{ allowed: false, retry_after: 0 }, 503, null],
    ] as const) {
      upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'owner' })));
      upstream.mockResolvedValueOnce(new Response(JSON.stringify(quota)));
      const response = await post();
      expect(response.status).toBe(status);
      expect(response.headers.get('Retry-After')).toBe(retry);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'owner' })));
    upstream.mockResolvedValueOnce(new Response('{"message":"missing function"}', { status: 404 }));
    expect((await post()).status).toBe(503);
    expect(upstream).toHaveBeenCalledTimes(10);
    for (let i = 1; i < upstream.mock.calls.length; i += 2) {
      const [url, options] = upstream.mock.calls[i];
      expect(String(url)).toBe('https://auth.example/rest/v1/rpc/consume_ai_quota');
      expect(new Headers(options.headers).get('Authorization')).toBe('Bearer owner-token');
    }
    expect(upstream.mock.calls.some(([url]) => String(url).includes('deepseek'))).toBe(false);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
