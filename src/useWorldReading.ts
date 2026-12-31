import type { ProgressDB } from './accountProgress';
import { useEffect } from 'react';
import { changeWorld, credit } from './world';

export function useWorldReading(reading: boolean, notify: (message: string) => void, progress?: ProgressDB) {
  useEffect(() => {
    if (!reading) return;
    let start: number | null = null;
    function flush() {
      const end = Date.now();
      if (start !== null && end > start && end - start <= 30000) {
        const from = start;
        void changeWorld(w => credit(w, from, end), progress).then(n => {
          if (n) notify(`露珠 +${n}`);
        }).catch(() => notify('休闲空间的阅读进度保存失败'));
      }
      start = null;
    }
    function update() {
      flush();
      if (document.visibilityState === 'visible') start = Date.now();
    }
    update();
    const timer = window.setInterval(update, 5000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', flush);
    window.addEventListener('pageshow', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('pageshow', update);
      flush();
    };
  }, [reading, notify, progress]);
}
