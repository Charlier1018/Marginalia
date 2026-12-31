import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import type { ProgressDB } from './accountProgress';
import { db as guestDB } from './db';
import { ActivityClock } from './activityClock';
import type { ActivityInterval, JourneyConfig } from './journey';

export function useJourney(db: ProgressDB = guestDB) {
  const [config, setConfig] = useState<JourneyConfig>();
  const [intervals, setIntervals] = useState<ActivityInterval[]>([]);
  const [error, setError] = useState('');
  const [tracking, setTracking] = useState(false);
  useEffect(() => {
    let disposed = false;
    db.transaction('rw', db.meta, async () => {
      const saved = await db.meta.get('journey');
      const value: JourneyConfig = saved ? JSON.parse(saved.value) : { startedAt: Date.now(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, version: 1 };
      if (!saved) await db.meta.put({ key: 'journey', value: JSON.stringify(value) });
      if (!disposed) setConfig(value);
    }).catch(() => { if (!disposed) setError('无法保存学习记录，请检查浏览器存储权限。'); });
    const settings = liveQuery(() => db.meta.get('journey')).subscribe(row => {
      if (row && !disposed) setConfig(old => {
        const next: JourneyConfig = JSON.parse(row.value);
        return old?.startedAt === next.startedAt && old.timeZone === next.timeZone ? old : next;
      });
    });
    const subscription = liveQuery(() => db.activity.toArray()).subscribe({ next: setIntervals, error: () => setError('学习记录暂时无法读取，请刷新重试。') });
    return () => { disposed = true; settings.unsubscribe(); subscription.unsubscribe(); };
  }, [db]);
  useEffect(() => {
    if (!config) return;
    const available = () => document.documentElement.dataset.welcome !== 'pending' && document.visibilityState === 'visible' && document.hasFocus();
    const clock = new ActivityClock((start, end) => {
      void db.activity.add({ id: crypto.randomUUID(), start, end }).catch(() => setError('学习记录保存失败，统计可能不完整，请刷新重试。'));
    }, Date.now(), performance.now());
    function stop() { clock.stop(Date.now(), performance.now()); setTracking(false); }
    function operation(event: Event) {
      if (!event.isTrusted || !available()) return;
      clock.operation(Date.now(), performance.now()); setTracking(clock.active);
    }
    function tick() { clock.tick(Date.now(), performance.now(), available()); setTracking(clock.active); }
    const events = ['pointerdown', 'keydown', 'touchstart', 'touchmove', 'wheel'];
    events.forEach(name => window.addEventListener(name, operation, { capture: true, passive: true }));
    const visibility = () => { if (!available()) stop(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', stop); window.addEventListener('pagehide', stop);
    const timer = window.setInterval(tick, 15000);
    return () => {
      stop(); clearInterval(timer);
      events.forEach(name => window.removeEventListener(name, operation, true));
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', stop); window.removeEventListener('pagehide', stop);
    };
  }, [config, db]);
  return { config, intervals, error, tracking };
}
