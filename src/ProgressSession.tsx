import { useEffect, useMemo, useRef, useState } from 'react';
import App from './App';
import { authClient } from './auth';
import { db } from './db';
import { AccountDB, restore, signature, snapshot, type Snapshot } from './accountProgress';

type Base = { revision: number; saved: string };
type Remote = { revision: number; payload: Snapshot };
type Login = { id: string; email?: string };

export default function ProgressSession() {
  const [login,setLogin] = useState<Login | null | undefined>(authClient ? undefined : null);
  useEffect(() => {
    if (!authClient) return;
    const {data} = authClient.auth.onAuthStateChange((_event,session) => setLogin(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  if (login === undefined) return <div className="empty-state">正在读取账号…</div>;
  return login ? <AccountSpace key={login.id} login={login}/> : <App/>;
}

function AccountSpace({login}: {login:Login}) {
  const store = useMemo(() => new AccountDB(login.id), [login.id]);
  const [ready,setReady] = useState(false);
  const [message,setMessage] = useState('正在读取账号进度…');
  const [conflict,setConflict] = useState(false);
  const runSync = useRef<() => void>(() => {});
  const [popup,setPopup] = useState<'closed'|'busy'|'done'|'error'>('closed');
  function requestSync() {
    setPopup('busy');
    runSync.current();
  }
  useEffect(() => {
    if (popup !== 'done') return;
    const timer = window.setTimeout(() => setPopup('closed'), 850);
    return () => window.clearTimeout(timer);
  }, [popup]);
  useEffect(() => {
    let active = true, running = false;
    const table = () => authClient!.from('learning_saves');
    async function reconcile() {
      if (!active) return;
      const stored = await store.meta.get('sync-base');
      const base: Base | null = stored ? JSON.parse(stored.value) : null;
      const local = await snapshot(store);
      const before = signature(local);
      const response = await table().select('revision,payload').eq('user_id',login.id).maybeSingle();
      if (response.error) throw response.error;
      if (!active) return;
      const remote = response.data as Remote | null;
      let revision = remote?.revision ?? 0;
      let next = local;
      if (remote && (!base || revision !== base.revision)) {
        if ((base ? before !== base.saved : !!local.world || local.activity.length > 0) && before !== signature(remote.payload)) {
          setConflict(true); setPopup('error');
          setMessage('另一设备与本机都有新进度。可下载本机副本后载入账号进度。');
          setReady(true);
          return;
        }
        next = remote.payload;
      } else {
        if (!base && !remote && !local.world && !local.journey) {
          const guest = await snapshot(db);
          if (!active) return;
          if ((guest.world || guest.activity.length) && window.confirm(
            `账号 ${login.email ?? login.id} 尚无存档。将此浏览器的游客休闲空间和学习历程复制到该账号？取消将从空白账号开始。`)) next = guest;
        }
        if (!remote || !base || before !== base.saved) {
          const payload = {revision:revision+1,payload:next};
          const result = remote
            ? await table().update(payload).eq('user_id',login.id).eq('revision',revision).select('revision').maybeSingle()
            : await table().insert({...payload,user_id:login.id}).select('revision').single();
          if (result.error || !result.data) throw Error('写入未完成');
          revision++;
        }
      }
      if (!active) return;
      const saved = signature(next);
      await store.transaction('rw',store.meta,store.activity,async () => {
        if (saved !== before && signature(await snapshot(store)) !== before) throw Error('本地进度更新中');
        if (saved !== before) await restore(store,next);
        await store.meta.put({key:'sync-base',value:JSON.stringify({revision,saved})});
      });
      if (active) {setReady(true);setConflict(false);setMessage('学习历程与休闲空间已同步');setPopup(old => old === 'closed' ? old : 'done');}
    }
    async function sync() {
      if (!active || running) return;
      running = true;
      try {
        await navigator.locks.request('marginalia-sync-'+login.id,reconcile);
      } catch {
        if (active) {setMessage('账号进度暂未同步，请检查网络或稍后重试。'); setPopup(old => old === 'closed' ? old : 'error');}
      } finally {running = false;}
    }
    runSync.current = sync;
    void sync();
    const timer = window.setInterval(sync,30000);
    window.addEventListener('online',sync);
    window.addEventListener('focus',sync);
    return () => {
      active=false; clearInterval(timer);
      window.removeEventListener('online',sync);window.removeEventListener('focus',sync);
    };
  },[store,login.id,login.email]);
  async function resolveConflict() {
    if (!window.confirm('下载这份本机进度副本，并使用云端版本继续？')) return;
    setPopup('busy');
    try {
      const {data,error} = await authClient!.from('learning_saves').select('revision,payload').eq('user_id',login.id).single();
      if (error || !data) throw Error();
      await navigator.locks.request('marginalia-sync-'+login.id,() =>
        store.transaction('rw',store.meta,store.activity,async () => {
          const local = await snapshot(store);
          const a = document.createElement('a');
          const url = URL.createObjectURL(new Blob([JSON.stringify(local)],{type:'application/json'}));
          a.href=url;a.download='Marginalia-本机学习进度.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          await store.meta.put({key:'conflict-backup',value:JSON.stringify(local)});
          await restore(store,data.payload);
          await store.meta.put({key:'sync-base',value:JSON.stringify({revision:data.revision,saved:signature(data.payload)})});
        }));
      setConflict(false);requestSync();
    } catch {setPopup('error');setMessage('载入失败，本机进度仍保留。');}
  }
  const trigger = conflict ? () => setPopup('error') : requestSync;
  return <>
    {ready ? <App progress={store} onSync={trigger}/> :
      <div className="empty-state"><p>{message}</p><button className="text-button" onClick={trigger}>立即同步</button>
        <button className="secondary-button" onClick={()=>setReady(true)}>使用本机账号缓存</button></div>}
    {popup !== 'closed' && <aside className="account-sync-popup" aria-label="账号同步">
      <strong role="status">{popup === 'busy' ? '同步中…' : popup === 'done' ? '同步完成' : message}</strong>
      {popup === 'error' && <div><button className="text-button" onClick={conflict ? resolveConflict : requestSync}>{conflict ? '保留副本并载入' : '重试'}</button>
        <button className="text-button" onClick={()=>setPopup('closed')}>关闭</button></div>}
    </aside>}
  </>;
}
