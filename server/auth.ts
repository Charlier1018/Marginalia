import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAllowedOrigin } from './requestOrigin';
import { consumeAIQuota } from './quota';

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export function protectAI(handler: Handler, getOrigins = () => process.env.APP_ALLOWED_ORIGINS || '') {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const reply = (status: number, error: string) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error }));
    };
    if (req.method !== 'POST') { reply(405, '仅支持 POST 请求。'); return; }
    if (!isAllowedOrigin(req.headers.origin, getOrigins())) { reply(403, '请求来源未获允许。'); return; }
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const owner = process.env.AI_ALLOWED_USER_ID;
    if (!url || !key || !owner) { reply(503, 'AI 登录权限尚未配置，请联系网站管理员。'); return; }
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) { reply(401, '请先登录后使用 AI。'); return; }
    try {
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) } });
      const { data, error } = await client.auth.getUser(token);
      if (error || !data.user) { reply(401, '登录已失效，请重新登录。'); return; }
      if (data.user.id !== owner) { reply(403, '测试阶段仅网站所有者可使用 AI。'); return; }
    } catch { reply(503, '暂时无法验证登录状态，请稍后重试。'); return; }
    try {
      const quota = await consumeAIQuota(url, key, token);
      if (!quota.allowed) {
        res.setHeader('Retry-After', String(quota.retry_after));
        reply(429, quota.limit === 'day' ? '今日 AI 请求已达 50 次，请在北京时间明天零点后再试。' : 'AI 请求频繁，每分钟最多 5 次，请稍后重试。');
        return;
      }
    } catch { reply(503, '暂时无法检查 AI 额度，请稍后重试。'); return; }
    await handler(req, res);
  };
}
