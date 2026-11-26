// Run after pnpm build:cloudflare. Uses Wrangler's local runtime, never real AI.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const tools = createRequire(require.resolve('wrangler'));
const { Miniflare, convertV4MiniflareOptions } = tools('miniflare');
let nextCompletion;
let aiCalls = 0;
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true, scriptPath: '.wrangler/dry-run/index.js',
  compatibilityDate: '2026-11-26', compatibilityFlags: ['nodejs_compat'],
  bindings: { VITE_SUPABASE_URL: 'https://auth.example', VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key', AI_ALLOWED_USER_ID: 'owner', DEEPSEEK_API_KEY: 'mock-only', APP_ALLOWED_ORIGINS: 'https://reading.example' },
  outboundService: async request => {
    const url = new URL(request.url);
    if (url.origin === 'https://auth.example' && url.pathname === '/auth/v1/user') return new Response(JSON.stringify({ id: 'owner' }));
    if (url.origin === 'https://auth.example' && url.pathname === '/rest/v1/rpc/consume_ai_quota') return new Response(JSON.stringify({ allowed: true, retry_after: 0 }));
    if (url.origin === 'https://api.deepseek.com' && url.pathname === '/chat/completions' && nextCompletion) {
      const body = nextCompletion; nextCompletion = null; aiCalls++;
      return new Response(body);
    }
    throw new Error('Unexpected outbound request');
  },
}));
const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'Hello.', translation: '', notes: [], vocabulary: [] }], unmatched: [] };
const cases = [
  ['import-article', { text: 'Hello.' }, plan, { plan }],
  ['translate-article', { title: 'Hello', paragraphs: [{ id: 'p1', english: 'Hello.', translation: '' }] }, { translations: [{ id: 'p1', text: '你好。' }] }, { translations: [{ id: 'p1', text: '你好。' }] }],
  ['translate-selection', { title: 'Hello', text: 'Hello.', context: 'Hello.' }, { translation: '你好。' }, { translation: '你好。' }],
  ['assistant-chat', { title: 'Hello', question: '解释', quote: '', paragraphs: [{ number: 1, text: 'Hello.' }], history: [] }],
];
try {
  for (const [route, body, completion, expected] of cases) {
    const upstream = completion ? JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(completion) } }] })
      : 'data: {"choices":[{"delta":{"content":"你好。"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    nextCompletion = upstream;
    const response = await mf.dispatchFetch(`https://reading.example/api/${route}`, { method: 'POST', headers: { Origin: 'https://reading.example', Authorization: 'Bearer test-token', 'Content-Type': 'application/json', Accept: route === 'import-article' ? 'application/x-ndjson' : 'application/json' }, body: JSON.stringify(body) });
    assert.equal(response.status, 200);
    if (route === 'import-article') {
      const events = (await response.text()).trim().split('\n').map(JSON.parse);
      assert.equal(events[0].status, 'processing');
      assert.deepEqual(events.at(-1), expected);
    } else if (expected) assert.deepEqual(await response.json(), expected);
    else {
      assert.match(response.headers.get('content-type'), /ndjson/);
      assert.deepEqual((await response.text()).trim().split('\n').map(JSON.parse), [{ delta: '你好。' }, { done: true }]);
    }
    console.log(`${route}: Worker runtime response verified`);
  }
  assert.equal(aiCalls, 4);
} finally { await mf.dispose(); }
