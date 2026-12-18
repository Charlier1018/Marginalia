import { useEffect, useRef, useState } from 'react';
import { AutoBackup, backupSettings, type BackupFile, type BackupStatus } from './autoBackup';
import { exportData } from './db';
import { ArrowDownToLine, FolderOpen, ShieldCheck, Upload, X } from 'lucide-react';
import './backupDialog.css';
import AnalyticsPreference from './AnalyticsPreference';

export default function AutoBackupPanel({ visible, ready, onOpen, onClose, onExport, onRestore }: { visible: boolean; ready: boolean; onOpen: () => void; onClose: () => void; onExport: () => void; onRestore: () => void }) {
  const [status, setStatus] = useState<BackupStatus>({ phase: 'off' });
  const [choosing, setChoosing] = useState(false);
  const manager = useRef<AutoBackup | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<BackupFile> }).showSaveFilePicker;
  useEffect(() => {
    if (!ready || !picker) return;
    const current = new AutoBackup(backupSettings, exportData, setStatus); manager.current = current;
    void current.start();
    return () => { current.stop(); if (manager.current === current) manager.current = null; };
  }, [ready, picker]);
  useEffect(() => { if (visible) dialog.current?.showModal(); }, [visible]);
  if (!visible) return ['permission', 'error'].includes(status.phase) ? <div className="auto-backup-alert" role="status">自动备份需要处理<button className="text-button" onClick={onOpen}>查看备份</button></div> : null;
  const labels = { off: '尚未启用', pending: '有更新待备份', writing: '正在写入备份…', saved: '备份已更新', permission: '需要重新授权备份文件', error: '自动备份未就绪' };
  const busy = choosing || status.phase === 'writing' || !ready;
  async function choose() {
    if (!picker || !manager.current) return;
    setChoosing(true);
    try {
      const file = await picker.call(window, { suggestedName: 'marginalia-backup.json', types: [{ description: 'Marginalia JSON 备份', accept: { 'application/json': ['.json'] } }] });
      await manager.current?.connect(file);
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setStatus(s => ({ ...s, phase: 'error', error: '未能选择文件，请重试。' })); }
    finally { setChoosing(false); }
  }
  const enabled = !!status.name;
  return <dialog ref={dialog} className="backup-dialog" aria-labelledby="backup-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><div><span className="eyebrow">KEEP YOUR READING SAFE</span><h2 id="backup-dialog-title"><ShieldCheck size={21} />本地存储与备份</h2></div><button className="icon-button" aria-label="关闭备份面板" onClick={onClose}><X size={19} /></button></header>
    <section className="backup-auto-section" aria-label="自动备份">
      <div className="backup-section-heading"><div><h3 id="backup-auto-label">自动备份</h3><p>数据变化后，自动更新你选择的 JSON 文件。</p></div><button type="button" className="backup-switch" role="switch" aria-labelledby="backup-auto-label" aria-checked={enabled} aria-controls="backup-auto-details" disabled={!picker || busy} onClick={() => enabled ? void manager.current?.disable() : void choose()}><span /></button></div>
      {!picker && <p className="backup-help">当前浏览器不支持自动备份，可使用下方的手动导出。</p>}
      {choosing && <p className="backup-help" role="status">请选择备份文件…</p>}
      {enabled && <div id="backup-auto-details" className="backup-auto-details">
        <p className="backup-state" role="status">{labels[status.phase]}</p>
        <dl><div><dt>上次自动备份</dt><dd>{status.lastAt ? new Date(status.lastAt).toLocaleString('zh-CN') : '尚未成功备份'}</dd></div><div><dt>备份文件</dt><dd><span className="backup-file-name"><FolderOpen size={15} />{status.name}</span><button className="text-button" disabled={busy} onClick={() => void choose()}>更改位置</button></dd></div></dl>
        <p className="backup-help">浏览器不提供完整本机路径；更改位置时可在系统窗口中选择。</p>
        <button className="secondary-button" disabled={busy} onClick={() => void manager.current?.retry()}>{status.phase === 'permission' ? '重新授权并立即备份' : status.phase === 'writing' ? '正在备份…' : '立即备份'}</button>
      </div>}
      {status.error && <p className="annotation-error" role="alert">{status.error}</p>}
    </section>
    <section className="backup-manual-section" aria-label="手动备份与恢复"><h3>手动备份与恢复</h3><div className="backup-manual-actions"><button className="secondary-button" disabled={!ready} onClick={onExport}><ArrowDownToLine size={16} />导出备份</button><button className="secondary-button" disabled={!ready} onClick={onRestore}><Upload size={16} />恢复备份</button></div><p className="backup-help">恢复会替换当前数据；已开启的自动备份也会随之更新。</p></section>
    <footer><AnalyticsPreference /><details><summary>备份范围与注意事项</summary><p>包含文章、批注、知识库及来源和主题篮子，不含学习历程与助手对话。数据保存在当前浏览器，登录不会开启云同步。自动备份仅在网页运行时更新同一文件，不保留历史版本，请选择专用文件。</p></details><p>关闭此窗口不会停止自动备份。</p></footer>
  </dialog>;
}
