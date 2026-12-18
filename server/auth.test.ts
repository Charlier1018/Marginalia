// @vitest-environment node
import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import importArticle from '../api/import-article';
import translateArticle from '../api/translate-article';
import translateSelection from '../api/translate-selection';
import assistantChat from '../api/assistant-chat';

const networkFetch = fetch;
const firstUser = '11111111-1111-4111-8111-111111111111';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['/api/import-article', importArticle], ['/api/translate-article', translateArticle],
  ['/api/translate-selection', translateSelection], ['/api/assistant-chat', assistantChat],
] as const)('protects %s while accepting every verified user with independent quota checks', async (path, handler) => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://auth.example');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-test-key');
  vi.stubEnv('AI_ALLOWED_USER_ID', 'unused-old-owner-setting');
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
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'anonymous-user', is_anonymous: true })));
    expect((await post('anonymous-session-token')).status).toBe(401);
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'other-user' })));
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ allowed: true, retry_after: 0 })));
    expect((await post('other-user-token')).status).toBe(400);
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: firstUser })));
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ allowed: true, retry_after: 0 })));
    // Any verified account reaches payload validation (our deliberately empty body is invalid).
    expect((await post('owner-token')).status).toBe(400);
    expect(upstream).toHaveBeenCalledTimes(6);
    for (const [url, options] of upstream.mock.calls) {
      expect(['https://auth.example/auth/v1/user', 'https://auth.example/rest/v1/rpc/consume_ai_quota']).toContain(String(url));
      expect(new Headers(options.headers).get('Authorization')).toMatch(/^Bearer /);
    }
    expect(new Headers(upstream.mock.calls[3][1].headers).get('Authorization')).toBe('Bearer other-user-token');
    expect(new Headers(upstream.mock.calls[5][1].headers).get('Authorization')).toBe('Bearer owner-token');
    vi.stubEnv('AI_ALLOWED_USER_ID', '');
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ id: firstUser })));
    upstream.mockResolvedValueOnce(new Response(JSON.stringify({ allowed: true, retry_after: 0 })));
    expect((await post('owner-token')).status).toBe(400);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const unconfigured = await post('owner-token');
    expect(unconfigured.status).toBe(503);
    expect((await unconfigured.json()).error).toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
    expect(upstream).toHaveBeenCalledTimes(8);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
