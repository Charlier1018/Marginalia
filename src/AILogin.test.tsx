import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import AILogin from './AILogin';

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signInWithOtp: vi.fn(), onAuthStateChange: vi.fn(), signOut: vi.fn() }));
vi.mock('./auth', () => ({ authClient: { auth } }));

it('sends a verification link and allows a first-time email account to register', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.signInWithOtp.mockResolvedValue({ error: null });
  const unsubscribe = vi.fn();
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AILogin />));
    expect(container.querySelector('summary')!.textContent).toBe('未登录');
    expect(container.querySelector('.ai-account-avatar')).not.toBeNull();
    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'owner@example.com');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: 'owner@example.com', options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/' } });
    expect(container.textContent).toContain('验证邮件已发送');
  } finally { await act(async () => root.unmount()); container.remove(); }
  expect(unsubscribe).toHaveBeenCalled();
});

it('shows the signed-in nickname and email and updates to logged out after sign-out', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const user = { email: 'owner@example.com', user_metadata: { full_name: '谢昭' } };
  auth.getSession.mockResolvedValue({ data: { session: { user } }, error: null });
  let changed: (event: string, session: unknown) => void = () => {};
  auth.onAuthStateChange.mockImplementation(callback => { changed = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; });
  auth.signOut.mockImplementation(async () => { changed('SIGNED_OUT', null); return { error: null }; });
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AILogin />));
    expect(container.querySelector('summary')!.textContent).toBe('谢昭');
    expect(container.textContent).toContain('owner@example.com');
    await act(async () => container.querySelector('button')!.click());
    expect(auth.signOut).toHaveBeenCalled();
    expect(container.querySelector('summary')!.textContent).toBe('未登录');
    expect(container.querySelector('form')).not.toBeNull();
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it.each([
  ['signup_disabled', '当前暂未开放新用户注册'],
  ['email_address_not_authorized', '登录邮件服务尚未向该邮箱开放'],
])('explains provider setup failure %s without pretending the email was sent', async (code, message) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.signInWithOtp.mockResolvedValue({ error: { code } });
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  const container=document.createElement('div'); document.body.append(container); const root=createRoot(container);
  try {
    await act(async()=>root.render(<AILogin/>));
    await act(async()=>container.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
    expect(container.querySelector('[role="status"]')!.textContent).toContain(message);
    expect(container.textContent).not.toContain('验证邮件已发送');
  } finally { await act(async()=>root.unmount());container.remove(); }
});
