import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_IMPORT_LENGTH, materialLines } from '../src/aiImportPlan';

import { articleImportPrompt } from './articleImportPrompt';
import { validateSemanticPlan } from '../src/semanticImport';
import { translateMissing, translationInput, type TranslationInput } from './translate';
import { selectionInput, translateSelection, type SelectionInput } from './selectionTranslation';
import { readJsonBody } from './requestBody';
import { isAllowedOrigin } from './requestOrigin';

export async function organizeWithDeepSeek(text: string, key: string, request: typeof fetch = fetch, signal?: AbortSignal) {
  const response = await request('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'deepseek-flash', messages: [{ role: 'system', content: articleImportPrompt }, { role: 'user', content: JSON.stringify(materialLines(text).map((text, line) => ({ line, text }))) }], response_format: { type: 'json_object' }, thinking: { type: 'disabled' }, max_tokens: 32768, stream: false }),
    signal: AbortSignal.any([AbortSignal.timeout(90_000), ...(signal ? [signal] : [])]),
  });
  if (!response.ok) {
    const messages: Record<number, string> = { 401: 'DeepSeek 密钥无效，请检查本地配置。', 402: 'DeepSeek 余额不足，请检查账户余额。', 429: 'DeepSeek 请求频繁，请稍后重试。' };
    throw new Error(messages[response.status] || 'DeepSeek 服务暂时不可用，请稍后重试。');
  }
  const result = await response.json();
  const choice = result?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new Error('AI 的整理结果超过单次输出长度，未能完整返回。请分篇导入，或尝试基础整理。当前窗口的原始输入仍保留。');
  if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string' || !choice.message.content.trim()) throw new Error('AI 未返回可用的整理结果。请重新点击“AI 整理并预览”，或使用基础整理。当前窗口的原始输入仍保留。');
  let plan: unknown;
  try { plan = JSON.parse(choice.message.content); } catch { throw new Error('AI 已返回内容，但输出格式损坏，暂时无法打开预览。请重新点击“AI 整理并预览”，或使用基础整理；无需调整文章排版。当前窗口的原始输入仍保留。'); }
  return validateSemanticPlan(plan);
}

export function importMiddleware(getKey: () => string, getOrigins = () => process.env.APP_ALLOWED_ORIGINS || '') {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const translating = req.url?.split('?')[0] === '/api/translate-article';
    const selecting = req.url?.split('?')[0] === '/api/translate-selection';
    if (!selecting && !translating && req.url?.split('?')[0] !== '/api/import-article') { next(); return; }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status: number, error: string) => { res.statusCode = status; res.end(JSON.stringify({ error })); };
    if (req.method !== 'POST') { reply(405, '仅支持 POST 请求。'); return; }
    if (!req.headers['content-type']?.startsWith('application/json') || !isAllowedOrigin(req.headers.origin, getOrigins())) { reply(403, '请求来源未获允许，请从已配置的网站提交请求。'); return; }
    let text: string;
    let translation: TranslationInput | undefined;
    let selection: SelectionInput | undefined;
    try {
      const data = await readJsonBody(req, MAX_IMPORT_LENGTH * 6 + 1000);
      if (selecting) { selection = selectionInput(data); text = ''; }
      else if (translating) { translation = translationInput(data); text = ''; }
      else {
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > MAX_IMPORT_LENGTH) { reply(400, '请提供 1–60,000 个字符的文章材料。'); return; }
      text = data.text;
      }
    } catch (error) { reply(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? '材料过长，请分篇导入。' : '请求格式不正确。'); return; }
    const key = getKey().trim();
    if (!key) { reply(503, '尚未配置 DeepSeek 密钥：本地请在 .env.local 中填写 DEEPSEEK_API_KEY 并重启服务；线上请在部署平台配置服务端环境变量并重新部署。'); return; }
    const controller = new AbortController();
    const disconnected = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close', disconnected);
    const streaming = !selection && !translation && req.headers.accept?.includes('application/x-ndjson');
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    if (streaming) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.write(JSON.stringify({ status: 'processing' }) + '\n');
      heartbeat = setInterval(() => { if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify({ status: 'processing' }) + '\n'); }, 15000);
    }
    try { res.end(JSON.stringify(selection ? { translation: await translateSelection(selection, key, controller.signal) } : translation ? { translations: await translateMissing(translation, key, controller.signal) } : { plan: await organizeWithDeepSeek(text, key, fetch, controller.signal) }) + (streaming ? '\n' : '')); }
    catch (error) {
      const message = error instanceof Error && error.name === 'TimeoutError' ? 'DeepSeek 整理超时，请重试或缩短材料。' : error instanceof Error && !/fetch|network|socket/i.test(error.message) ? error.message : '无法连接 DeepSeek，请检查网络后重试。';
      if (!res.destroyed) { if (streaming) res.end(JSON.stringify({ error: message }) + '\n'); else reply(502, message); }
    }
    finally { if (heartbeat) clearInterval(heartbeat); res.off('close', disconnected); }
  };
}
