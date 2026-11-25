import Dexie, { liveQuery, type Table } from 'dexie';
import { exportData } from './db';

export interface BackupFile {
  name: string;
  queryPermission(options: { mode: 'readwrite' }): Promise<string>;
  requestPermission(options: { mode: 'readwrite' }): Promise<string>;
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
}
export interface BackupConfig { id: string; file: BackupFile; fingerprint?: string; lastAt?: string }
export interface BackupStatus { phase: 'off' | 'pending' | 'writing' | 'saved' | 'permission' | 'error'; name?: string; lastAt?: string; error?: string }
class BackupSettings extends Dexie {
  settings!: Table<BackupConfig, string>;
  constructor() { super('marginalia-file-backup'); this.version(1).stores({ settings: 'id' }); }
}
const settings = new BackupSettings();
export const backupSettings = { load: () => settings.settings.get('active'), save: (config: BackupConfig) => settings.settings.put(config), clear: () => settings.settings.delete('active') };
export type BackupSnapshot = Awaited<ReturnType<typeof exportData>>;

export class AutoBackup {
  private config?: BackupConfig;
  private timer?: ReturnType<typeof setTimeout>;
  private subscription?: { unsubscribe(): void };
  private stopped = false;
  private writing = false;
  private dirty = false;
  constructor(private store: typeof backupSettings, private read: () => Promise<BackupSnapshot>, private notify: (status: BackupStatus) => void) {}
  private status(phase: BackupStatus['phase'], error?: string) { if (!this.stopped) this.notify({ phase, name: this.config?.file.name, lastAt: this.config?.lastAt, error }); }
  async start() {
    try {
      this.config = await this.store.load();
      if (this.stopped) return;
      if (this.config) this.changed(); else this.status('off');
      this.subscription = liveQuery(this.read).subscribe({ next: () => this.changed(), error: () => this.status('error', '无法读取待备份数据，请重试。') });
    } catch { this.status('error', '无法读取自动备份设置，请检查浏览器存储权限。'); }
  }
  changed() {
    if (!this.config || this.stopped) return;
    this.dirty = true;
    if (this.writing) return;
    clearTimeout(this.timer); this.status('pending');
    this.timer = setTimeout(() => void this.flush(), 2000);
  }
  async connect(file: BackupFile) {
    if (this.stopped) return;
    if (this.writing) throw new Error('备份正在写入，请稍后重新选择。');
    this.config = { id: 'active', file };
    try {
      const config = this.config;
      if (navigator.locks) await navigator.locks.request('marginalia-auto-backup', () => this.store.save(config)); else await this.store.save(config);
      await this.flush();
    }
    catch { this.status('error', '无法保存备份文件授权，请重试。'); }
  }
  async retry() {
    if (!this.config || this.writing) return;
    try {
      // Called directly from a user click; never ask for permissions in the background.
      if (await this.config.file.requestPermission({ mode: 'readwrite' }) !== 'granted') { this.status('permission'); return; }
      await this.flush();
    } catch { this.status('error', '无法连接备份文件，请重新选择文件。'); }
  }
  async flush() {
    if (!this.config || this.writing || this.stopped) return;
    clearTimeout(this.timer); this.writing = true; this.dirty = false;
    try {
      const write = async () => {
        if (this.stopped) return;
        const config = await this.store.load();
        if (!config) { this.config = undefined; this.status('off'); return; }
        this.config = config;
        if (await config.file.queryPermission({ mode: 'readwrite' }) !== 'granted') { this.status('permission'); return; }
        this.status('writing');
        // Read inside the cross-tab lock, so an old queued snapshot cannot overwrite a newer one.
        const snapshot = await this.read();
        const { exportedAt: _time, ...data } = snapshot;
        const bytes = new TextEncoder().encode(JSON.stringify(data));
        const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
        if (this.stopped) return;
        if (fingerprint !== config.fingerprint) {
          const stream = await config.file.createWritable();
          try { await stream.write(JSON.stringify(snapshot, null, 2)); await stream.close(); }
          catch (e) { await stream.abort().catch(() => {}); throw e; }
          config.fingerprint = fingerprint; config.lastAt = new Date().toISOString();
          await this.store.save(config);
        }
        this.status('saved');
      };
      if (navigator.locks) await navigator.locks.request('marginalia-auto-backup', write); else await write();
    } catch (e) { this.status(e instanceof DOMException && e.name === 'NotAllowedError' ? 'permission' : 'error', '自动备份未成功，浏览器内的数据仍保留。请重试或手动导出。'); }
    finally { this.writing = false; if (this.dirty && !this.stopped) this.changed(); }
  }
  async disable() {
    if (this.writing) return;
    clearTimeout(this.timer);
    try {
      if (navigator.locks) await navigator.locks.request('marginalia-auto-backup', () => this.store.clear()); else await this.store.clear();
      this.config = undefined; this.status('off');
    }
    catch { this.status('error', '关闭自动备份失败，请重试。'); }
  }
  stop() { this.stopped = true; clearTimeout(this.timer); this.subscription?.unsubscribe(); }
}
