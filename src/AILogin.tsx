import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ChevronsUpDown, UserRound } from 'lucide-react';
import { authClient } from './auth';
import './aiLogin.css';

export default function AILogin({ onGuide }: { onGuide?: () => void }) {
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
  const client = authClient;
  const nickname = user && [user.user_metadata?.full_name, user.user_metadata?.name, user.user_metadata?.nickname].find(value => typeof value === 'string' && value.trim());
  const label = nickname || user?.email || (user ? '我的账号' : '未登录');
  return <details className="ai-login"><summary aria-label={label} title={label}><span className="ai-account-avatar" aria-hidden="true"><UserRound size={19} strokeWidth={1.6} /></span><span className="ai-account-name" title={label}>{label}</span><ChevronsUpDown size={14} aria-hidden="true" /></summary><div className="ai-login-panel">
    <div className="ai-account-heading"><p className="ai-login-heading">{user ? '我的账号' : '登录阅读空间'}</p>{onGuide && <button className="ai-guide-link" type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); onGuide(); }}>新手指引</button>}</div>
    {user?.email && <p className="ai-account-email">{user.email}</p>}
    <p>测试阶段仅网站所有者可使用 AI。文章、批注与收藏保存在当前浏览器，登录不会开启云同步。</p>
    {user ? <button disabled={busy || !ready || !client} onClick={async () => {
      if (!client) return;
      setBusy(true);
      try { const { error } = await client.auth.signOut(); setMessage(error ? '退出失败，请重试。' : '已退出登录。'); }
      catch { setMessage('退出失败，请重试。'); }
      finally { setBusy(false); }
    }}>退出登录</button> : <form onSubmit={async event => {
      event.preventDefault(); if (!client) return; setBusy(true); setMessage('');
      try {
        const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + '/' } });
        setMessage(error ? '无法发送登录邮件，请稍后重试，并确认邮箱已创建为网站用户。' : '登录邮件已发送，请在当前浏览器中打开邮件链接。');
      } catch { setMessage('无法连接登录服务，请检查网络后重试。'); }
      finally { setBusy(false); }
    }}><label htmlFor="ai-login-email">登录邮箱</label><input id="ai-login-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /><button disabled={busy || !ready || !client}>{busy ? '正在发送…' : '发送登录链接'}</button></form>}
    <p role="status">{message}</p>
  </div></details>;
}
