import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ThemeSwitcher from './ThemeSwitcher';
import { readTheme, THEME_KEY } from './theme';

let root: Root, host: HTMLDivElement, dark: boolean, media: EventTarget;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); dark = false; media = new EventTarget();
  Object.defineProperty(media, 'matches', { get: () => dark });
  vi.stubGlobal('matchMedia', vi.fn(() => media));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  delete document.documentElement.dataset.theme; document.documentElement.style.colorScheme = '';
  vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear();
});
const click = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label^="${label}"]`)!.click());

it('defaults to system and reacts to system changes', async () => {
  await act(async () => root.render(<ThemeSwitcher />));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(host.querySelector('[aria-label^="System"]')?.getAttribute('aria-pressed')).toBe('true');
  await act(async () => { dark = true; media.dispatchEvent(new Event('change')); });
  expect(document.documentElement.dataset.theme).toBe('dark');
});
it('persists manual choice, ignores system color changes while manual, and restores after remount', async () => {
  await act(async () => root.render(<ThemeSwitcher />));
  await click('Dark'); expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  expect(document.documentElement.style.colorScheme).toBe('dark');
  await act(async () => media.dispatchEvent(new Event('change')));
  expect(document.documentElement.dataset.theme).toBe('dark');
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<ThemeSwitcher />));
  expect(document.documentElement.dataset.theme).toBe('dark');
  await click('Light'); expect(document.documentElement.dataset.theme).toBe('light');
  await click('System'); expect(localStorage.getItem(THEME_KEY)).toBe('system');
});
it('reads an existing preference before showing controls and synchronizes another tab', async () => {
  localStorage.setItem(THEME_KEY, 'dark');
  await act(async () => root.render(<ThemeSwitcher />));
  expect(document.documentElement.dataset.theme).toBe('dark');
  await act(async () => { localStorage.setItem(THEME_KEY, 'light'); window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY })); });
  expect(document.documentElement.dataset.theme).toBe('light');
});
it('allows switching during this visit when browser preference storage is unavailable', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(readTheme()).toBe('system');
  await act(async () => root.render(<ThemeSwitcher />));
  await click('Dark'); expect(document.documentElement.dataset.theme).toBe('dark');
});
it('treats invalid saved preferences as system and cleans up media listeners', async () => {
  localStorage.setItem(THEME_KEY, 'unknown'); expect(readTheme()).toBe('system');
  const remove = vi.spyOn(media, 'removeEventListener');
  await act(async () => root.render(<ThemeSwitcher />));
  await click('Dark'); expect(remove).toHaveBeenCalledWith('change', expect.any(Function));
});
