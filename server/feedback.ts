import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAllowedOrigin } from './requestOrigin';
import { readJsonBody } from './requestBody';

const categories = ['遇到问题', '功能建议', '其他'];
const maxImageBytes = 5 * 1024 * 1024;
const maxEncodedLength = Math.ceil(maxImageBytes / 3) * 4;
function screenshotAttachment(content: unknown) {
  if (content === undefined) return;
  if (typeof content !== 'string' || content.length > maxEncodedLength) throw new RangeError();
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length > maxImageBytes) throw new RangeError();
  if (bytes.toString('base64') !== content) throw new Error('invalid attachment');
  const header = bytes.subarray(0, 8).toString('hex');
  if (header === '89504e470d0a1a0a') return { filename: 'feedback.png', content };
  if (header.startsWith('ffd8ff')) return { filename: 'feedback.jpg', content };
  throw new Error('invalid attachment');
}
export function validateFeedback(value: unknown) {
  const body = value as Record<string, unknown>;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['category', 'message', 'email', 'screenshot'].includes(key)) ||
    typeof body.category !== 'string' || !categories.includes(body.category) || typeof body.message !== 'string' || body.message.trim().length < 5 || body.message.length > 2000 ||
    typeof body.email !== 'string' || body.email.length > 254 || (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email))) throw new Error('请填写 5—2000 字反馈，并检查回复邮箱。');
  return { category: body.category, message: body.message.trim(), email: body.email, attachment: screenshotAttachment(body.screenshot) };
}
export async function feedback(req: IncomingMessage, res: ServerResponse) {
  const reply = (status: number, error?: string) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(error ? { error } : { ok: true }));
  };
  if (req.method !== 'POST') { reply(405, '仅支持 POST 请求。'); return; }
  if (!isAllowedOrigin(req.headers.origin, process.env.APP_ALLOWED_ORIGINS || '') || !req.headers['content-type']?.startsWith('application/json')) { reply(403, '请求来源未获允许。'); return; }
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) { reply(401, '请先登录后提交反馈。'); return; }
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const mailKey = process.env.FEEDBACK_RESEND_API_KEY, recipient = process.env.FEEDBACK_TO_EMAIL;
  if (!url || !key || !mailKey || !recipient) { reply(503, '反馈服务暂未就绪，请稍后再试。'); return; }
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) } });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user || data.user.is_anonymous) { reply(401, '请先通过邮箱登录后提交反馈。'); return; }
    let body: ReturnType<typeof validateFeedback>;
    try { body = validateFeedback(await readJsonBody(req, maxEncodedLength + 16000)); }
    catch (error) {
      reply(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? '截图最大为 5 MB。' : '请检查反馈内容、邮箱及截图格式（PNG 或 JPG）。');
      return;
    }
    const quota = await client.rpc('consume_feedback_quota');
    if (quota.error || typeof quota.data !== 'boolean') { reply(503, '暂时无法提交反馈，请稍后再试。'); return; }
    if (!quota.data) { reply(429, '请间隔一分钟再提交，每个账号每天最多提交 5 次。'); return; }
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Marginalia <no-reply@auth.marginalia.icu>', to: [recipient], subject: `[Marginalia 用户反馈] ${body.category}`,
        ...(body.attachment ? { attachments: [body.attachment] } : {}),
        ...(body.email ? { reply_to: body.email } : {}),
        text: `反馈类型：${body.category}\n提交时间：${new Date().toISOString()}\n账号标识：${data.user.id}\n回复邮箱：${body.email || '未提供'}\n\n${body.message}` }),
    });
    if (!sent.ok) { reply(502, '反馈邮件未发送成功，请稍后重试。'); return; }
    reply(200);
  } catch { reply(503, '暂时无法确认反馈是否送达，请稍后再试。'); }
}
