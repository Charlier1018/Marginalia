import { useLayoutEffect, type RefObject } from 'react';

interface ReadingPosition {
  scrollTop: number;
  paragraphId: string | null;
  offset: number;
  openDetails: string[];
}
const key = (id: string) => `marginalia:reading:${id}`;

export function capturePosition(main: HTMLElement): ReadingPosition {
  const top = main.getBoundingClientRect().top;
  const paragraph = Array.from(main.querySelectorAll<HTMLElement>('[data-paragraph-id]')).find(el => el.getBoundingClientRect().bottom > top);
  return { scrollTop: main.scrollTop, paragraphId: paragraph?.dataset.paragraphId || null,
    offset: paragraph ? top - paragraph.getBoundingClientRect().top : 0,
    openDetails: Array.from(main.querySelectorAll<HTMLDetailsElement>('details[data-reading-detail][open]')).map(el => el.dataset.readingDetail!) };
}

export function restorePosition(main: HTMLElement, position: ReadingPosition) {
  main.querySelectorAll<HTMLDetailsElement>('details[data-reading-detail]').forEach(el => { el.open = position.openDetails.includes(el.dataset.readingDetail!); });
  const paragraph = Array.from(main.querySelectorAll<HTMLElement>('[data-paragraph-id]')).find(el => el.dataset.paragraphId === position.paragraphId);
  main.scrollTop = paragraph ? main.scrollTop + paragraph.getBoundingClientRect().top - main.getBoundingClientRect().top + position.offset : position.scrollTop;
}

export function loadPosition(id: string): ReadingPosition | null {
  try {
    const position = JSON.parse(localStorage.getItem(key(id)) || 'null');
    if (!position || !Number.isFinite(position.scrollTop) || position.scrollTop < 0 || !Number.isFinite(position.offset) ||
      !(position.paragraphId === null || typeof position.paragraphId === 'string') || !Array.isArray(position.openDetails) ||
      !position.openDetails.every((value: unknown) => typeof value === 'string')) return null;
    return position;
  } catch { return null; }
}

export function useReadingPosition(mainRef: RefObject<HTMLElement | null>, articleId: string | undefined, ready: boolean) {
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || !articleId || !ready) return;
    const position = loadPosition(articleId);
    let restoring = true;
    let latest = position;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (!latest) return;
      try { localStorage.setItem(key(articleId), JSON.stringify(latest)); } catch { /* Reading remains available if browser storage is disabled. */ }
    };
    const capture = () => {
      if (restoring) return;
      latest = capturePosition(main); clearTimeout(timer); timer = setTimeout(flush, 120);
    };
    const frame = requestAnimationFrame(() => {
      if (position) restorePosition(main, position); else main.scrollTop = 0;
      restoring = false; capture();
    });
    const leaving = () => { capture(); flush(); };
    main.addEventListener('scroll', capture); main.addEventListener('toggle', capture, true);
    window.addEventListener('pagehide', leaving);
    return () => {
      cancelAnimationFrame(frame); clearTimeout(timer); flush();
      main.removeEventListener('scroll', capture); main.removeEventListener('toggle', capture, true);
      window.removeEventListener('pagehide', leaving);
    };
  }, [articleId, ready, mainRef]);
}

export function readFontSize(): number {
  try { const size = Number(localStorage.getItem('marginalia:font-size')); return size >= 16 && size <= 28 ? size : 20; } catch { return 20; }
}
