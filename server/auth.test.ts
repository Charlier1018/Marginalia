// @vitest-environment node
import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import importArticle from '../api/import-article';
import translateArticle from '../api/translate-article';
import translateSelection from '../api/translate-selection';
import assistantChat from '../api/assistant-chat';

const networkFetch = fetch;
const owner = '67269daa-0141-40b8-b2c4-e37abe4d6fe9';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['/api/import-article', importArticle], ['/api/translate-article', translateArticle],
  ['/api/translate-selection', translateSelection], ['/api/assistant-chat', assistantChat],
] as const)('protects %s against absent, forged and other-user credentials', async (path, handler) => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://auth.example');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-test-key');
  vi.stubEnv('AI_ALLOWED_USER_ID', owner);
  const upstream = vi.fn(); vi.stubGlobal('fetch', upstream);
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing address');
  const post = (token?: string) => networkFetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: '{}' });
  try {
    expect((await post()).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'invalid JWT' }), { status: 401 }));
    expect((await post('forged-token')).status).toBe(401);
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'other-user' })));
    expect((await post('other-user-token')).status).toBe(403);
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: owner })));
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ allowed: true, retry_after: 0 })));
    // A verified owner reaches payload validation (our deliberately empty body is invalid).
    expect((await post('owner-token')).status).toBe(400);
    expect(upstream).toHaveBeenCalledTimes(4);
    for (const [url, options] of upstream.mock.calls) {
      expect(['https://auth.example/auth/v1/user', 'https://auth.example/rest/v1/rpc/consume_ai_quota']).toContain(String(url));
      expect(new Headers(options.headers).get('Authorization')).toMatch(/^Bearer /);
    }
    vi.stubEnv('AI_ALLOWED_USER_ID', '');
    expect((await post('owner-token')).status).toBe(503);
    expect(upstream).toHaveBeenCalledTimes(4);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
