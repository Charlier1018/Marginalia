import { createClient } from '@supabase/supabase-js';

export async function consumeAIQuota(url: string, key: string, token: string) {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
  });
  const { data, error } = await client.rpc('consume_ai_quota');
  if (error || !data || typeof data.allowed !== 'boolean' || !Number.isInteger(data.retry_after) || data.retry_after < 0 || (!data.allowed && (!['minute', 'day'].includes(data.limit) || data.retry_after < 1))) {
    throw new Error('Quota check unavailable');
  }
  return data as { allowed: boolean; limit?: 'minute' | 'day'; retry_after: number };
}
