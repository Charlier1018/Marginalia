import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { feedback, validateFeedback } from './feedback';
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }) }));
const fetchMail = vi.fn();
const body = { category: '遇到问题', message: '测试反馈内容，不是实际邮件', email: '' };
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMail);
  for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'FEEDBACK_RESEND_API_KEY', 'FEEDBACK_TO_EMAIL']) vi.stubEnv(name, 'test-only');
  vi.stubEnv('APP_ALLOWED_ORIGINS', 'https://marginalia.icu');
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-id', email: 'private@example.com' } }, error: null });
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  fetchMail.mockResolvedValue({ ok: true });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });
async function post(value: unknown = body, headers: Record<string, string> = {}) {
  const res = { writeHead: vi.fn(), end: vi.fn() };
  await feedback({ method: 'POST', headers: { origin: 'https://marginalia.icu', 'content-type': 'application/json', authorization: 'Bearer test-token', ...headers }, body: value } as unknown as IncomingMessage, res as unknown as ServerResponse);
  return { status: res.writeHead.mock.calls[0][0], body: JSON.parse(res.end.mock.calls[0][0]) };
}
it('rejects oversized, short, unknown fields and invalid reply email', () => {
  for (const patch of [{ message: 'a' }, { message: 'a'.repeat(2001) }, { email: 'a@b.com\r\nBcc:evil' }, { category: 'bad' }, { to: 'evil@example.com' }]) expect(() => validateFeedback({ ...body, ...patch })).toThrow();
});
it('blocks foreign origins, missing tokens, expired and anonymous sessions without sending mail', async () => {
  expect((await post(body, { origin: 'https://evil.example' })).status).toBe(403);
  expect((await post(body, { authorization: '' })).status).toBe(401);
  mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: {} });
  expect((await post()).status).toBe(401);
  mocks.getUser.mockResolvedValueOnce({ data: { user: { is_anonymous: true } } });
  expect((await post()).status).toBe(401);
  expect(fetchMail).not.toHaveBeenCalled();
});
it('uses independent durable quota and fails closed when it is unavailable or exceeded', async () => {
  mocks.rpc.mockResolvedValueOnce({ error: {} }); expect((await post()).status).toBe(503);
  mocks.rpc.mockResolvedValueOnce({ data: false }); expect((await post()).status).toBe(429);
  expect(mocks.rpc).toHaveBeenCalledWith('consume_feedback_quota'); expect(fetchMail).not.toHaveBeenCalled();
});
it('uses server recipient and optional reply email without disclosing account email', async () => {
  expect((await post({ ...body, email: 'reply@example.com' })).status).toBe(200);
  const payload = JSON.parse(fetchMail.mock.calls[0][1].body);
  expect(payload.to).toEqual(['test-only']); expect(payload.reply_to).toBe('reply@example.com');
  expect(payload.text).not.toContain('private@example.com'); expect(payload.text).toContain(body.message);
});
it('reports missing configuration and mail failure without reporting success', async () => {
  vi.stubEnv('FEEDBACK_RESEND_API_KEY', ''); expect((await post()).status).toBe(503);
  vi.stubEnv('FEEDBACK_RESEND_API_KEY', 'test-only'); fetchMail.mockResolvedValueOnce({ ok: false }); expect((await post()).status).toBe(502);
  fetchMail.mockRejectedValueOnce(new Error('private provider detail')); const result = await post(); expect(result.status).toBe(503); expect(result.body.error).not.toContain('private');
});

it('attaches a pasted PNG with a server-generated filename', async () => {
  const screenshot = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJuUAAAAASUVORK5CYII=';
  expect((await post({ ...body, screenshot })).status).toBe(200);
  expect(JSON.parse(fetchMail.mock.calls[0][1].body).attachments).toEqual([{ filename: 'feedback.png', content: screenshot }]);
});
it('rejects non-image and oversized attachments before consuming quota', async () => {
  expect((await post({ ...body, screenshot: 'Zm9v' })).status).toBe(400);
  expect((await post({ ...body, screenshot: 'A'.repeat(6990512) })).status).toBe(413);
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(fetchMail).not.toHaveBeenCalled();
});
