import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ChevronsUpDown, UserRound, ShieldCheck, MessageSquare, RefreshCw, LogOut } from 'lucide-react';
import { authClient } from './auth';
import './aiLogin.css';

export default function AILogin({ onGuide, onBackup, onFeedback, onSync }: { onGuide?: () => void; onBackup?: () => void; onFeedback?: () => void; onSync?: () => void }) {
  const [email, setEmail] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!authClient) return;
    let live = true;
    void authClient.auth.getSession().then(({ data, error }) => {
      if (live) { setUser(data.session?.user || null); setReady(true); if (error) setMessage('登录链接无效或已过期，请重新发送。'); }
    });
    const { data } = authClient.auth.onAuthStateChange((_event, session) => { if (live) { setUser(session?.user || null); setReady(true); setMessage(''); } });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);
  const account = useRef<HTMLDetailsElement>(null);
  function closeMenu() {
    if (!account.current?.open) return;
    account.current.open = false;
    account.current.querySelector('summary')?.focus();
  }
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (account.current?.open && !account.current.contains(event.target as Node)) account.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const client = authClient;
  const nickname = user && [user.user_metadata?.full_name, user.user_metadata?.name, user.user_metadata?.nickname].find(value => typeof value === 'string' && value.trim());
  const label = nickname || user?.email || (user ? '我的账号' : '未登录');
  return <details className="ai-login" ref={account} onKeyDown={event => { if (event.key === 'Escape') closeMenu(); }}><summary onContextMenu={event => {
    event.preventDefault();
    if (account.current) account.current.open = true;
    event.currentTarget.focus();
  }} aria-label={label} title={label}><span className="ai-account-avatar" aria-hidden="true"><UserRound size={19} strokeWidth={1.6} /></span><span className="ai-account-name" title={label}>{label}</span><ChevronsUpDown size={14} aria-hidden="true" /></summary><div className="ai-login-panel">
    <div className="ai-account-heading"><p className="ai-login-heading">{user ? '我的账号' : '登录／注册阅读空间'}</p>{onGuide && <button className="ai-guide-link" type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); onGuide(); }}>新手指引</button>}</div>
    {nickname && user?.email && <p className="ai-account-email">{user.email}</p>}
    {!user && <p>首次使用此邮箱登录后，将自动注册账号。</p>}
    {user ? <div className="account-actions">
      {onSync && <button type="button" onClick={() => { closeMenu(); onSync(); }}><RefreshCw size={16} />立即同步</button>}
      {onBackup && <button onClick={() => { closeMenu(); onBackup(); }}><ShieldCheck size={16} />本地存储与备份</button>}
      {onFeedback && <button onClick={() => { closeMenu(); onFeedback(); }}><MessageSquare size={16} />意见反馈</button>}
      <button disabled={busy || !ready || !client} onClick={async () => {
      if (!client) return;
      setBusy(true);
      try { const { error } = await client.auth.signOut(); setMessage(error ? '退出失败，请重试。' : '已退出登录。'); }
      catch { setMessage('退出失败，请重试。'); }
      finally { setBusy(false); }
    }}><LogOut size={16} />退出登录</button></div> : <form onSubmit={async event => {
      event.preventDefault(); if (!client) return; setBusy(true); setMessage('');
      try {
        const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/' } });
        if (error?.code === 'signup_disabled') setMessage('当前暂未开放新用户注册，请联系网站管理员。');
        else if (error?.code === 'email_address_not_authorized') setMessage('登录邮件服务尚未向该邮箱开放，请联系网站管理员。');
        else setMessage(error ? '无法发送登录邮件，请稍后重试。' : '验证邮件已发送，请在当前浏览器中打开链接完成登录或注册。');
      } catch { setMessage('无法连接登录服务，请检查网络后重试。'); }
      finally { setBusy(false); }
    }}><label htmlFor="ai-login-email">登录邮箱</label><input id="ai-login-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /><button disabled={busy || !ready || !client}>{busy ? '正在发送…' : '发送邮箱链接'}</button></form>}
    <p role="status">{message}</p>
  </div></details>;
}
