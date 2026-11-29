import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ReadingGuide from './ReadingGuide';
import { finishGuide, readGuideProgress } from './guideProgress';

const auth = vi.hoisted(() => ({ id: undefined as string | undefined }));
vi.mock('./auth', () => ({ authClient: { auth: { getSession: async () => ({ data: { session: auth.id ? { user: { id: auth.id } } : null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) } } }));
let root: Root;
let host: HTMLDivElement;
const props = () => ({ request: 1, ready: true, page: 'library', backup: false, sampleId: 'sample', onLibrary: vi.fn(), onRead: vi.fn(), onKnowledge: vi.fn(), onJourney: vi.fn(), onBackup: vi.fn(), onCloseBackup: vi.fn() });
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); auth.id = undefined;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });
function click(text: string) { const button = [...host.querySelectorAll('button')].find(item => item.textContent === text); expect(button).toBeTruthy(); act(() => button!.click()); }

it('replays manually, navigates to the sample and allows skipping without repeated automatic prompts', async () => {
  const p = props(); await act(async () => root.render(<ReadingGuide {...p} />)); click('文章库');
  expect(p.onLibrary).toHaveBeenCalled();
  for (let i = 0; i < 4; i++) click('下一步');
  expect(p.onRead).toHaveBeenCalledWith('sample');
  click('跳过引导'); expect(host.querySelector('dialog')).toBeNull();
  expect(readGuideProgress('visitor').start).toBe(true);
  act(() => vi.advanceTimersByTime(2000)); expect(host.querySelector('dialog')).toBeNull();
  await act(async () => root.render(<ReadingGuide {...p} request={2} />)); click('文章库');
  expect(host.textContent).toContain('文章，都留在这里');
});
it('shows contextual guidance once after the main tour and supports Escape dismissal', async () => {
  finishGuide('visitor', 'start');
  await act(async () => root.render(<ReadingGuide {...props()} request={0} page="knowledge" />));
  act(() => vi.advanceTimersByTime(650)); expect(host.textContent).toContain('所有收藏，在这里相遇');
  act(() => host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true })));
  expect(readGuideProgress('visitor').knowledge).toBe(true);
  act(() => vi.advanceTimersByTime(2000)); expect(host.querySelector('dialog')).toBeNull();
});
it('does not automatically tour anonymous users or cover the welcome screen', async () => {
  await act(async () => root.render(<ReadingGuide {...props()} request={0} />));
  act(() => vi.advanceTimersByTime(2000)); expect(host.querySelector('dialog')).toBeNull();
  finishGuide('visitor', 'start');
  const welcome = document.createElement('div'); welcome.id = 'root'; welcome.setAttribute('inert', ''); document.body.append(welcome);
  await act(async () => root.render(<ReadingGuide {...props()} request={0} page="knowledge" />));
  act(() => vi.advanceTimersByTime(2000)); expect(host.querySelector('dialog')).toBeNull(); welcome.remove();
});
it('keeps progress isolated between accounts and tolerates malformed preferences', () => {
  finishGuide('alice', 'start'); finishGuide('bob', 'backup');
  expect(readGuideProgress('alice')).toEqual({ start: true });
  expect(readGuideProgress('bob')).toEqual({ backup: true });
  localStorage.setItem('marginalia:onboarding:v1:alice', '{bad'); expect(readGuideProgress('alice')).toEqual({});
});

it('automatically starts for a signed-in account only when ready and persists its dismissal', async () => {
  auth.id = 'first-user';
  await act(async () => root.render(<ReadingGuide {...props()} request={0} ready={false} />));
  act(() => vi.advanceTimersByTime(1000)); expect(host.querySelector('dialog')).toBeNull();
  await act(async () => root.render(<ReadingGuide {...props()} request={0} />));
  act(() => vi.advanceTimersByTime(650)); expect(host.textContent).toContain('文章，都留在这里');
  click('跳过引导'); expect(readGuideProgress('first-user').start).toBe(true);
  expect(readGuideProgress('visitor').start).toBeUndefined();
  act(() => vi.advanceTimersByTime(2000)); expect(host.querySelector('dialog')).toBeNull();
});

it('points to the backup entry before opening the panel, and can return to the entry', async () => {
  const p = props();
  await act(async () => root.render(<ReadingGuide {...p} />));
  click('本地存储与备份');
  expect(host.textContent).toContain('从这里打开备份面板');
  expect(p.onBackup).not.toHaveBeenCalled();
  expect(p.onCloseBackup).toHaveBeenCalled();
  click('下一步'); expect(p.onBackup).toHaveBeenCalled();
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="上一步"]')!.click());
  expect(host.textContent).toContain('从这里打开备份面板');
  expect(p.onCloseBackup).toHaveBeenCalledTimes(2);
});
