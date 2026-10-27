/// <reference types="vite/client" />
import html from '../index.html?raw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initializeWelcome, updateWelcome, WELCOME_COOKIE } from './welcome';

let removeBootError: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.cookie = 'marginalia_welcome=; Max-Age=0; Path=/';
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  delete document.documentElement.dataset.welcome;
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});
afterEach(() => {
  removeBootError?.();
  vi.restoreAllMocks();
  document.head.innerHTML = ''; document.body.innerHTML = '';
  delete document.documentElement.dataset.welcome;
  delete document.documentElement.dataset.theme;
  document.cookie = 'marginalia_welcome=; Max-Age=0; Path=/';
  vi.useRealTimers(); vi.unstubAllGlobals();
});
function boot() {
  const listener = vi.spyOn(window, 'addEventListener');
  new Function(document.head.querySelector('script')!.textContent!)();
  const callback = listener.mock.calls.find(([name]) => name === 'error')![1];
  removeBootError = () => window.removeEventListener('error', callback, true);
  initializeWelcome();
}
const screen = () => document.getElementById('welcome-screen')!;
const button = () => document.getElementById('welcome-enter') as HTMLButtonElement;
const root = () => document.getElementById('root')!;

it.each([
  { saved: 'dark', systemDark: false, expected: 'dark' },
  { saved: 'system', systemDark: true, expected: 'dark' },
  { saved: 'light', systemDark: true, expected: 'light' },
])('applies $saved with systemDark=$systemDark before showing the welcome screen', ({ saved, systemDark, expected }) => {
  localStorage.setItem('marginalia:theme', saved);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: systemDark })));
  boot();
  expect(document.documentElement.dataset.theme).toBe(expected);
  expect(document.documentElement.style.colorScheme).toBe(expected);
  expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe(expected === 'dark' ? '#191e1a' : '#fbfaf7');
  expect(document.documentElement.dataset.welcome).toBe('pending');
  expect(screen().hidden).toBe(false);
});

it('shows a non-interactive loading screen before the app is ready, then waits for explicit entry', () => {
  boot();
  expect(document.documentElement.dataset.welcome).toBe('pending');
  expect(root().hasAttribute('inert')).toBe(true);
  expect(button().hidden).toBe(true);
  expect(button().disabled).toBe(true);
  button().click();
  expect(document.cookie).not.toContain(WELCOME_COOKIE);
  updateWelcome();
  expect(button().hidden).toBe(false);
  expect(button().disabled).toBe(false);
  expect(document.activeElement).not.toBe(button());
  expect(root().hasAttribute('inert')).toBe(true);
  expect(document.cookie).not.toContain(WELCOME_COOKIE);
  button().click();
  expect(document.cookie).toContain(WELCOME_COOKIE);
  expect(document.documentElement.dataset.welcome).toBe('leaving');
  expect(root().hasAttribute('inert')).toBe(false);
  expect(document.activeElement).toBe(root());
  vi.advanceTimersByTime(300);
  expect(screen().hidden).toBe(true);
  expect(document.documentElement.dataset.welcome).toBe('entered');
});

it('skips the gate on refresh or another tab in the same browser session', () => {
  document.cookie = `${WELCOME_COOKIE}; Path=/`;
  boot();
  expect(document.documentElement.dataset.welcome).toBe('entered');
  expect(screen().hidden).toBe(true);
  expect(root().hasAttribute('inert')).toBe(false);
  updateWelcome();
  expect(screen().hidden).toBe(true);
});

it('offers retry instead of entering when local initialization fails', () => {
  boot(); updateWelcome('无法打开本地数据库，请刷新重试。');
  expect(screen().dataset.phase).toBe('error');
  expect(document.getElementById('welcome-status')!.textContent).toContain('无法打开本地数据库');
  expect(button().textContent).toContain('重新加载');
  expect(button().disabled).toBe(false);
  expect(root().hasAttribute('inert')).toBe(true);
  expect(document.cookie).not.toContain(WELCOME_COOKIE);
});

it('provides a retry button if the application module cannot load', () => {
  boot();
  document.querySelector<HTMLScriptElement>('script[type=module]')!.dispatchEvent(new Event('error'));
  expect(screen().dataset.phase).toBe('error');
  expect(document.getElementById('welcome-status')!.textContent).toContain('页面未能加载');
  expect(button().hidden).toBe(false);
  expect(button().textContent).toContain('重新加载');
});

it('enters without a transition when reduced motion is preferred', () => {
  boot(); updateWelcome();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  const timeout = vi.spyOn(window, 'setTimeout');
  button().click();
  expect(screen().hidden).toBe(true);
  expect(document.documentElement.dataset.welcome).toBe('entered');
  expect(timeout).not.toHaveBeenCalledWith(expect.any(Function), 300);
});

it('keeps entry usable when the browser blocks cookie writes', () => {
  boot(); updateWelcome();
  vi.spyOn(document, 'cookie', 'set').mockImplementation(() => { throw new Error('blocked'); });
  button().click(); vi.advanceTimersByTime(300);
  expect(screen().hidden).toBe(true);
  expect(root().hasAttribute('inert')).toBe(false);
});
