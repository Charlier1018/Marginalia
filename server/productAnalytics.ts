import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAllowedOrigin } from './requestOrigin';
import { readJsonBody } from './requestBody';
import type { ProductEvent } from '../src/productAnalytics';

const names = ['app_opened', 'import_started', 'import_saved', 'reading_active', 'annotation_saved', 'collection_saved'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateProductEvent(value: unknown, now = Date.now()): ProductEvent {
  const p = value as ProductEvent;
  const keys = ['id', 'visitor_id', 'session_id', 'name', 'occurred_at', 'is_test', 'import_id', 'method'];
  if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some(k => !keys.includes(k)) ||
    ![p.id, p.visitor_id, p.session_id].every(v => typeof v === 'string' && uuid.test(v)) ||
    !names.includes(p.name) || typeof p.is_test !== 'boolean' || typeof p.occurred_at !== 'string' ||
    !Number.isFinite(Date.parse(p.occurred_at)) || Date.parse(p.occurred_at) > now + 300000 || Date.parse(p.occurred_at) < now - 86400000) throw new Error('Invalid analytics event');
  const importing = p.name === 'import_started' || p.name === 'import_saved';
  if (importing ? typeof p.import_id !== 'string' || !uuid.test(p.import_id) || !['paste', 'manual', 'extension'].includes(p.method || '') : p.import_id !== undefined || p.method !== undefined) throw new Error('Invalid import context');
  return p;
}
export async function productEvents(req: IncomingMessage, res: ServerResponse) {
  const reply = (status: number, body?: object) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body ? JSON.stringify(body) : undefined);
  };
  if (req.method !== 'POST') { reply(405); return; }
  if (!isAllowedOrigin(req.headers.origin, process.env.APP_ALLOWED_ORIGINS || '') || !req.headers['content-type']?.startsWith('application/json')) { reply(403); return; }
  if (process.env.PRODUCT_ANALYTICS_ENABLED !== 'true') { reply(204); return; }
  let event: ProductEvent;
  try { event = validateProductEvent(await readJsonBody(req, 2048)); }
  catch (error) { reply(error instanceof RangeError ? 413 : 400); return; }
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.ANALYTICS_SUPABASE_SECRET_KEY;
  if (!url || !key) { reply(503, { error: 'Analytics unavailable' }); return; }
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }) } });
    const { data, error } = await client.rpc('record_product_event', {
      p_event: { ...event, is_test: event.is_test || req.headers.origin !== 'https://marginalia.icu' },
    });
    if (error || !['inserted', 'duplicate', 'limited'].includes(data)) { reply(503, { error: 'Analytics unavailable' }); return; }
    reply(data === 'limited' ? 429 : 204);
  } catch { reply(503, { error: 'Analytics unavailable' }); }
}
