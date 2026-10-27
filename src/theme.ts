import { useLayoutEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'marginalia:theme';
export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch { return 'system'; }
}
export function applyTheme(theme: Theme, systemDark: boolean): void {
  const resolved = theme === 'system' ? systemDark ? 'dark' : 'light' : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#191e1a' : '#fbfaf7');
}
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useLayoutEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const update = () => applyTheme(theme, media?.matches ?? false);
    update();
    media?.addEventListener('change', update);
    const sync = (event: StorageEvent) => { if (event.key === THEME_KEY || event.key === null) setTheme(readTheme()); };
    window.addEventListener('storage', sync);
    return () => { media?.removeEventListener('change', update); window.removeEventListener('storage', sync); };
  }, [theme]);
  function changeTheme(value: Theme) {
    try { localStorage.setItem(THEME_KEY, value); } catch { /* The chosen appearance still works for this visit. */ }
    setTheme(value);
  }
  return { theme, changeTheme };
}
