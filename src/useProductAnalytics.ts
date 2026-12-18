import { useEffect, type RefObject } from 'react';
import { ReadingActivityClock, trackProductEvent } from './productAnalytics';

export function useProductAnalytics(ready: boolean, articleId: string | undefined, root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!ready) return;
    const opened = () => { if (document.documentElement.dataset.welcome !== 'pending' && document.documentElement.dataset.welcome !== 'leaving') trackProductEvent('app_opened'); };
    opened();
    const observer = new MutationObserver(opened);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-welcome'] });
    return () => observer.disconnect();
  }, [ready]);
  useEffect(() => {
    if (!ready || !articleId || !root.current) return;
    const element = root.current;
    const clock = new ReadingActivityClock();
    const available = () => document.visibilityState === 'visible' && document.hasFocus() && document.documentElement.dataset.welcome === 'entered' && !document.querySelector('dialog[open]');
    const tick = () => { if (clock.tick(performance.now(), available())) trackProductEvent('reading_active'); };
    const operation = (event: Event) => { if (event.isTrusted && available()) clock.operate(performance.now()); };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'touchmove'];
    events.forEach(name => element.addEventListener(name, operation, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', tick); window.addEventListener('blur', tick); window.addEventListener('focus', tick);
    const timer = window.setInterval(tick, 1000);
    return () => {
      clearInterval(timer); events.forEach(name => element.removeEventListener(name, operation, true));
      document.removeEventListener('visibilitychange', tick); window.removeEventListener('blur', tick); window.removeEventListener('focus', tick);
    };
  }, [ready, articleId, root]);
}
