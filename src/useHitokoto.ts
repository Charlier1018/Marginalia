import { useEffect, useRef, useState } from 'react';

export const FALLBACK_QUOTE = '世界和我爱着你。';

export async function fetchHitokoto(): Promise<string> {
  try {
    const response = await fetch('https://v1.hitokoto.cn/', { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return FALLBACK_QUOTE;
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || !('hitokoto' in data) || typeof data.hitokoto !== 'string' || !data.hitokoto.trim()) return FALLBACK_QUOTE;
    const source = 'from' in data && typeof data.from === 'string' ? data.from.trim() : '';
    return data.hitokoto.trim() + (source ? ` —— ${source}` : '');
  } catch { return FALLBACK_QUOTE; }
}

export function useHitokoto(): string {
  const [quote, setQuote] = useState('加载中…');
  const request = useRef<Promise<string> | null>(null);
  useEffect(() => {
    let live = true;
    // Share the pending request across React StrictMode's effect replay.
    request.current ??= fetchHitokoto();
    void request.current.then(value => { if (live) setQuote(value); });
    return () => { live = false; };
  }, []);
  return quote;
}
