import { createClient } from '@supabase/supabase-js';

const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env;
export const authClient = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY)
  : null;

export async function aiFetch(url: string, options: RequestInit) {
  if (!authClient) return fetch(url, options);
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session) throw new Error('请先通过左下角的“未登录”登录。');
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${data.session.access_token}`);
  return fetch(url, { ...options, headers });
}
