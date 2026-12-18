export type ProductEventName = 'app_opened' | 'import_started' | 'import_saved' | 'reading_active' | 'annotation_saved' | 'collection_saved';
export type ImportMethod = 'paste' | 'manual' | 'extension';
export interface ProductEvent {
  id: string; visitor_id: string; session_id: string; name: ProductEventName;
  occurred_at: string; is_test: boolean; import_id?: string; method?: ImportMethod;
}
const prefix = 'marginalia:analytics:';
export class ProductAnalytics {
  constructor(private enabled: boolean, private request: typeof fetch = (...args) => fetch(...args)) {}
  track(name: ProductEventName, details: { import_id?: string; method?: ImportMethod } = {}) {
    if (!this.enabled) return;
    try {
      const mode = localStorage.getItem(prefix + 'mode');
      if (mode === 'off') return;
      const identify = (storage: Storage, key: string) => {
        let id = storage.getItem(prefix + key);
        if (!id) { id = crypto.randomUUID(); storage.setItem(prefix + key, id); }
        return id;
      };
      const visitor = identify(localStorage, 'visitor');
      const session = identify(sessionStorage, 'session');
      if (name === 'app_opened' && sessionStorage.getItem(prefix + 'opened') === session) return;
      const event: ProductEvent = {
        id: crypto.randomUUID(), visitor_id: visitor, session_id: session, name,
        occurred_at: new Date().toISOString(), is_test: mode === 'test' || window.location.hostname !== 'marginalia.icu',
        ...(details.import_id ? { import_id: details.import_id } : {}),
        ...(details.method ? { method: details.method } : {}),
      };
      if (name === 'app_opened') sessionStorage.setItem(prefix + 'opened', session);
      if (mode === 'test') console.info('[product-analytics]', event);
      void this.send(event);
    } catch { /* Analytics cannot block reading when storage is unavailable. */ }
  }
  private async send(event: ProductEvent, retry = true): Promise<void> {
    try { if (localStorage.getItem(prefix + 'mode') === 'off') return; } catch { return; }
    try {
      const response = await this.request('/api/product-events', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event), keepalive: true, signal: AbortSignal.timeout(5000),
      });
      if (response.status >= 500 && retry) window.setTimeout(() => void this.send(event, false), 2000);
    } catch { if (retry) window.setTimeout(() => void this.send(event, false), 2000); }
  }
}
const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env;
const analytics = new ProductAnalytics(env.VITE_PRODUCT_ANALYTICS_ENABLED === 'true');
export const trackProductEvent = (name: ProductEventName, details?: { import_id?: string; method?: ImportMethod }) => analytics.track(name, details);

// Time starts after an interaction. Hidden, unfocused, idle and suspended periods do not count.
export class ReadingActivityClock {
  private elapsed = 0;
  private previous: number | null = null;
  private interaction: number | null = null;
  private available = false;
  private reported = false;
  operate(now: number) { if (this.interaction === null) this.previous = now; this.interaction = now; }
  tick(now: number, available: boolean) {
    const delta = this.previous === null ? 0 : now - this.previous;
    if (available && this.available && this.interaction !== null && now - this.interaction <= 60000 && delta > 0 && delta <= 5000) this.elapsed += delta;
    this.previous = now; this.available = available;
    if (!this.reported && this.elapsed >= 30000) { this.reported = true; return true; }
    return false;
  }
}
